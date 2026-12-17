import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { BufferGeometry, DoubleSide, Float32BufferAttribute, InstancedBufferAttribute, InstancedMesh, Object3D } from 'three';
import { FOREST_CENTRE, mulberry32, riverX, terrainHeight, WATER_LEVEL } from '../world/terrain';

function insect() {
  const geometry = new BufferGeometry();
  const vertices = [
    -0.004, 0, 0.023, 0.004, 0, 0.023, 0, 0, -0.061,
    0, -0.004, 0.018, 0, 0.005, 0.018, 0, 0, -0.061,
    -0.007, 0, 0.02, 0.007, 0, 0.02, 0, 0, 0.032,
  ];
  const colors = Array.from({ length: 9 }, () => [0.038, 0.105, 0.09]).flat();
  for (const side of [-1, 1]) {
    for (const pair of [-1, 1]) {
      const z = 0.006 + pair * 0.018;
      vertices.push(0, 0, 0.01, side * 0.056, 0, z + 0.006, side * 0.063, 0, z - 0.008);
      colors.push(0.11, 0.14, 0.11, 0.79, 0.76, 0.6, 0.31, 0.36, 0.32);
    }
  }
  geometry.setAttribute('position', new Float32BufferAttribute(vertices, 3));
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
  return geometry;
}

export function Dragonflies({ forest }: { forest: boolean }) {
  const swarm = useRef<InstancedMesh>(null);
  const dummy = useMemo(() => new Object3D(), []);
  const insects = useMemo(() => {
    const random = mulberry32(91);
    return Array.from({ length: 76 }, () => {
      const z = forest ? FOREST_CENTRE[1] + random() * 90 - 45 : random() * 160 - 112;
      const x = forest ? FOREST_CENTRE[0] + random() * 100 - 50 : riverX(z) + 10 + random() * 29;
      return { x, z, y: Math.max(WATER_LEVEL, terrainHeight(x, z)) + 0.52 + random() * 1.2,
        phase: random() * 30, rate: 0.7 + random() * 0.7, heading: 0 };
    });
  }, [forest]);
  const geometry = useMemo(() => insect().setAttribute('beats', new InstancedBufferAttribute(new Float32Array(insects.length * 2), 2)), [insects]);
  useFrame(({ camera, clock }, dt) => {
    const mesh = swarm.current!;
    let count = 0;
    const beats = geometry.getAttribute('beats');
    for (const fly of insects) {
      const { x, y, z, phase, rate } = fly;
      const d2 = (camera.position.x - x) ** 2 + (camera.position.z - z) ** 2;
      if (d2 > 900 || camera.position.y - y > 22) continue;
      const t = clock.elapsedTime * rate + phase;
      // Slowing the path clock almost to a stop produces hovering between darts.
      const u = t + 0.49 * Math.sin(t * 2);
      dummy.position.set(x + 1.6 * Math.cos(u), y + 0.25 * Math.sin(u * 1.4), z + 1.25 * Math.sin(u * 1.7));
      const turn = Math.atan2(-1.6 * Math.sin(u), 2.125 * Math.cos(u * 1.7)) - fly.heading;
      fly.heading += Math.atan2(Math.sin(turn), Math.cos(turn)) * (1 - Math.exp(-dt * 10));
      dummy.rotation.set(0.1, fly.heading, 0.24 * Math.sin(t), 'YXZ');
      const beat = clock.elapsedTime * (125 + 12 * rate) + phase;
      beats.setXY(count, Math.sin(beat), Math.sin(beat - 1.8));
      dummy.updateMatrix();
      mesh.setMatrixAt(count++, dummy.matrix);
    }
    mesh.count = count;
    beats.needsUpdate = true;
    mesh.instanceMatrix.needsUpdate = true;
  });
  return <instancedMesh name="dragonflies" ref={swarm} args={[geometry, undefined, insects.length]} frustumCulled={false}>
    <meshBasicMaterial vertexColors side={DoubleSide} transparent opacity={0.82} depthWrite={false}
      onBeforeCompile={(shader) => {
        shader.vertexShader = `attribute vec2 beats;\n${shader.vertexShader}`.replace('#include <begin_vertex>', `
          #include <begin_vertex>
          if (abs(position.x) > 0.02) {
            float angle = 0.61 * (position.z > 0.0 ? beats.x : beats.y);
            transformed.x *= cos(angle);
            transformed.y += abs(position.x) * sin(angle);
          }`);
      }} />
  </instancedMesh>;
}
