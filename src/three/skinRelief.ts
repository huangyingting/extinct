import { DataTexture, LinearFilter, LinearMipmapLinearFilter, RedFormat, RepeatWrapping } from 'three';
import { mulberry32 } from '../world/terrain';

let relief: DataTexture | undefined;

/** Shared periodic height field. The gap between the two closest seeds forms the crease. */
export function skinRelief() {
  if (relief) return relief;
  const n = 24, size = 256;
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
    pixels[i] = height * (1 - Math.exp(-7 * (second - first))) + random() * 12;
  }
  relief = new DataTexture(pixels, size, size, RedFormat);
  relief.wrapS = relief.wrapT = RepeatWrapping;
  relief.repeat.setScalar(32);
  relief.generateMipmaps = true;
  relief.minFilter = LinearMipmapLinearFilter;
  relief.magFilter = LinearFilter;
  relief.needsUpdate = true;
  return relief;
}
