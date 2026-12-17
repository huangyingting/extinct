import { useEffect, useMemo, useRef, type RefObject } from 'react';
import { useFrame } from '@react-three/fiber';
import { MeshReflectorMaterial } from '@react-three/drei';
import { MeshReflectorMaterial as Reflector } from '@react-three/drei/materials/MeshReflectorMaterial';
import { DataTexture, RepeatWrapping, RGBAFormat, Vector2, Vector3, type Mesh, type MeshStandardMaterial } from 'three';
import { agents } from '../state';
import { WATER_LEVEL, WORLD_SIZE } from '../world/terrain';

/** Tileable ripple normal map from a sum of integer-frequency waves. */
function rippleNormals(size = 256) {
  const data = new Uint8Array(size * size * 4);
  const waves = [
    [3, 1, 0.0], [1, 4, 1.7], [5, -2, 0.4], [-2, 7, 2.9], [9, 3, 1.1], [-7, -6, 0.6], [13, -4, 2.2],
  ];
  const height = (x: number, y: number) =>
    waves.reduce((sum, [kx, ky, phase], i) => sum + Math.sin(2 * Math.PI * (kx * x + ky * y) + phase) / (1 + i * 0.7), 0);
  const e = 1 / size;
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      const x = i / size;
      const y = j / size;
      const dx = (height(x + e, y) - height(x - e, y)) * 0.6;
      const dy = (height(x, y + e) - height(x, y - e)) * 0.6;
      const len = Math.hypot(dx, dy, 1);
      const o = (j * size + i) * 4;
      data[o] = ((-dx / len) * 0.5 + 0.5) * 255;
      data[o + 1] = ((-dy / len) * 0.5 + 0.5) * 255;
      data[o + 2] = ((1 / len) * 0.5 + 0.5) * 255;
      data[o + 3] = 255;
    }
  }
  const texture = new DataTexture(data, size, size, RGBAFormat);
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.repeat.set(WORLD_SIZE / 9, WORLD_SIZE / 9);
  texture.needsUpdate = true;
  return texture;
}

/**
 * Seiche surge for the impact scene: the river rises over its banks and drains back in pulses,
 * after the surge deposits described at Tanis. Time is compressed (minutes in reality).
 */
export function surgeLevel(t: number) {
  // Two surges of decreasing height, repeating every 75 s.
  const u = t % 75;
  const pulse = (start: number, rise: number, hold: number, fall: number, height: number) => {
    const v = u - start;
    if (v < 0 || v > rise + hold + fall) return 0;
    if (v < rise) return height * Math.sin((v / rise) * Math.PI * 0.5) ** 2;
    if (v < rise + hold) return height;
    return height * Math.cos(((v - rise - hold) / fall) * Math.PI * 0.5) ** 2;
  };
  return pulse(10, 7, 6, 14, 1.7) + pulse(42, 6, 4, 12, 1.1);
}

/**
 * `reflect` renders a true planar reflection; without it the water mirrors only the sky (environment map).
 * Hell Creek rivers carried a lot of fine sediment, so the water is a dull, silty brown-green.
 */
export function Water({ waterline, tint = '#3a3a2c', reflect = true, surge = false, sea = false }: {
  waterline: RefObject<number>; tint?: string; reflect?: boolean; surge?: boolean; sea?: boolean;
}) {
  const normals = useMemo(() => rippleNormals(), []);
  useEffect(() => () => normals.dispose(), [normals]);
  const normalScale = useMemo(() => (sea ? new Vector2(0.32, 0.32) : new Vector2(0.18, 0.18)), [sea]);
  const mesh = useRef<Mesh>(null);
  const contacts = useMemo(() => Array.from({ length: 8 }, () => new Vector3()), []);
  const shadeWater = useMemo(() => function (this: MeshStandardMaterial, shader: Parameters<MeshStandardMaterial['onBeforeCompile']>[0]) {
    if (reflect) {
      Reflector.prototype.onBeforeCompile.call(this, shader);
      // Use the animated metre-scale UVs and mix the reflection after lighting; multiplying it
      // by the dark river albedo alone loses the silhouette against the sky's specular light.
      shader.fragmentShader = shader.fragmentShader
        .replace('vUv * normalScale', 'vNormalMapUv')
        .replace('my_normal.xz * 0.05', 'my_normal.xz * 0.019')
        .replace('#include <opaque_fragment>', `
          outgoingLight = mix(outgoingLight, merge.rgb * 0.58, 0.44);
          #include <opaque_fragment>`);
    }
    shader.uniforms.wading = { value: contacts };
    shader.vertexShader = `varying vec2 riverPoint;\n${shader.vertexShader}`.replace('#include <begin_vertex>', `
      #include <begin_vertex>
      riverPoint = (modelMatrix * vec4(position, 1.0)).xz;`);
    shader.fragmentShader = `varying vec2 riverPoint; uniform vec3 wading[8];\n${shader.fragmentShader}`
      .replace('#include <opaque_fragment>', `
        for (int i = 0; i < 8; ++i) {
          if (wading[i].z <= 0.0) break;
          vec2 d = riverPoint - wading[i].xy;
          float contact = max(0.0, 1.0 - dot(d, d) * 1.2);
          outgoingLight *= 1.0 - contact * contact * wading[i].z;
        }
        // A steep view reveals more of the submerged silhouette than a grazing one.
        float incidence = clamp(abs(dot(normalize(vViewPosition), nonPerturbedNormal)), 0.0, 1.0);
        float nearWater = 1.0 - smoothstep(4.0, 9.0, length(vViewPosition));
        diffuseColor.a *= 1.0 - 0.57 * pow(incidence, 1.35);
        diffuseColor.a *= 1.0 - 0.68 * nearWater * smoothstep(0.08, 0.55, incidence);
        outgoingLight *= 1.0 - 0.28 * incidence;
        #include <opaque_fragment>`);
  }, [contacts, reflect]);
  const clock = useRef(0);
  useFrame((_, delta) => {
    clock.current += delta;
    const speed = surge ? 3 : sea ? 2 : 1;
    normals.offset.x += delta * 0.006 * speed;
    normals.offset.y += delta * 0.011 * speed;
    if (surge && mesh.current) mesh.current.position.y = WATER_LEVEL + surgeLevel(clock.current);
    const level = waterline.current = mesh.current!.position.y;
    let i = 0;
    for (const animal of agents.values()) {
      for (const foot of animal.feet) {
        if (i < contacts.length && foot.y < level + 0.32) {
          contacts[i++].set(foot.x, foot.z, Math.min(0.79, (level + 0.32 - foot.y) * 2.4));
        }
      }
    }
    if (i < contacts.length) contacts[i].z = 0;
  });
  return (
    <mesh ref={mesh} rotation-x={-Math.PI / 2} position-y={WATER_LEVEL}>
      <planeGeometry args={[WORLD_SIZE, WORLD_SIZE]} />
      {reflect ? (
      <MeshReflectorMaterial
        onBeforeCompile={shadeWater}
        resolution={512}
        blur={[200, 60]}
        mixBlur={0.8}
        mixStrength={1.0}
        mixContrast={1}
        mirror={0.55}
        depthScale={0}
        color={tint}
        transparent
        opacity={0.86}
        depthWrite={false}
        metalness={0.1}
        roughness={0.12}
        normalMap={normals}
        normalScale={normalScale}
      />
      ) : (
        <meshStandardMaterial onBeforeCompile={shadeWater} color={tint} metalness={0.9} roughness={0.08} normalMap={normals} normalScale={normalScale} transparent opacity={0.9} depthWrite={false} />
      )}
    </mesh>
  );
}
