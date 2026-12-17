import { BufferGeometry, DoubleSide, Float32BufferAttribute, Mesh, MeshStandardMaterial } from 'three';
import { mulberry32 } from '../world/terrain';

/** A small colony of jointed shoots with whorls of tapering branches. */
export function horsetails() {
  const random = mulberry32(78);
  const vertices: number[] = [];
  const colors: number[] = [];
  const vertex = (x: number, y: number, z: number, light: number) => {
    vertices.push(x, y, z);
    colors.push(0.14 * light, 0.22 * light, 0.045 * light);
  };
  for (let i = 0; i < 10; i++) {
    const x = random() - 0.5, z = random() - 0.5;
    const height = 0.48 + random() * 0.76;
    const lean = 0.12 + random() * 0.24;
    for (let j = 0; j < 4; j++) {
      const y = j * 0.25 * height;
      const cx = x * (1 + y * lean), cz = z * (1 + y * lean);
      const l = 0.36 + j * 0.19;
      for (let k = 0; k < 6; k++) {
        const a = k * Math.PI / 3 + j * 0.8;
        const dx = Math.cos(a), dz = Math.sin(a);
        const length = height * (j === 0 ? 0.1 : 0.21 - j * 0.026);
        vertex(cx - dz * 0.013, y, cz + dx * 0.013, l);
        vertex(cx + dz * 0.013, y, cz - dx * 0.013, l);
        vertex(cx + dx * length, y + height * 0.19, cz + dz * length, l + 0.26);
      }
    }
    for (const side of [-1, 1]) {
      vertex(x - 0.016, 0, z - side * 0.016, 0.28);
      vertex(x + 0.016, 0, z + side * 0.016, 0.28);
      vertex(x * (1 + height * lean), height, z * (1 + height * lean), 1.2);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(vertices, 3));
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  return new Mesh(geometry, new MeshStandardMaterial({ vertexColors: true, side: DoubleSide }));
}
