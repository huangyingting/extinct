import {
  BufferAttribute,
  Color,
  BufferGeometry,
  Group,
  InstancedMesh,
  Material,
  Matrix4,
  Mesh,
  MeshDepthMaterial,
  MeshStandardMaterial,
  Object3D,
  Quaternion,
  RGBADepthPacking,
  Vector3,
  Vector4,
} from 'three';
import type { Placement } from '../world/terrain';
import { weather, windField } from './weather';

export const windUniforms = {
  uSight: { value: new Vector4(9999, 9999, 9999, 9999) },
  uLowSight: { value: false },
  uAnimals: { value: Array.from({ length: 6 }, () => new Vector4(9999, 9999, 0, 1)) },
};

/**
 * Adds a cheap vertex sway to foliage. Displacement grows with the square of the
 * vertex height (geometry is baked so local Y is metres above the plant's base)
 * and is phase-shifted by each instance's world position.
 */
function addWind(material: Material, strength: number, leaves: boolean, understorey = false) {
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, weather);
    shader.uniforms.uAnimals = windUniforms.uAnimals;
    shader.uniforms.uSight = windUniforms.uSight;
    shader.uniforms.uLowSight = windUniforms.uLowSight;
    shader.uniforms.uWind = { value: strength };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        ${windField}
        uniform float uWind;
        uniform vec4 uAnimals[6], uSight;
        uniform bool uLowSight;`)
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vec3 windOrigin = vec3(0.0);
        #ifdef USE_INSTANCING
          windOrigin = instanceMatrix[3].xyz;
        #endif
        // Transform the common wind back into each randomly rotated plant's frame.
        vec2 localAir = vec2(dot(uAir, normalize(instanceMatrix[0].xz)),
                             dot(uAir, normalize(instanceMatrix[2].xz)));
        float gust = gustAt(windOrigin.xz);
        float h = max(0.0, transformed.y);
        float bend = min(0.14 * h, uWind * h * h);
        float sway = sin(2.3 * uTime + dot(windOrigin.xz, vec2(0.41, 0.19)));
        transformed.xz += localAir * (0.105 * bend * gust * (length(uAir) * gust + sway));
        ${leaves ? `
        vec3 branch = (instanceMatrix * vec4(position, 1.0)).xyz;
        float flutter = sin(dot(branch, vec3(3.1, 4.7, 2.2)) - uTime * 9.0);
        float tip = min(h, 1.0) * gust * flutter;
        transformed.y += 0.004 * tip * length(uAir);
        transformed.xz += 0.003 * tip * localAir;` : ''}
        ${understorey ? `
        // Bend the understorey around a short capsule along the animal's body.
        float press = 0.0;
        for (int i = 0; i < 6; ++i) {
          vec2 d = windOrigin.xz - uAnimals[i].xy;
          vec2 axis = uAnimals[i].zw;
          d -= axis * clamp(dot(axis, d), -1.65, 1.15);
          press = max(press, 1.0 - smoothstep(0.45, 3.6, dot(d, d)));
        }
        transformed.y *= 1.0 - press * 0.8;
        if (uLowSight) {
          vec2 ray = uSight.zw - uSight.xy;
          vec2 d = windOrigin.xz - uSight.xy;
          d -= ray * clamp(dot(d, ray) / max(0.01, dot(ray, ray)), 0.0, 1.0);
          transformed.y *= mix(0.08, 1.0, smoothstep(1.1, 2.3, length(d)));
        }
        transformed.xz *= 1.0 + press * 0.2;` : ''}`,
      );
    if (!understorey) {
      // Fade entire foreground trees, not a hole cut through individual leaves.
      shader.vertexShader = `varying float obstruction;\n${shader.vertexShader}`
        .replace('#include <project_vertex>', `
          vec2 axis = uSight.zw - uSight.xy;
          vec2 offset = windOrigin.xz - uSight.xy;
          float along = clamp(dot(offset, axis) / max(dot(axis, axis), 0.01), 0.0, 0.95);
          float radius = min(5.0, 0.2 * length(axis));
          obstruction = 1.0 - smoothstep(radius, radius + 2.0, length(offset - axis * along));
          #include <project_vertex>`);
      shader.fragmentShader = `varying float obstruction;\n${shader.fragmentShader}`
        .replace('#include <clipping_planes_fragment>', `
          #include <clipping_planes_fragment>
          if (obstruction > fract(52.982 * fract(dot(gl_FragCoord.xy, vec2(0.06711, 0.00584))))) discard;`);
    }
    if (leaves && material instanceof MeshStandardMaterial) {
      // The single directional sun has already been attenuated by the shadow map.
      shader.fragmentShader = shader.fragmentShader.replace('#include <lights_fragment_begin>', `
        #include <lights_fragment_begin>
        #if NUM_DIR_LIGHTS == 1
          float backlit = max(0.0, -dot(geometryNormal, directLight.direction));
          reflectedLight.directDiffuse += directLight.color * diffuseColor.rgb *
            vec3(0.085, 0.11, 0.046) * backlit;
        #endif`);
    }
  };
  material.customProgramCacheKey = () => `wind-${strength}-${understorey}-${leaves}`;
}

