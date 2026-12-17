import { BufferGeometry, CatmullRomCurve3, Color, Float32BufferAttribute, MeshStandardMaterial, SphereGeometry, Vector3 } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/** Cross sections from the rounded caudal fin to the tip of the narrow jaws. */
const profile = [
  [-0.6, 0.001, 0.002], [-0.58, 0.004, 0.072], [-0.55, 0.005, 0.087],
  [-0.46, 0.012, 0.035], [-0.42, 0.024, 0.032], [-0.32, 0.041, 0.052],
  [-0.15, 0.065, 0.079], [0.04, 0.074, 0.087], [0.18, 0.071, 0.078],
  [0.22, 0.065, 0.067], [0.29, 0.049, 0.049], [0.35, 0.029, 0.026],
  [0.56, 0.017, 0.014], [0.59, 0.019, 0.016], [0.6, 0.001, 0.001],
];

export function garGeometry(detailMesh: boolean) {
  const body = new BufferGeometry();
  const positions: number[] = [], colors: number[] = [], indices: number[] = [];
  const belly = new Color('#cebb85'), back = new Color('#535634');
  const sides = detailMesh ? 40 : 20;
  const sections = new CatmullRomCurve3(profile.map(([z, width, height]) => new Vector3(z, width, height)));
  sections.getPoints(detailMesh ? 84 : 42).forEach(({ x: z, y: width, z: height }, row) => {
    for (let i = 0; i < sides; i++) {
      const angle = i * Math.PI * 2 / sides;
      const y = Math.sin(angle);
      positions.push(width * Math.cos(angle), height * y + Math.max(z, 0) * 0.045, z);
      const tint = belly.clone().lerp(back, Math.min(1, 0.75 + y * 0.65));
      if (z < -0.45) tint.set('#987343');
      if (z > 0.32 && i % (sides / 2) === 0) tint.multiplyScalar(0.12);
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
    const part = new SphereGeometry(1, detailMesh ? 16 : 10, detailMesh ? 10 : 6);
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
    for (const [z, size] of [[0.12, 1], [-0.16, 0.71]]) {
      detail(side * 0.083, -0.027, z, 0.037 * size, 0.005, 0.092 * size, '#947849', -side * 0.62);
      for (let i = -4; i <= 4; i += detailMesh ? 1 : 2) {
        const yaw = 0.62 + i * 0.085;
        detail(side * (0.083 + i * 0.006 * size), -0.022, z + i * 0.004 * size,
          0.0013, 0.0018, (0.085 - i * i * 0.002) * size, '#463d28', -side * yaw);
      }
    }
    detail(side * 0.012, 0.036, 0.574, 0.004, 0.002, 0.006, '#231e17');
    detail(side * 0.044, 0.036, 0.293, 0.012, 0.014, 0.014, '#bd8e3f');
    detail(side * 0.05, 0.04, 0.297, 0.009, 0.009, 0.009, '#12120f');
    detail(side * 0.055, 0.046, 0.301, 0.002, 0.002, 0.002, '#e3e0c7');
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
        float arc = atan(skin.x, skin.y + 0.00001);
        vec2 p = vec2(arc * 0.075, skin.z);
        vec2 tile = vec2(arc * 2.86479 + p.y * 48.0, arc * 2.86479 - p.y * 48.0);
        vec2 cell = fract(tile);
        float edge = min(cell.x, cell.y);
        float scales = smoothstep(0.0, 0.17, edge);
        float spots = sin(p.x * 149.0 + sin(p.y * 71.0)) * cos(p.y * 95.0 + sin(p.x * 80.0));
        float flank = smoothstep(-0.46, -0.33, skin.z) * (1.0 - smoothstep(0.18, 0.25, skin.z));
        float relief = mix(0.0, scales, flank);
        float cheek = smoothstep(0.026, 0.046, abs(skin.x)) * (1.0 - smoothstep(0.035, 0.063, abs(skin.y)));
        float gill = skin.z - 0.19 - 13.0 * skin.y * skin.y;
        float crease = cheek * (1.0 - smoothstep(0.001, 0.007, abs(gill)));
        relief -= crease;
        diffuseColor.rgb *= 1.0 - 0.68 * crease + 0.2 * cheek * smoothstep(0.0, 0.012, gill);
        diffuseColor.rgb *= mix(1.0, 0.57 + 0.55 * scales, flank);
        if (skin.z < 0.2) diffuseColor.rgb *= 1.0 - 0.8 * smoothstep(0.52, 0.81, spots);
        if (skin.z < -0.45) diffuseColor.rgb *= 0.83 + 0.17 * cos(28.0 * atan(skin.y, -skin.z - 0.42));`)
      .replace('#include <normal_fragment_maps>', `
        #include <normal_fragment_maps>
        normal = normalize(normal + 0.26 * vec3(dFdx(relief), dFdy(relief), 0.0));`);
  };
  return { material, beat, amplitude };
}
