import { BufferGeometry, Color, Float32BufferAttribute, MeshStandardMaterial, SphereGeometry } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/** Cross sections from the rounded caudal fin to the tip of the narrow jaws. */
const profile = [
  [-0.6, 0.001, 0.002], [-0.58, 0.004, 0.072], [-0.55, 0.005, 0.087],
  [-0.46, 0.012, 0.035], [-0.42, 0.024, 0.032], [-0.32, 0.041, 0.052],
  [-0.15, 0.065, 0.079], [0.04, 0.074, 0.087], [0.18, 0.071, 0.078],
  [0.22, 0.065, 0.067], [0.29, 0.049, 0.049], [0.35, 0.029, 0.026],
  [0.56, 0.017, 0.014], [0.59, 0.019, 0.016], [0.6, 0.001, 0.001],
];

export function garGeometry() {
  const body = new BufferGeometry();
  const positions: number[] = [], colors: number[] = [], indices: number[] = [];
  const belly = new Color('#cebb85'), back = new Color('#535634');
  const sides = 32;
  profile.forEach(([z, width, height], row) => {
    for (let i = 0; i < sides; i++) {
      const angle = i * Math.PI * 2 / sides;
      const y = Math.sin(angle);
      positions.push(width * Math.cos(angle), height * y + Math.max(z, 0) * 0.045, z);
      const tint = belly.clone().lerp(back, Math.min(1, 0.75 + y * 0.65));
      if (z < -0.45) tint.set('#987343');
      if (z > 0.32 && i % 16 === 0) tint.multiplyScalar(0.12);
      colors.push(tint.r, tint.g, tint.b);
      if (!row) continue;
      const a = row * sides + i, b = row * sides + (i + 1) % sides;
      indices.push(a - sides, b - sides, a, a, b - sides, b);
    }
  });
  body.setAttribute('position', new Float32BufferAttribute(positions, 3));
  body.setAttribute('color', new Float32BufferAttribute(colors, 3));
  body.setIndex(indices);
  body.computeVertexNormals();
  const parts = [body];
  function detail(x: number, y: number, z: number, w: number, h: number, l: number, tint: string, yaw = 0, pitch = 0) {
    const part = new SphereGeometry(1, 16, 10);
    part.deleteAttribute('uv');
    part.scale(w, h, l).rotateY(yaw).rotateX(pitch).translate(x, y, z);
    const color = new Color(tint);
    const rgb = new Float32Array(part.attributes.position.count * 3);
    for (let i = 0; i < rgb.length; i += 3) color.toArray(rgb, i);
    part.setAttribute('color', new Float32BufferAttribute(rgb, 3));
    parts.push(part);
  }
  for (const side of [-1, 1]) {
    detail(0, side * 0.06, -0.32, 0.006, 0.031, 0.092, '#896737', 0, side * 0.54);
    detail(side * 0.083, -0.018, 0.11, 0.034, 0.005, 0.092, '#8b6c43', -side * 0.62);
    detail(side * 0.044, 0.036, 0.293, 0.012, 0.014, 0.014, '#bd8e3f');
    detail(side * 0.05, 0.04, 0.297, 0.009, 0.009, 0.009, '#12120f');
  }
  return mergeGeometries(parts);
}

export function garSkin() {
  const beat = { value: 0 }, amplitude = { value: 0 };
  const material = new MeshStandardMaterial({ vertexColors: true, roughness: 0.32 });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { beat, amplitude });
    shader.vertexShader = `uniform float beat, amplitude; varying vec3 skin;\n${shader.vertexShader}`
      .replace('#include <begin_vertex>', `
        #include <begin_vertex>
        skin = position;
        float tail = max(0.0, 0.25 - position.z);
        transformed.x += amplitude * tail * tail * sin(beat - 7.0 * tail);`);
    shader.fragmentShader = `varying vec3 skin;\n${shader.fragmentShader}`
      .replace('#include <color_fragment>', `
        #include <color_fragment>
        vec2 p = vec2(skin.x + skin.y * 0.7, skin.z);
        float spots = sin(p.x * 146.0 + sin(p.y * 71.0)) * cos(p.y * 101.0 + sin(p.x * 80.0));
        float scales = abs(sin(p.x * 196.0 + p.y * 145.0) * sin(p.x * 196.0 - p.y * 145.0));
        if (skin.z < 0.25) diffuseColor.rgb *= (0.76 + scales * 0.54) * (1.0 - 0.82 * smoothstep(0.58, 0.85, spots));`);
  };
  return { material, beat, amplitude };
}