/** Copy an attribute to plain floats (meshopt/quantized sources use normalized ints). */
function toFloat(attribute: BufferAttribute, itemSize: number) {
  const array = new Float32Array(attribute.count * itemSize);
  for (let i = 0; i < attribute.count; i++) {
    for (let c = 0; c < itemSize; c++) array[i * itemSize + c] = attribute.getComponent(i, c);
  }
  return new BufferAttribute(array, itemSize);
}

/** Geometry with the node transform baked in, so local space is metres, Y-up, base at 0. */
function bakeGeometry(mesh: Mesh, matrix: Matrix4): BufferGeometry {
  const geometry = mesh.geometry.clone();
  for (const name of ['position', 'normal', 'tangent'] as const) {
    const attribute = geometry.getAttribute(name) as BufferAttribute | undefined;
    if (attribute) geometry.setAttribute(name, toFloat(attribute, attribute.itemSize));
  }
  geometry.applyMatrix4(matrix);
  geometry.computeBoundingSphere();
  return geometry;
}

export interface InstanceOptions {
  castShadow?: boolean;
  receiveShadow?: boolean;
  wind?: number;
  understorey?: boolean;
  /** Adjust imported materials, e.g. to tone down glossy foliage. */
  tweak?: (material: MeshStandardMaterial) => void;
  /** Keep only sub-meshes whose material name passes, e.g. to drop foliage from dead trees. */
  include?: (materialName: string) => boolean;
  /** Per-instance brightness/hue variation (0 = none) so repeated models do not read as clones. */
  tint?: number;
  /** Hide whole chunks beyond this distance from the camera (small plants are invisible far away). */
  cullDistance?: number;
}

/** Show only the chunks of a distance-culled instance group that are within range of the camera. */
export function cullChunks(group: Group, camera: Vector3, distance: number) {
  for (const child of group.children) {
    const sphere = (child as InstancedMesh).boundingSphere;
    if (sphere) child.visible = sphere.center.distanceTo(camera) - sphere.radius < distance;
  }
}

/** Deterministic per-placement colour: slight brightness, warmth and saturation changes. */
function instanceTint(p: Placement, amount: number, target: Color) {
  const h = Math.sin(p.x * 12.9898 + p.z * 78.233) * 43758.5453;
  const a = h - Math.floor(h);
  const b = (h * 7.13) - Math.floor(h * 7.13);
  const light = 1 - amount * 0.5 + amount * a;
  const warm = (b - 0.5) * amount * 0.6;
  return target.setRGB(light * (1 + warm), light, light * (1 - warm * 1.4));
}

/** Spatial chunk size; each chunk is a separate InstancedMesh so the renderer can frustum-cull it. */
const CHUNK_METRES = 60;

function chunk(placements: Placement[]) {
  const cells = new Map<string, Placement[]>();
  for (const p of placements) {
    const key = `${Math.floor(p.x / CHUNK_METRES)},${Math.floor(p.z / CHUNK_METRES)}`;
    if (!cells.has(key)) cells.set(key, []);
    cells.get(key)!.push(p);
  }
  return [...cells.values()];
}

/**
 * Build InstancedMeshes for every sub-mesh of a glTF scene, placed on the terrain.
 * Placements are split into spatial chunks: one bounding sphere per chunk lets the main,
 * shadow, reflection and AO passes skip vegetation that is off-screen.
 */
export function buildInstances(scene: Object3D, placements: Placement[], options: InstanceOptions = {}) {
  const group = new Group();
  scene.updateMatrixWorld(true);
  const rootInverse = new Matrix4().copy(scene.matrixWorld).invert();
  const matrix = new Matrix4();
  const quaternion = new Quaternion();
  const up = new Vector3(0, 1, 0);
  const position = new Vector3();
  const scale = new Vector3();
  const chunks = chunk(placements);
  const color = new Color();

  scene.traverse((object) => {
    const mesh = object as Mesh;
    if (!mesh.isMesh) return;
    if (options.include && !options.include((mesh.material as Material).name)) return;
    const geometry = bakeGeometry(mesh, new Matrix4().multiplyMatrices(rootInverse, mesh.matrixWorld));
    const material = (mesh.material as MeshStandardMaterial).clone();
    options.tweak?.(material);
    let depth: MeshDepthMaterial | undefined;
    if (options.wind) {
      const leaves = !/bark|trunk|branch|wood/i.test(material.name);
      addWind(material, options.wind, leaves, options.understorey);
      if (options.castShadow) {
        depth = new MeshDepthMaterial({ depthPacking: RGBADepthPacking, map: material.map,
          alphaMap: material.alphaMap, alphaTest: material.alphaTest, side: material.side });
        addWind(depth, options.wind, leaves, options.understorey);
      }
    }
    for (const cell of chunks) {
      const instanced = new InstancedMesh(geometry, material, cell.length);
      cell.forEach((p, i) => {
        quaternion.setFromAxisAngle(up, p.rotation);
        position.set(p.x, p.y, p.z);
        scale.setScalar(p.scale);
        instanced.setMatrixAt(i, matrix.compose(position, quaternion, scale));
        if (options.tint) instanced.setColorAt(i, instanceTint(p, options.tint, color));
      });
      instanced.castShadow = options.castShadow ?? false;
      if (depth) instanced.customDepthMaterial = depth;
      instanced.receiveShadow = options.receiveShadow ?? true;
      instanced.computeBoundingSphere();
      group.add(instanced);
    }
  });
  return group;
}
