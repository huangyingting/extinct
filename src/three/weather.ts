import { Vector2 } from 'three';
import type { WakeSource } from '../world/ripples';

export const wakes = new Set<WakeSource>();

// Horizontal wind in metres per second, shared by foliage, spray and surface waves.
export const weather = {
  uTime: { value: 0 },
  uAir: { value: new Vector2(2, 1) },
  uSwell: { value: 0 },
};

export const windField = `
  uniform float uTime;
  uniform vec2 uAir;
  float gustAt(vec2 point) {
    vec2 p = point - uAir * uTime;
    return 0.86 + 0.31 * sin(dot(p, vec2(0.18, 0.13)))
                + 0.18 * sin(dot(p, vec2(0.41, -0.23)));
  }`;

// Gravity waves: (wave vector, rad/s, relative amplitude). Different wavelengths
// travel at different speeds. Use exactly the same phases for buoyancy and rendering.
const waves = [[0.8, 0.6, 1], [2.1, 0.4, 0.43], [1.6, 3.2, 0.23]].map(([x, z, a]) => ({
  x, z, a, omega: Math.sqrt(9.81 * Math.hypot(x, z)),
}));

export function surfaceHeight(x: number, z: number) {
  const t = weather.uTime.value;
  let height = 0;
  for (const w of waves) height += w.a * Math.sin(w.x * x + w.z * z - w.omega * t);
  return weather.uSwell.value * height;
}

export const waveField = `
  uniform float uSwell;
  vec3 gravityWaves(vec2 p) {
    vec3 result = vec3(0.0);
    ${waves.map(({ x, z, a, omega }) => `{
      vec2 k = vec2(${x}, ${z});
      float phase = dot(k, p) - ${omega} * uTime;
      result += ${a.toFixed(2)} * vec3(k * cos(phase), sin(phase));
    }`).join('\n')}
    return uSwell * result;
  }`;
