import { DataTexture, LinearFilter, LinearMipmapLinearFilter, RedFormat, RepeatWrapping, type MeshStandardMaterial } from 'three';
import type { FocusId } from '../data/fauna';
import { mulberry32 } from '../world/terrain';

let relief: DataTexture | undefined;

/** Shared periodic height field. The gap between the two closest seeds forms the crease. */
function skinRelief() {
  if (relief) return relief;
  const n = 22, size = 512;
  const random = mulberry32(631);
  const seeds = Array.from({ length: n * n }, () => ({
    x: 0.14 + random() * 0.72, y: 0.14 + random() * 0.72, height: 140 + random() * 100,
  }));
  const pixels = new Uint8Array(size * size);
  for (let i = 0; i < pixels.length; i++) {
    const u = (i % size) * n / size, v = Math.floor(i / size) * n / size;
    let first = Infinity, second = Infinity, height = 0;
    for (let y = Math.floor(v) - 1; y <= Math.floor(v) + 1; y++) {
      for (let x = Math.floor(u) - 1; x <= Math.floor(u) + 1; x++) {
        const seed = seeds[((y + n) % n) * n + (x + n) % n];
        const d = (x + seed.x - u) ** 2 + (y + seed.y - v) ** 2;
        if (d < first) {
          second = first;
          first = d;
          height = seed.height;
        } else second = Math.min(second, d);
      }
    }
    pixels[i] = height * (1 - Math.exp(-10 * (second - first))) * (1 - 0.32 * first) + random() * 13;
  }
  relief = new DataTexture(pixels, size, size, RedFormat);
  relief.wrapS = relief.wrapT = RepeatWrapping;
  relief.generateMipmaps = true;
  relief.minFilter = LinearMipmapLinearFilter;
  relief.magFilter = LinearFilter;
  relief.needsUpdate = true;
  return relief;
}

/** UV-bound relief follows the skin through deformation. Keep the sculpted normals underneath. */
export function dressSkin(material: MeshStandardMaterial, species: FocusId, leader: boolean) {
  const flyer = species === 'azhdarchid';
  const land = species === 'triceratops' || species === 'trex';
  if (material.map) material.map.anisotropy = 4;
  if (material.name === 'Material_4' || material.name === 'material') {
    material.roughness = 0.21;
    return;
  }
  if (!material.map || material.name === 'teeth1' || material.transparent) {
    material.roughness = 0.48;
    return;
  }
  material.roughnessMap = material.metalnessMap = null;
  material.roughness = flyer ? 0.86 : land ? 0.71 : 0.43;
  if (species === 'triceratops') material.color.multiplyScalar(1.42);
  // The Triceratops atlas packs both eyes into the same island as each other.
  if (species === 'triceratops') {
    material.defines = { ...material.defines, TRIKE_ATLAS: 1 };
  }
  if (!leader) {
    if (species === 'triceratops') material.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', eyeFragment);
    };
    return;
  }
  const repeats = species === 'triceratops' ? 12 : species === 'trex' ? 19 : flyer ? 28 :
    species === 'mosasaur' && material.name === 'body' ? 21 : 8;
  material.bumpMap = skinRelief();
  material.bumpScale = flyer ? 0.12 : species === 'triceratops' ? 0.48 : 0.3;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.tileCount = { value: repeats };
    shader.fragmentShader = `uniform float tileCount;\n${shader.fragmentShader}`
      .replace('#include <color_fragment>', `
        ${eyeFragment}
        vec2 st = vBumpMapUv * tileCount;
        float large = texture2D(bumpMap, st * 0.19).r;
        float scale = texture2D(bumpMap, st).r;
        float pores = texture2D(bumpMap, st * 3.7).r;
        float relief = 0.69 * scale + 0.19 * pores + 0.12 * large;
        diffuseColor.rgb *= 1.0 + (relief - 0.54) * 0.68 + (large - 0.54) * 0.19;
        float value = dot(diffuseColor.rgb, vec3(0.27, 0.62, 0.11));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(value), 0.19);
        #ifdef TRIKE_ATLAS
          diffuseColor.rgb = mix(diffuseColor.rgb, eyeColor, eyeMask);
          relief = mix(relief, 0.54, eyeMask);
        #endif`)
      .replace('#include <roughnessmap_fragment>', `
        #include <roughnessmap_fragment>
        roughnessFactor = clamp(roughnessFactor + 0.24 * (0.5 - relief), 0.24, 0.95);
        #ifdef TRIKE_ATLAS
          roughnessFactor = mix(roughnessFactor, 0.19, eyeMask);
        #endif`)
      .replace('#include <normal_fragment_maps>', `
        #ifdef USE_NORMALMAP
          #include <normal_fragment_maps>
        #endif
        normal = perturbNormalArb(-vViewPosition, normal, bumpScale * vec2(dFdx(relief), dFdy(relief)), faceDirection);`);
  };
}

const eyeFragment = `
  #include <color_fragment>
  #ifdef TRIKE_ATLAS
    float radius = distance(vMapUv, vec2(0.922, 0.205));
    float eyeMask = 1.0 - smoothstep(0.068, 0.073, radius);
    vec3 eyeColor = vec3(0.014, 0.009, 0.005) + vec3(0.48, 0.24, 0.065) *
      diffuseColor.b * smoothstep(0.011, 0.014, radius);
    diffuseColor.rgb = mix(diffuseColor.rgb, eyeColor, eyeMask);
  #endif`;
