const DEFAULT_GRAVITY = 9.81;
const DEFAULT_WATER_DENSITY = 1025;

function finite(value, name) {
  if (!Number.isFinite(value)) throw new RangeError('Invalid ' + name);
  return value;
}
function positive(value, name) {
  finite(value, name);
  if (value <= 0) throw new RangeError(name + ' must be positive');
  return value;
}
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/**
 * Generate a symmetric two-side probe layout for a displacement hull.
 * Local +Z is the bow, local +X is starboard, and local -Y is the keel.
 * waterplaneArea is distributed evenly across the probes.
 */
export function createHullProbeLayout({
  length = 12,
  beam = 4.2,
  stations = 4,
  waterplaneArea = length * beam * 0.5,
  keelY = -0.36,
  lateralFraction = 0.36,
} = {}) {
  positive(length, 'length');
  positive(beam, 'beam');
  positive(waterplaneArea, 'waterplaneArea');
  if (!Number.isInteger(stations) || stations < 2 || stations > 8) {
    throw new RangeError('stations must be an integer from 2 to 8');
  }
  if (!Number.isFinite(keelY) || keelY >= 0) throw new RangeError('keelY must be negative');
  if (!Number.isFinite(lateralFraction) || lateralFraction <= 0.15 || lateralFraction >= 0.5) {
    throw new RangeError('lateralFraction must be between 0.15 and 0.5');
  }
  const probes = [];
  const area = waterplaneArea / (stations * 2);
  for (let i = 0; i < stations; i++) {
    const t = i / (stations - 1);
    const z = (t - 0.5) * length * 0.84;
    for (const side of [-1, 1]) {
      probes.push({ x: side * beam * lateralFraction, y: keelY, z, area });
    }
  }
  return probes;
}

function validateProbes(probes) {
  if (!Array.isArray(probes) || probes.length < 4 || probes.length > 32) {
    throw new RangeError('probes must contain 4..32 support points');
  }
  let area = 0, minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  const normalized = probes.map((p, i) => {
    const x = finite(p.x, 'probes[' + i + '].x');
    const y = finite(p.y, 'probes[' + i + '].y');
    const z = finite(p.z, 'probes[' + i + '].z');
    const a = positive(p.area, 'probes[' + i + '].area');
    area += a;
    minX = Math.min(minX, x); maxX = Math.max(maxX, x);
    minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z);
    return { x, y, z, area: a, waterHeight: 0, immersion: 0, force: 0 };
  });
  if (maxX - minX < 0.2 || maxZ - minZ < 0.5) throw new RangeError('probe layout must span both hull axes');
  return { probes: normalized, area, beam: maxX - minX, length: maxZ - minZ };
}

/**
 * A low-cost 3-DOF hydrostatic body: heave, pitch and roll.
 * Horizontal propulsion/collision remains owned by the host game.
 * sampleWave(x,z,time,target) may return a number or an object with height.
 */
