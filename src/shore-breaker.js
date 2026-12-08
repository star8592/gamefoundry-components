const DEFAULT_GRAVITY = 9.81;
const TAU = Math.PI * 2;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const smoothstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
function finite(v, name) {
  if (!Number.isFinite(v)) throw new RangeError('Invalid ' + name);
  return v;
}

/** Solve linear-wave dispersion omega² = g k tanh(k h) with Newton iterations. */
export function solveShoreWaveNumber(period, depth, gravity = DEFAULT_GRAVITY) {
  finite(period, 'period'); finite(depth, 'depth'); finite(gravity, 'gravity');
  if (period <= 0 || depth <= 0 || gravity <= 0) throw new RangeError('period, depth and gravity must be positive');
  const omega = TAU / period;
  const omega2 = omega * omega;
  const deepK = omega2 / gravity;
  const shallowK = omega / Math.sqrt(gravity * depth);
  let k = Math.max(deepK, Math.min(shallowK, Math.sqrt(deepK * shallowK)));
  for (let i = 0; i < 20; i++) {
    const kh = k * depth;
    const t = Math.tanh(kh);
    const sech2 = 1 - t * t;
    const f = gravity * k * t - omega2;
    const derivative = gravity * (t + k * depth * sech2);
    const next = k - f / Math.max(derivative, 1e-12);
    if (!Number.isFinite(next) || next <= 0) break;
    if (Math.abs(next - k) < 1e-10) { k = next; break; }
    k = next;
  }
  return k;
}

export function shoreGroupVelocity(period, depth, waveNumber, gravity = DEFAULT_GRAVITY) {
  finite(period, 'period'); finite(depth, 'depth'); finite(waveNumber, 'waveNumber'); finite(gravity, 'gravity');
  if (period <= 0 || depth <= 0 || waveNumber <= 0 || gravity <= 0) throw new RangeError('invalid group velocity inputs');
  const omega = TAU / period;
  const kh = waveNumber * depth;
  const twoKh = 2 * kh;
  const correction = twoKh > 40 ? 1 : twoKh / Math.sinh(twoKh);
  const phaseVelocity = omega / waveNumber;
  return 0.5 * phaseVelocity * (1 + correction);
}

/**
 * Bathymetry-driven shallow-water shoaling, breaker onset and swash.
 * shoreDistance is metres offshore from the contour; alongshore is metres.
 * CPU uses the exact linear dispersion relation. The GLSL chunk uses a shallow-
 * water group-velocity approximation to avoid Newton iterations per fragment.
 */
export function evaluateShoreBreaker({
  depth,
  deepWaterHeight = 1.2,
  period = 6,
  beachSlope = 0.06,
  shoreDistance = 0,
  alongshore = 0,
  time = 0,
  phase = 0,
  breakerIndex = 0.78,
  foamNoise = 1,
  gravity = DEFAULT_GRAVITY,
} = {}) {
  for (const [v, n] of [[depth, 'depth'], [deepWaterHeight, 'deepWaterHeight'], [period, 'period'], [beachSlope, 'beachSlope'], [shoreDistance, 'shoreDistance'], [alongshore, 'alongshore'], [time, 'time'], [phase, 'phase'], [breakerIndex, 'breakerIndex'], [foamNoise, 'foamNoise'], [gravity, 'gravity']]) finite(v, n);
  if (depth <= 0 || deepWaterHeight <= 0 || period <= 0 || beachSlope <= 0 || breakerIndex < 0.5 || breakerIndex > 1.2 || foamNoise < 0 || foamNoise > 2 || gravity <= 0) {
    throw new RangeError('invalid shore breaker parameters');
  }
  const omega = TAU / period;
  const deepWaveNumber = omega * omega / gravity;
  const waveNumber = solveShoreWaveNumber(period, depth, gravity);
  const deepGroupVelocity = gravity * period / (4 * Math.PI);
  const groupVelocity = shoreGroupVelocity(period, depth, waveNumber, gravity);
  const shoalingCoefficient = clamp(Math.sqrt(deepGroupVelocity / Math.max(groupVelocity, 1e-5)), 0.5, 3.0);
  const unbrokenHeight = deepWaterHeight * shoalingCoefficient;
  const breakerRatio = unbrokenHeight / Math.max(depth, 0.02);
  const breaking = smoothstep(0.52, breakerIndex, breakerRatio);
  const localWaveHeight = Math.min(unbrokenHeight, breakerIndex * depth);
  const deepWavelength = TAU / deepWaveNumber;
  const rootHL = Math.sqrt(deepWaterHeight * deepWavelength);
  const runup = 1.1 * (
    0.35 * beachSlope * rootHL +
    0.5 * Math.sqrt(deepWaterHeight * deepWavelength * (0.563 * beachSlope * beachSlope + 0.004))
  );
  const surfZoneWidth = Math.max(2, Math.min(45, 1.5 * rootHL));
  const swashPhase = omega * time + alongshore * 0.09 + phase - (shoreDistance / surfZoneWidth) * TAU;
  const crest = Math.max(0, Math.sin(swashPhase));
  const surfEnvelope = 1 - smoothstep(surfZoneWidth * 0.68, surfZoneWidth, Math.max(0, shoreDistance));
  const foam = clamp(breaking * surfEnvelope * smoothstep(0.32, 0.9, crest) * foamNoise, 0, 1);
  const swash = runup * Math.sin(swashPhase);
  return {
    waveNumber, deepWaveNumber,
    celerity: omega / waveNumber,
    groupVelocity, deepGroupVelocity,
    shoalingCoefficient, unbrokenHeight, localWaveHeight,
    breakerRatio, breaking, foam,
    runup, swash, surfZoneWidth,
  };
}

