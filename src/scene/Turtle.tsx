import { useMemo, useRef, type RefObject } from 'react';
import { useFrame } from '@react-three/fiber';
import { BufferAttribute, Color, Group, MathUtils, Mesh, MeshBasicMaterial, MeshStandardMaterial, RingGeometry, SphereGeometry } from 'three';
import { WATER_LEVEL } from '../world/terrain';

// Keep each wave at its point of origin as the animal moves on.
export function Wake({ root, radius }: { root: RefObject<Group | null>; radius: number }) {
  const rings = useRef<Group>(null);
  const time = useRef(0);
  const previous = useRef({ x: NaN, z: NaN, speed: 0 });
  useFrame((_, delta) => {
    const body = root.current!;
    const group = rings.current!;
    const dt = Math.min(delta, 0.1);
    const last = previous.current;
    if (Number.isFinite(last.x) && dt > 0) {
      const speed = Math.hypot(body.position.x - last.x, body.position.z - last.z) / dt;
      last.speed = MathUtils.damp(last.speed, speed, 3, dt);
    }
    last.x = body.position.x;
    last.z = body.position.z;
    group.quaternion.copy(body.quaternion).invert();
    group.position.set(0, WATER_LEVEL + 0.009 - body.position.y, 0).applyQuaternion(group.quaternion);
    time.current += dt;
    group.children.forEach((child, i) => {
      const ring = child as Mesh<RingGeometry, MeshBasicMaterial>;
      const age = (time.current / 3 + i / 3) % 1;
      if (ring.userData.age === undefined || age < ring.userData.age) {
        ring.userData.x = body.position.x;
        ring.userData.z = body.position.z;
        ring.userData.energy = Math.min(1, last.speed / (0.65 * radius));
        ring.rotation.set(-Math.PI / 2, body.rotation.y, 0, 'YXZ');
      }
      ring.userData.age = age;
      ring.position.set(ring.userData.x - body.position.x, 0, ring.userData.z - body.position.z);
      const width = radius * (0.37 + 1.9 * age);
      ring.scale.set(width, width + radius * 0.85, 1);
      ring.material.opacity = 0.15 * ring.userData.energy * Math.sin(Math.PI * age) * (1 - age);
    });
  });
  return <group ref={rings}>
    {[0, 1, 2].map((i) => <mesh key={i} rotation-x={-Math.PI / 2} renderOrder={1}>
      <ringGeometry args={[0.922, 1, 128]} />
      <meshBasicMaterial color="#f4edce" transparent depthWrite={false} onBeforeCompile={breakWave} />
    </mesh>)}
  </group>;
}

function breakWave(shader: Parameters<MeshBasicMaterial['onBeforeCompile']>[0]) {
  shader.vertexShader = `varying vec2 wave;\n${shader.vertexShader}`.replace('#include <begin_vertex>', `
    wave = position.xy;
    float wobble = 1.0 + 0.015 * sin(13.0 * position.x + 6.0 * position.y) + 0.012 * sin(19.0 * position.y);
    vec3 transformed = vec3(position.xy * wobble, 0.0);`);
  shader.fragmentShader = `varying vec2 wave;\n${shader.fragmentShader}`.replace('#include <opaque_fragment>', `
    float crest = max(0.0, 1.0 - abs(length(wave) - 0.961) * 25.6);
    diffuseColor.a *= crest * crest * (0.55 + 0.45 * sin(wave.x * 12.0 + wave.y * 9.0));
    #include <opaque_fragment>`);
}

function mottledSkin(shader: Parameters<MeshStandardMaterial['onBeforeCompile']>[0]) {
  shader.vertexShader = `varying vec3 surface;\n${shader.vertexShader}`.replace('#include <begin_vertex>', `
    #include <begin_vertex>
    surface = position;`);
  shader.fragmentShader = `varying vec3 surface;\n${shader.fragmentShader}`.replace('#include <color_fragment>', `
    #include <color_fragment>
    vec3 p = surface * 30.0;
    float grain = fract(sin(dot(floor(p * 5.0), vec3(7.13, 23.07, 44.3))) * 145.9);
    float streak = sin(p.y + 1.4 * sin(p.z * 0.45) + sin(p.x * 0.75) + grain);
    float spots = sin(p.x * 1.8 + sin(p.y)) * sin(p.z + p.y * 0.7);
    diffuseColor.rgb *= 0.55 + 0.23 * grain + 0.2 * spots + 0.14 * streak;
    diffuseColor.rgb += vec3(0.12, 0.075, 0.025) * smoothstep(0.78, 1.0, streak) * max(0.0, spots);`);
}

