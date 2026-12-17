import { BufferGeometry, Color, Float32BufferAttribute, Group, Mesh, MeshStandardMaterial, Vector3 } from 'three';

/** Centre, half width and half depth of a cross section, in metres. */
type Ring = [number, number, number, number, number];

/** Batch each independently moving part into one mesh, including its plumage. */
export function anzuRig() {
  const root = new Group();
  const material = new MeshStandardMaterial({ vertexColors: true, roughness: 0.85 });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = `varying vec3 plumage;\n${shader.vertexShader}`.replace('#include <begin_vertex>', `
      #include <begin_vertex>
      plumage = position;`);
    shader.fragmentShader = `varying vec3 plumage;
      float vane(vec2 p) {
        vec3 a = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
        a += dot(a, a.yzx + 33.33);
        return fract((a.x + a.y) * a.z);
      }
      ${shader.fragmentShader}`.replace('#include <color_fragment>', `
        #include <color_fragment>
        vec2 p = vec2(plumage.z - 0.38 * plumage.y, plumage.y + abs(plumage.x) * 0.68);
        p.y += 0.009 * sin(44.0 * p.x + 14.0 * p.y);
        vec2 tuft = p * vec2(14.0, 34.0);
        tuft.x += floor(tuft.y) * 0.5;
        float shaft = fract(tuft.y) - 0.5;
        tuft.x += shaft * shaft * 1.7;
        float fringe = smoothstep(0.7, 1.0, fract(tuft.x));
        float grain = vane(floor(vec2(tuft.x * 7.0, p.y * 540.0)));
        float detail = 1.0 - smoothstep(0.002, 0.012, fwidth(p.y));
        diffuseColor.rgb *= 0.75 + detail * (0.42 * (vane(floor(tuft)) - 0.5) + 0.31 * fringe + 0.54 * (grain - 0.5));`);
  };
  const positions: number[] = [], colors: number[] = [], indices: number[] = [];
  function sweep(back: string, belly: string, rings: Ring[], sides = 16) {
    const upper = new Color(back), lower = new Color(belly), tint = new Color();
    if (sides >= 24) {
      const smooth: Ring[] = [];
      for (let i = 0; i < rings.length - 1; i++) {
        const a = rings[Math.max(0, i - 1)], b = rings[i], c = rings[i + 1], d = rings[Math.min(i + 2, rings.length - 1)];
        smooth.push(b, b.map((v, j) => (9 * (v + c[j]) - a[j] - d[j]) / 16) as Ring);
      }
      rings = [...smooth, rings[rings.length - 1]];
    }
    const centre = (i: number) => new Vector3().fromArray(rings[i]);
    rings.forEach(([x, y, z, width, depth], row) => {
      const tangent = centre(Math.min(row + 1, rings.length - 1)).sub(centre(Math.max(0, row - 1))).normalize();
      const up = tangent.clone().cross(new Vector3(1, 0, 0)).normalize();
      const right = up.clone().cross(tangent);
      const start = positions.length / 3;
      for (let i = 0; i < sides; i++) {
        const angle = i * Math.PI * 2 / sides;
        const h = Math.sin(angle);
        const p = new Vector3(x, y, z).addScaledVector(right, width * Math.cos(angle)).addScaledVector(up, depth * h);
        positions.push(p.x, p.y, p.z);
        tint.copy(lower).lerp(upper, Math.min(1, Math.max(0, 0.76 + h * 0.82)));
        colors.push(tint.r, tint.g, tint.b);
        if (!row) continue;
        const a = start + i, b = start + (i + 1) % sides;
        indices.push(a - sides, b - sides, a, a, b - sides, b);
      }
    });
  }
  function part(parent: Group | Mesh, name: string, x = 0, y = 0, z = 0) {
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
    geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
    geometry.setIndex(indices.slice());
    geometry.computeVertexNormals();
    positions.length = colors.length = indices.length = 0;
    const mesh = new Mesh(geometry, material);
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.name = name;
    mesh.position.set(x, y, z);
    parent.add(mesh);
    return mesh;
  }
  const umber = '#47332b', buff = '#bca482', dark = '#232322', slate = '#343d40';
  sweep(umber, buff, [
    [0, 0.06, -0.83, 0, 0], [0, 0.07, -0.56, 0.14, 0.14], [0, 0.05, -0.31, 0.24, 0.24],
    [0, 0, 0, 0.31, 0.34], [0, -0.04, 0.3, 0.31, 0.38], [0, -0.04, 0.51, 0.26, 0.34],
    [0, 0.03, 0.69, 0.19, 0.24], [0, 0.1, 0.75, 0, 0],
  ], 32);
  const body = part(root, 'anzu-body');
  sweep(umber, buff, [
    [0, -0.12, -0.13, 0, 0], [0, 0, 0, 0.22, 0.23], [0, 0.17, 0.15, 0.16, 0.18],
    [0, 0.36, 0.18, 0.12, 0.14], [0, 0.54, 0.17, 0.095, 0.105], [0, 0.69, 0.22, 0.09, 0.095],
    [0, 0.76, 0.32, 0.09, 0.085], [0, 0.76, 0.41, 0, 0],
  ], 24);
  const neck = part(body, 'anzu-neck', 0, 0.03, 0.52);
  sweep('#563326', '#dab681', [
    [0, 0, -0.16, 0, 0], [0, 0, -0.09, 0.094, 0.11], [0, 0, 0.02, 0.114, 0.129],
    [0, -0.014, 0.13, 0.092, 0.108], [0, -0.035, 0.19, 0.067, 0.078], [0, -0.05, 0.24, 0, 0],
  ], 24);
  sweep('#68241c', '#b65b31', [
    [0, 0.065, -0.09, 0, 0], [0, 0.14, -0.03, 0.017, 0.088], [0, 0.16, 0.04, 0.027, 0.125],
    [0, 0.125, 0.12, 0.032, 0.128], [0, 0.075, 0.18, 0.03, 0.09], [0, 0.03, 0.235, 0, 0],
  ], 24);
  sweep('#c7a36f', '#523624', [
    [0, -0.032, 0.11, 0.085, 0.064], [0, -0.025, 0.19, 0.08, 0.087],
    [0, -0.026, 0.264, 0.06, 0.053], [0, -0.059, 0.315, 0.025, 0.024], [0, -0.104, 0.32, 0, 0],
  ], 24);
  for (const side of [-1, 1]) {
    sweep(dark, dark, [[0.069 * side, -0.06, 0.15, 0, 0], [0.075 * side, -0.065, 0.191, 0.005, 0.004],
      [0.049 * side, -0.054, 0.27, 0.005, 0.004], [0.012 * side, -0.072, 0.309, 0, 0]], 8);
    sweep('#d5ad71', '#ac8150', [[0.064 * side, 0.048, -0.12, 0, 0], [0.101 * side, 0.06, -0.025, 0.013, 0.012],
      [0.1 * side, 0.06, 0.046, 0.015, 0.014], [0.083 * side, 0.03, 0.128, 0, 0]], 10);
    for (const [x, y, z, r, color] of [
      [0.103, 0.024, 0.035, 0.035, dark], [0.115, 0.024, 0.04, 0.02, '#d09032'],
      [0.12, 0.024, 0.042, 0.014, '#100e0b'], [0.128, 0.03, 0.047, 0.004, '#fff4d0'],
      [0.068, 0.002, 0.218, 0.009, dark],
    ] as const) {
      sweep(color, color, Array.from({ length: 9 }, (_, i): Ring => {
        const a = i * Math.PI / 8;
        return [side * x, y, z - r * Math.cos(a), r * 0.55 * Math.sin(a), r * Math.sin(a)];
      }));
    }
  }
  const head = part(neck, 'anzu-head', 0, 0.77, 0.36);
  sweep(umber, buff, [
    [0, 0.07, -1.45, 0, 0], [0, 0.09, -1.03, 0.057, 0.05], [0, 0.08, -0.66, 0.096, 0.086],
    [0, 0.04, -0.32, 0.14, 0.13], [0, 0, 0, 0.195, 0.19], [0, 0, 0.2, 0, 0],
  ]);
  for (let i = -7; i <= 7; i++) {
    const length = 1.75 - i * i * 0.005;
    sweep(i % 2 ? slate : dark, '#655849', [
      [i * 0.04, 0.155, -length, 0, 0], [i * 0.035, 0.143, -length + 0.11, 0.032, 0.008],
      [i * 0.018, 0.11, -1.02, 0.038, 0.012], [0, 0.05, -0.53, 0, 0],
    ], 8);
  }
  const tail = part(body, 'anzu-tail', 0, 0.065, -0.47);
  const legs = [-1, 1].map((side) => {
    for (let i = 0; i < 19; i++) {
      const z = -0.94 + i * 0.045, y = -0.17 - 0.13 * Math.sin(i * 0.16);
      const x = side * (0.046 + 0.055 * Math.sin(i * 0.16));
      sweep(i % 3 ? slate : '#675a47', dark, [
        [x, y, z, 0, 0], [x, y + 0.018, z + 0.09, 0.015, 0.041],
        [x * 0.86, -0.08, z * 0.46, 0.021, 0.061], [0, 0, 0, 0, 0],
      ], 8);
    }
    sweep('#623d29', '#976d43', [
      [0, 0, -0.68, 0, 0], [side * 0.043, -0.04, -0.36, 0.065, 0.11],
      [side * 0.04, 0, -0.12, 0.088, 0.14], [0, 0.03, 0.12, 0, 0],
    ], 24);
    const arm = part(body, 'anzu-arm', side * 0.258, 0.035, 0.43);
    function segment(name: string, radius: number, color: string) {
      sweep(color, color, [[0, 0.09, 0, 0, 0], [0, 0, 0, radius * 0.8, radius],
        [0, -0.33, 0, radius, radius * 1.1], [0, -0.83, 0, radius * 0.64, radius * 0.7],
        [0, -1, 0, radius * 0.56, radius * 0.56], [0, -1.07, 0, 0, 0]]);
      return part(root, name);
    }
    const thigh = segment('anzu-thigh', 0.138, umber);
    const shin = segment('anzu-shin', 0.072, '#69503c');
    const ankle = segment('anzu-ankle', 0.041, '#806443');
    for (const toe of [-1, 0, 1]) {
      const end = toe ? 0.148 : 0.214;
      sweep('#84643e', '#45382d', [[0, 0.028, -0.058, 0, 0], [0, 0.03, 0, 0.034, 0.034],
        [toe * 0.06, 0.021, end * 0.63, 0.022, 0.021], [toe * 0.09, 0.022, end, 0.014, 0.015],
        [toe * 0.107, 0.003, end + 0.034, 0, 0]], 10);
    }
    const foot = part(root, 'anzu-foot');
    return { arm, thigh, shin, ankle, foot, side, planted: new Vector3(), sole: new Vector3(), from: new Vector3(), swinging: false, yaw: 0 };
  });
  return { root, body, neck, head, tail, legs };
}
