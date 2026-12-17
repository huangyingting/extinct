import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { InstancedBufferAttribute, InstancedMesh, Object3D, Vector3 } from 'three';
import { agents } from '../state';
import { mudMask, terrainHeight, WATER_LEVEL } from '../world/terrain';

const capacity = 128;

/** Only a change to the planted target stamps the ground, never a passing swing foot. */
export function Tracks() {
  const mesh = useRef<InstancedMesh>(null);
  const state = useMemo(() => ({
    last: new WeakMap<Vector3, Vector3>(), cursor: 0, stamp: new Object3D(),
    marks: new InstancedBufferAttribute(new Float32Array(capacity * 3), 3),
    time: { value: 0 },
  }), []);
  useFrame((_, dt) => {
    const batch = mesh.current!;
    const { last, stamp, marks, time } = state;
    time.value += Math.min(dt, 0.1);
    for (const animal of agents.values()) {
      for (const point of animal.landings) {
        const previous = last.get(point);
        if (!previous) { last.set(point, point.clone()); continue; }
        if (previous.distanceToSquared(point) < 0.04) continue;
        previous.copy(point);
        const { x, z } = point;
        const y = terrainHeight(x, z);
        if (y < WATER_LEVEL) continue;
        const biped = animal.species !== 'triceratops';
        stamp.position.set(x, y + 0.012, z);
        stamp.rotation.set(
          -Math.atan(terrainHeight(x, z + 0.5) - terrainHeight(x, z - 0.5)),
          animal.heading,
          Math.atan(terrainHeight(x + 0.5, z) - terrainHeight(x - 0.5, z)), 'ZXY',
        );
        stamp.scale.setScalar(animal.species === 'anzu' ? 0.29 : biped ? 0.93 : 0.62);
        stamp.updateMatrix();
        const i = state.cursor++ % capacity;
        batch.setMatrixAt(i, stamp.matrix);
        batch.count = Math.min(state.cursor, capacity);
        marks.setXYZ(i, time.value, biped ? 1 : 0, 0.26 + 0.35 * mudMask(x, z));
        batch.instanceMatrix.needsUpdate = marks.needsUpdate = true;
      }
    }
  });
  return <instancedMesh ref={mesh} name="tracks" args={[undefined, undefined, capacity]} count={0} frustumCulled={false}>
    <planeGeometry>
      <primitive attach="attributes-mark" object={state.marks} />
    </planeGeometry>
    <shaderMaterial transparent depthWrite={false} uniforms={{ clock: state.time }}
      vertexShader={`
        attribute vec3 mark;
        uniform float clock;
        varying vec4 printData;
        void main() {
          printData = vec4(position.xy, mark.y, mark.z * (1.0 - smoothstep(9.0, 19.0, clock - mark.x)));
          gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position.x, 0., -position.y, 1.);
        }`}
      fragmentShader={`
        varying vec4 printData;
        void main() {
          vec2 p = printData.xy;
          float d = length(p * vec2(1.1, 1.0)) - 0.35;
          if (printData.z > 0.5) {
            d = length(p - vec2(0., -0.15)) - 0.18;
            d = min(d, length(vec2(p.x, p.y - clamp(p.y, -0.1, 0.34))) - 0.075);
            vec2 q = vec2(abs(p.x), p.y + 0.17);
            vec2 toe = vec2(0.29, 0.38);
            d = min(d, length(q - toe * clamp(dot(q, toe) / dot(toe, toe), 0., 1.)) - 0.078);
          }
          gl_FragColor = vec4(0.028, 0.016, 0.006, printData.w * (1.0 - smoothstep(-0.07, 0.055, d)));
        }`} />
  </instancedMesh>;
}