export function createBuoyancyRig({
  probes,
  hull = {},
  massKg = 9500,
  loadKg = 0,
  loadPosition = { x: 0, y: 0, z: 0 },
  waterDensity = DEFAULT_WATER_DENSITY,
  gravity = DEFAULT_GRAVITY,
  maxSubmergence = 1.8,
  linearDampingRatio = 0.72,
  angularDampingRatio = 0.82,
  maxDt = 0.05,
  maxAngle = 0.48,
  stiffnessScale = 0.38,
} = {}) {
  positive(massKg, 'massKg');
  finite(loadKg, 'loadKg');
  if (loadKg < 0) throw new RangeError('loadKg cannot be negative');
  positive(waterDensity, 'waterDensity');
  positive(gravity, 'gravity');
  positive(maxSubmergence, 'maxSubmergence');
  positive(maxDt, 'maxDt');
  positive(maxAngle, 'maxAngle');
  positive(stiffnessScale, 'stiffnessScale');
  if (linearDampingRatio < 0 || !Number.isFinite(linearDampingRatio)) throw new RangeError('Invalid linearDampingRatio');
  if (angularDampingRatio < 0 || !Number.isFinite(angularDampingRatio)) throw new RangeError('Invalid angularDampingRatio');
  for (const key of ['x', 'y', 'z']) finite(loadPosition[key], 'loadPosition.' + key);

  const inferredArea = probes
    ? probes.reduce((sum, p) => sum + positive(p.area, 'probe.area'), 0)
    : (hull.length ?? 12) * (hull.beam ?? 4.2) * 0.5;
  const baseArea = positive(hull.waterplaneArea ?? inferredArea, 'hull.waterplaneArea');
  const draft = massKg / (waterDensity * baseArea);
  const sourceProbes = probes ?? createHullProbeLayout({
    length: hull.length ?? 12,
    beam: hull.beam ?? 4.2,
    stations: hull.stations ?? 4,
    waterplaneArea: baseArea,
    keelY: hull.keelY ?? -draft,
    lateralFraction: hull.lateralFraction ?? 0.36,
  });
  const layout = validateProbes(sourceProbes);
  const length = hull.length ?? layout.length;
  const beam = hull.beam ?? layout.beam;
  const totalArea = layout.area;
  const inertiaPitchBase = massKg * (length * length + draft * draft) / 12;
  const inertiaRollBase = massKg * (beam * beam + draft * draft) / 12;
  const pitchStiffness = waterDensity * gravity * totalArea * length * length / 24 * stiffnessScale;
  const rollStiffness = waterDensity * gravity * totalArea * beam * beam / 24 * stiffnessScale;
  const state = {
    heave: 0, pitch: 0, roll: 0,
    heaveVelocity: 0, pitchVelocity: 0, rollVelocity: 0,
    submergedFraction: 0, meanDraft: 0,
    buoyancyForce: 0, weightForce: 0,
    pitchTorque: 0, rollTorque: 0,
    sampleCount: 0, massKg: massKg + loadKg, loadKg, overloaded: false, clampEvents: 0,
  };
  const sampleTargets = layout.probes.map(() => ({}));
  let disposed = false;
  let currentLoadKg = loadKg;
  let currentLoadPosition = { ...loadPosition };

  function updateMass() {
    const totalMass = massKg + currentLoadKg;
    state.massKg = totalMass;
    state.loadKg = currentLoadKg;
    const inertiaPitch = Math.max(1, inertiaPitchBase + currentLoadKg * (length * length / 12 + currentLoadPosition.y ** 2));
    const inertiaRoll = Math.max(1, inertiaRollBase + currentLoadKg * (beam * beam / 12 + currentLoadPosition.y ** 2));
    const heaveStiffness = waterDensity * gravity * totalArea;
    const heaveDamping = 2 * linearDampingRatio * Math.sqrt(heaveStiffness * totalMass);
    const pitchDamping = 2 * angularDampingRatio * Math.sqrt(Math.max(1, pitchStiffness * inertiaPitch));
    const rollDamping = 2 * angularDampingRatio * Math.sqrt(Math.max(1, rollStiffness * inertiaRoll));
    return { totalMass, inertiaPitch, inertiaRoll, heaveDamping, pitchDamping, rollDamping };
  }

  function setLoad(nextLoadKg, position = currentLoadPosition) {
    finite(nextLoadKg, 'loadKg');
    if (nextLoadKg < 0) throw new RangeError('loadKg cannot be negative');
    for (const key of ['x', 'y', 'z']) finite(position[key], 'loadPosition.' + key);
    currentLoadKg = nextLoadKg;
    currentLoadPosition = { x: position.x, y: position.y, z: position.z };
    updateMass();
  }

  function step({
    dt = 1 / 60, time = 0, x = 0, z = 0, yaw = 0,
    sampleWave,
  } = {}) {
    if (disposed) throw new Error('BuoyancyRig is disposed');
    if (typeof sampleWave !== 'function') throw new TypeError('sampleWave callback is required');
    for (const [value, name] of [[dt, 'dt'], [time, 'time'], [x, 'x'], [z, 'z'], [yaw, 'yaw']]) finite(value, name);
    if (dt < 0) throw new RangeError('dt cannot be negative');
    const frameDt = clamp(dt, 0, maxDt);
    if (frameDt <= 0) return state;
    const substeps = Math.max(1, Math.min(6, Math.ceil(frameDt / (1 / 120))));
    const h = frameDt / substeps;
    const dynamics = updateMass();
    const cy = Math.cos(yaw), sy = Math.sin(yaw);

    for (let sub = 0; sub < substeps; sub++) {
      const sampleTime = time - frameDt + h * (sub + 1);
      const cp = Math.cos(state.pitch), sp = Math.sin(state.pitch);
      const cr = Math.cos(state.roll), sr = Math.sin(state.roll);
      let totalBuoyancy = 0, volume = 0, pitchTorque = 0, rollTorque = 0, sampled = 0;

      for (let i = 0; i < layout.probes.length; i++) {
        const p = layout.probes[i];
        const py = p.y * cp - p.z * sp;
        const pz = p.y * sp + p.z * cp;
        const px = p.x * cr - py * sr;
        const ry = p.x * sr + py * cr;
        const wx = x + px * cy + pz * sy;
        const wz = z - px * sy + pz * cy;
        const wy = state.heave + ry;
        const sample = sampleWave(wx, wz, sampleTime, sampleTargets[i]);
        const waterHeight = typeof sample === 'number' ? sample : sample?.height;
        if (!Number.isFinite(waterHeight)) throw new TypeError('sampleWave must return a finite height or {height}');
        const immersion = clamp(waterHeight - wy, 0, maxSubmergence);
        const force = waterDensity * gravity * p.area * immersion;
        p.waterHeight = waterHeight;
        p.immersion = immersion;
        p.force = force;
        totalBuoyancy += force;
        volume += p.area * immersion;
        // Torque is resolved in the hull's local axes, independent of world yaw.
        // Local +Z is bow/forward (pitch axis X); local +X is starboard (roll axis Z).
        pitchTorque -= pz * force;
        rollTorque += px * force;
        sampled++;
      }

      const loadWeight = currentLoadKg * gravity;
      pitchTorque += currentLoadPosition.z * loadWeight;
      rollTorque -= currentLoadPosition.x * loadWeight;

      const weightForce = dynamics.totalMass * gravity;
      const heaveDamping = dynamics.heaveDamping * state.heaveVelocity;
      const pitchDamping = dynamics.pitchDamping * state.pitchVelocity;
      const rollDamping = dynamics.rollDamping * state.rollVelocity;
      const heaveAcceleration = (totalBuoyancy - weightForce - heaveDamping) / dynamics.totalMass;
      const pitchAcceleration = (pitchTorque - pitchDamping) / dynamics.inertiaPitch;
      const rollAcceleration = (rollTorque - rollDamping) / dynamics.inertiaRoll;

      state.heaveVelocity += heaveAcceleration * h;
      state.pitchVelocity += pitchAcceleration * h;
      state.rollVelocity += rollAcceleration * h;
      state.heave += state.heaveVelocity * h;
      state.pitch += state.pitchVelocity * h;
      state.roll += state.rollVelocity * h;
      if (Math.abs(state.pitch) > maxAngle) {
        state.pitch = Math.sign(state.pitch) * maxAngle;
        state.pitchVelocity = 0;
        state.clampEvents++;
      }
      if (Math.abs(state.roll) > maxAngle) {
        state.roll = Math.sign(state.roll) * maxAngle;
        state.rollVelocity = 0;
        state.clampEvents++;
      }
      state.submergedFraction = clamp(volume / (totalArea * maxSubmergence), 0, 1);
      state.meanDraft = volume / totalArea;
      state.buoyancyForce = totalBuoyancy;
      state.weightForce = weightForce;
      state.pitchTorque = pitchTorque;
      state.rollTorque = rollTorque;
      state.sampleCount = sampled;
      state.overloaded = totalBuoyancy < weightForce * 0.98 && volume >= totalArea * maxSubmergence * 0.98;
    }
    return state;
  }

  function reset({ heave = 0, pitch = 0, roll = 0 } = {}) {
    if (disposed) throw new Error('BuoyancyRig is disposed');
    for (const [v, n] of [[heave, 'heave'], [pitch, 'pitch'], [roll, 'roll']]) finite(v, n);
    state.heave = heave; state.pitch = pitch; state.roll = roll;
    state.heaveVelocity = 0; state.pitchVelocity = 0; state.rollVelocity = 0;
    state.submergedFraction = 0; state.meanDraft = 0;
    state.buoyancyForce = 0; state.weightForce = state.massKg * gravity;
    state.pitchTorque = 0; state.rollTorque = 0; state.sampleCount = 0; state.overloaded = false; state.clampEvents = 0;
    return state;
  }

  return {
    state,
    probes: layout.probes,
    setLoad,
    step,
    reset,
    diagnostics() {
      return {
        probeCount: layout.probes.length,
        waterplaneArea: totalArea,
        length, beam, draft,
        baseMassKg: massKg,
        loadKg: currentLoadKg,
        totalMassKg: massKg + currentLoadKg,
        waterDensity, gravity,
        backend: 'CPU hydrostatic multi-point 3-DOF',
      };
    },
    dispose() { disposed = true; },
  };
}
