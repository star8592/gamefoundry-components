import * as THREE from 'three';

export const UNDERWATER_PRESETS = Object.freeze({
  clear: Object.freeze({
    absorption: Object.freeze([0.115, 0.031, 0.021]),
    scattering: Object.freeze([0.025, 0.19, 0.24]),
    causticStrength: 0.55,
    causticScale: 0.065,
  }),
  coastal: Object.freeze({
    absorption: Object.freeze([0.22, 0.075, 0.038]),
    scattering: Object.freeze([0.045, 0.24, 0.22]),
    causticStrength: 0.38,
    causticScale: 0.058,
  }),
  turbid: Object.freeze({
    absorption: Object.freeze([0.48, 0.22, 0.11]),
    scattering: Object.freeze([0.075, 0.21, 0.15]),
    causticStrength: 0.16,
    causticScale: 0.045,
  }),
});

function validateRgb(rgb, name) {
  if (!Array.isArray(rgb) || rgb.length !== 3 || !rgb.every(Number.isFinite)) {
    throw new TypeError(name + ' must be a finite RGB triple');
  }
  return rgb;
}
function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
function smoothstep(a, b, x) {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}

/** Per-channel Beer-Lambert extinction plus single-scatter in-scattering. */
export function evaluateUnderwaterAttenuation({
  radiance = [1, 1, 1],
  absorption = UNDERWATER_PRESETS.clear.absorption,
  scattering = UNDERWATER_PRESETS.clear.scattering,
  distance = 0,
} = {}) {
  validateRgb(radiance, 'radiance');
  validateRgb(absorption, 'absorption');
  validateRgb(scattering, 'scattering');
  if (!Number.isFinite(distance) || distance < 0) throw new RangeError('distance must be non-negative');
  const transmittance = absorption.map(k => Math.exp(-Math.max(0, k) * distance));
  const color = radiance.map((v, i) => v * transmittance[i] + scattering[i] * (1 - transmittance[i]));
  return { transmittance, color, distance };
}

/** Smooth eye/surface crossing: 0 above, 1 below, no hard waterline pop. */
export function evaluateUnderwaterMix(cameraY, surfaceY = 0, transitionBand = 0.45) {
  if (![cameraY, surfaceY, transitionBand].every(Number.isFinite) || transitionBand <= 0) {
    throw new RangeError('invalid underwater transition inputs');
  }
  return 1 - smoothstep(-transitionBand, transitionBand, cameraY - surfaceY);
}

/** CPU reference for the low-cost animated caustic tile used by the GLSL path. */
export function evaluateUnderwaterCaustic(x, z, time, scale = 0.065, speed = 1) {
  for (const [v, n] of [[x, 'x'], [z, 'z'], [time, 'time'], [scale, 'scale'], [speed, 'speed']]) {
    if (!Number.isFinite(v)) throw new RangeError('invalid caustic ' + n);
  }
  if (scale <= 0 || speed < 0) throw new RangeError('invalid caustic scale/speed');
  const px = x * scale, pz = z * scale, t = time * speed;
  const a = Math.sin(px * 9 + t * 0.7) * Math.sin(pz * 8 - t * 0.5);
  const b = Math.sin(px * 14 - t * 0.4) * Math.cos(pz * 11 + t * 0.6);
  return clamp(Math.pow(clamp((a + b) * 0.25 + 0.5, 0, 1), 2) * 1.35, 0, 1);
}

export const UNDERWATER_GLSL = [
'// Per-channel Beer-Lambert extinction and single-scatter in-scattering.',
'vec3 gfcApplyUnderwater(vec3 radiance,vec3 absorption,vec3 scattering,float distanceToEye){',
'  vec3 transmittance=exp(-max(absorption,vec3(0.0))*max(distanceToEye,0.0));',
'  return radiance*transmittance+scattering*(vec3(1.0)-transmittance);',
'}',
'float gfcUnderwaterMix(float cameraY,float surfaceY,float transitionBand){',
'  float band=max(transitionBand,0.001);',
'  float t=clamp((cameraY-surfaceY+band)/(2.0*band),0.0,1.0);',
'  return 1.0-t*t*(3.0-2.0*t);',
'}',
'// Two incommensurate, animated world-space wave products make a cheap caustic web.',
'float gfcUnderwaterCaustic(vec2 worldXZ,float time,float scale,float speed){',
'  vec2 p=worldXZ*scale;',
'  float t=time*speed;',
'  float a=sin(p.x*9.0+t*0.7)*sin(p.y*8.0-t*0.5);',
'  float b=sin(p.x*14.0-t*0.4)*cos(p.y*11.0+t*0.6);',
'  float v=clamp((a+b)*0.25+0.5,0.0,1.0);',
'  return clamp(v*v*1.35,0.0,1.0);',
'}'
].join('\n');

export function createUnderwaterUniforms({ preset = 'coastal', causticStrength, causticScale, causticSpeed = 1 } = {}) {
  const p = typeof preset === 'string' ? UNDERWATER_PRESETS[preset] : preset;
  if (!p) throw new RangeError('unknown underwater preset');
  const absorption = validateRgb([...p.absorption], 'preset.absorption');
  const scattering = validateRgb([...p.scattering], 'preset.scattering');
  const strength = causticStrength ?? p.causticStrength;
  const scale = causticScale ?? p.causticScale;
  if (![strength, scale, causticSpeed].every(Number.isFinite) || strength < 0 || scale <= 0 || causticSpeed < 0) {
    throw new RangeError('invalid underwater uniform values');
  }
  return {
    uGfcWaterAbsorption: { value: new THREE.Vector3(...absorption) },
    uGfcWaterScattering: { value: new THREE.Vector3(...scattering) },
    uGfcCausticStrength: { value: strength },
    uGfcCausticScale: { value: scale },
    uGfcCausticSpeed: { value: causticSpeed },
    uGfcUnderwaterMix: { value: 0 },
  };
}