function shellGeometry() {
  const shell = new SphereGeometry(1, 112, 64);
  const p = shell.getAttribute('position');
  const colors = new Float32Array(p.count * 3);
  const color = new Color();
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const side = Math.abs(x);
    const seam = Math.min(
      Math.abs(side - 0.32 - 0.06 * Math.cos(z * 15)),
      Math.abs(y - 0.36),
      Math.abs(Math.sin(z * 8 + (side > 0.32 ? 1.5 : 0) + 0.35 * side)) * 0.13,
    );
    const relief = MathUtils.smoothstep(seam, 0, 0.033);
    const band = Math.cos(180 * seam + Math.sin(z * 19));
    const h = y > 0 ? 0.143 * y ** 0.89 + relief * 0.004 : y * 0.072;
    p.setXYZ(i, x * 0.235 * (1 - 0.1 * z), h, z * 0.296);
    color.set(y < 0.1 ? '#806641' : '#48432d').multiplyScalar(0.17 + relief * 0.84 + band * 0.16);
    color.toArray(colors, i * 3);
  }
  shell.setAttribute('color', new BufferAttribute(colors, 3));
  shell.computeVertexNormals();
  return shell;
}

interface Stroke { time: number; stroke: number; effort: number }

export function TurtleBody({ motion }: { motion: RefObject<Stroke> }) {
  const shell = useMemo(shellGeometry, []);
  const legs = useRef<Group>(null);
  const neck = useRef<Group>(null);
  useFrame(() => {
    const { time, stroke, effort } = motion.current;
    legs.current!.children.forEach((leg, i) => {
      const side = i % 2 ? 1 : -1;
      const beat = stroke + (i === 1 || i === 2 ? Math.PI : 0) - (i >= 2 ? 0.36 : 0);
      const power = beat + 0.22 * Math.sin(beat);
      leg.rotation.y = side * (0.32 + Math.sin(power) * (i < 2 ? 0.78 : 0.55) * effort);
      leg.rotation.z = side * (-0.28 - 0.25 * Math.cos(power) * effort);
      leg.rotation.x = effort * (0.5 + 0.48 * Math.cos(power));
    });
    neck.current!.rotation.y = Math.sin(time * 0.87) * (0.4 - 0.26 * effort);
    neck.current!.rotation.x = -0.22 - 0.08 * Math.cos(time * 1.1) - 0.14 * (1 - effort);
  });
  return <>
    <mesh geometry={shell} castShadow>
      <meshStandardMaterial vertexColors roughness={0.48} onBeforeCompile={mottledSkin} />
    </mesh>
    <group ref={neck} position={[0, 0.018, 0.22]}>
      <mesh position-z={0.078} scale={[0.049, 0.046, 0.13]}>
        <sphereGeometry args={[1, 24, 16]} /><meshStandardMaterial color="#594e36" onBeforeCompile={mottledSkin} />
      </mesh>
      <group position-z={0.19} rotation-x={0.22}>
        <mesh scale={[0.061, 0.04, 0.083]}>
          <sphereGeometry args={[1, 32, 18]} /><meshStandardMaterial color="#595432" roughness={0.48} onBeforeCompile={mottledSkin} />
        </mesh>
        <mesh position={[0, -0.016, 0.034]} scale={[0.048, 0.009, 0.06]}>
          <sphereGeometry args={[1, 24, 12]} /><meshStandardMaterial color="#1e1911" />
        </mesh>
        <mesh position={[0, -0.023, 0.029]} scale={[0.047, 0.017, 0.064]}>
          <sphereGeometry args={[1, 24, 12]} /><meshStandardMaterial color="#93805a" onBeforeCompile={mottledSkin} />
        </mesh>
        <mesh position={[0, -0.001, 0.05]} scale={[0.042, 0.019, 0.052]}>
          <sphereGeometry args={[1, 24, 12]} /><meshStandardMaterial color="#756946" onBeforeCompile={mottledSkin} />
        </mesh>
        {[-1, 1].map((side) => <group key={side}>
          <mesh position={[side * 0.046, 0.014, 0.036]}>
            <sphereGeometry args={[0.012, 16, 10]} /><meshStandardMaterial color="#ac803d" roughness={0.3} />
          </mesh>
          <mesh position={[side * 0.052, 0.015, 0.04]}>
            <sphereGeometry args={[0.008, 16, 10]} /><meshStandardMaterial color="#19170d" roughness={0.18} />
          </mesh>
          <mesh position={[side * 0.012, 0.008, 0.092]}>
            <sphereGeometry args={[0.003, 8, 6]} /><meshStandardMaterial color="#1b1912" />
          </mesh>
        </group>)}
      </group>
    </group>
    <group ref={legs}>
      {[-1, 1, -1, 1].map((side, i) => <group key={i} position={[side * 0.14, -0.014, i < 2 ? 0.16 : -0.16]}>
        <mesh position-x={side * 0.08} scale={[0.13, 0.024, 0.05]}>
          <sphereGeometry args={[1, 12, 8]} /><meshStandardMaterial color="#625938" />
        </mesh>
      </group>)}
    </group>
  </>;
}