export const SHORE_BREAKER_GLSL = [
'float gfcShoreSmooth(float a,float b,float x){',
'  float t=clamp((x-a)/max(b-a,0.0001),0.0,1.0);',
'  return t*t*(3.0-2.0*t);',
'}',
'// Returns (local wave height, breaker foam, signed swash/runup in metres).',
'vec3 gfcEvaluateShoreBreaker(float depth,float deepWaveHeight,float period,float beachSlope,float shoreDistance,float alongshore,float time,float phase){',
'  const float GFC_G=9.81;',
'  const float GFC_TAU=6.28318530718;',
'  float h=max(depth,0.02);',
'  float T=max(period,0.2);',
'  float omega=GFC_TAU/T;',
'  float cgDeep=GFC_G*T/12.5663706144;',
'  float cgShallow=sqrt(GFC_G*h);',
'  float shoaling=clamp(sqrt(cgDeep/max(cgShallow,0.05)),0.5,3.0);',
'  float unbroken=deepWaveHeight*shoaling;',
'  float ratio=unbroken/h;',
'  float breaking=gfcShoreSmooth(0.52,0.78,ratio);',
'  float localHeight=min(unbroken,0.78*h);',
'  float deepLength=GFC_G*T*T/GFC_TAU;',
'  float rootHL=sqrt(max(deepWaveHeight*deepLength,0.0));',
'  float slope=max(beachSlope,0.001);',
'  float runup=1.1*(0.35*slope*rootHL+0.5*sqrt(max(deepWaveHeight*deepLength*(0.563*slope*slope+0.004),0.0)));',
'  float surfWidth=max(2.0,min(45.0,1.5*rootHL));',
'  float theta=omega*time+alongshore*0.09+phase-(shoreDistance/surfWidth)*GFC_TAU;',
'  float crest=max(0.0,sin(theta));',
'  float envelope=1.0-gfcShoreSmooth(surfWidth*0.68,surfWidth,max(shoreDistance,0.0));',
'  float foam=clamp(breaking*envelope*gfcShoreSmooth(0.32,0.9,crest),0.0,1.0);',
'  float swash=runup*sin(theta);',
'  return vec3(localHeight,foam,swash);',
'}'
].join('\n');

export function createShoreBreakerUniforms({
  deepWaterHeight = 1.2,
  period = 6,
  beachSlope = 0.06,
  time = 0,
  phase = 0,
} = {}) {
  for (const [v, n] of [[deepWaterHeight, 'deepWaterHeight'], [period, 'period'], [beachSlope, 'beachSlope'], [time, 'time'], [phase, 'phase']]) finite(v, n);
  if (deepWaterHeight <= 0 || period <= 0 || beachSlope <= 0) throw new RangeError('invalid shore uniforms');
  return {
    uGfcDeepWaveHeight: { value: deepWaterHeight },
    uGfcWavePeriod: { value: period },
    uGfcBeachSlope: { value: beachSlope },
    uGfcShoreTime: { value: time },
    uGfcShorePhase: { value: phase },
  };
}
