import { useMemo, useRef, type RefObject } from 'react';
import { useFrame } from '@react-three/fiber';
import { InstancedMesh, MathUtils, Object3D, Vector3 } from 'three';
import { surfaceHeight, weather } from '../three/weather';
import type { Ripples } from '../world/ripples';
import { agents } from '../state';
import { mulberry32 } from '../world/terrain';

const waveCapacity = 12;
const lifetime = 2.6;

function createPool() {
  const random = mulberry32(823);
  const waves = Array.from({ length: waveCapacity }, () => ({
    x: 0, z: 0, age: lifetime, strength: 0,
    drops: Array.from({ length: 32 }, () => {
      const angle = random() * Math.PI * 2;
      return {
        x: Math.cos(angle), z: Math.sin(angle), speed: 0.42 + random() * 1.48,
        lift: 0.7 + random() * 2.6, size: 0.006 + random() ** 2 * 0.021,
      };
    }),
  }));
  return { waves, cursor: 0, last: new WeakMap<Vector3, Vector3>(), stamp: new Object3D() };
}

/** Impulses originate at the waterline, not at the later touchdown on the riverbed. */
export function Splashes({ waterline, ripples }: { waterline: RefObject<number>; ripples: Ripples }) {
  const pool = useMemo(createPool, []);
  const rings = useRef<InstancedMesh>(null);
  const spray = useRef<InstancedMesh>(null);
  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.1);
    if (dt <= 0) return;
    const { last, waves, stamp } = pool;
    const level = waterline.current;
    for (const animal of agents.values()) {
      for (const p of animal.feet) {
        const prev = last.get(p);
        const clearance = p.y - level - surfaceHeight(p.x, p.z);
        if (!prev) { last.set(p, new Vector3(p.x, clearance, p.z)); continue; }
        const entering = prev.y > 0 && clearance <= 0;
        const leaving = prev.y <= 0 && clearance > 0;
        if (entering || leaving) {
          const speed = Math.abs(clearance - prev.y) / dt;
          const f = prev.y / (prev.y - clearance);
          const wave = waves[pool.cursor++ % waveCapacity];
          wave.x = MathUtils.lerp(prev.x, p.x, f);
          wave.z = MathUtils.lerp(prev.z, p.z, f);
          wave.age = dt * (1 - f);
          wave.strength = MathUtils.clamp(speed * 0.54, 0.33, 1.08) * (entering ? 1 : 0.56);
          ripples.disturb(wave.x, wave.z, wave.strength * (entering ? 1.6 : -1.1));
        }
        prev.set(p.x, clearance, p.z);
      }
    }
    const water = rings.current!, drops = spray.current!;
    water.count = drops.count = 0;
    for (const wave of waves) {
      const { age, strength, x, z } = wave;
      if (age >= lifetime) continue;
      wave.age += dt;
      const surface = level + surfaceHeight(x, z);
      stamp.position.set(x, surface + 0.012, z);
      stamp.scale.setScalar(0.21 + age * (0.87 + 0.36 * strength));
      stamp.updateMatrix();
      // Store the fading crest intensity in the unused vertical scale of the horizontal quad.
      stamp.matrix.elements[5] = strength * (1 - age / lifetime) ** 2;
      water.setMatrixAt(water.count++, stamp.matrix);
      if (age > 0.76) continue;
      for (const drop of wave.drops) {
        const lift = drop.lift * strength;
        const y = age * (lift - 4.905 * age);
        if (y < 0) continue;
        const radius = 0.14 + drop.speed * strength * age;
        const drift = age * age * 0.0015 / drop.size;
        stamp.position.set(x + radius * drop.x + weather.uAir.value.x * drift, surface + y,
          z + radius * drop.z + weather.uAir.value.y * drift);
        stamp.scale.set(drop.size, drop.size * (1 + Math.abs(lift - 9.81 * age)), drop.size);
        stamp.updateMatrix();
        drops.setMatrixAt(drops.count++, stamp.matrix);
      }
    }
    water.visible = water.count > 0;
    drops.visible = drops.count > 0;
    if (water.visible) water.instanceMatrix.needsUpdate = true;
    if (drops.visible) drops.instanceMatrix.needsUpdate = true;
  });
  return <>
    <instancedMesh ref={rings} name="foot-ripples" args={[undefined, undefined, waveCapacity]} frustumCulled={false} renderOrder={2}>
      <planeGeometry args={[2.2, 2.2]} />
      <shaderMaterial transparent depthWrite={false}
        vertexShader={`
          varying vec3 crest;
          void main() {
            crest = vec3(position.xy, instanceMatrix[1][1]);
            gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position.x, 0., -position.y, 1.);
          }`}
        fragmentShader={`
          varying vec3 crest;
          void main() {
            vec2 p = crest.xy;
            float noise = sin(31.0*p.x + 7.0*p.y) * sin(19.0*p.y - 12.0*p.x);
            float r = length(p) + 0.023 * noise + 0.028 * sin(9.0*p.y + 3.0*p.x);
            float d = min(abs(r - 0.96), abs(r - 0.73) * 1.6);
            float width = 0.015 + 0.1 * crest.z;
            float wave = 1.0 - smoothstep(0.0, width, d);
            gl_FragColor = vec4(0.74, 0.8, 0.72, wave * crest.z * max(0.0, 0.34 + 0.45 * noise));
          }`} />
    </instancedMesh>
    <instancedMesh ref={spray} name="foot-spray" args={[undefined, undefined, waveCapacity * pool.waves[0].drops.length]} frustumCulled={false} renderOrder={3}>
      <icosahedronGeometry args={[1, 0]} />
      <meshStandardMaterial color="#a8bcba" roughness={0.14} transparent opacity={0.55} depthWrite={false} />
    </instancedMesh>
  </>;
}
