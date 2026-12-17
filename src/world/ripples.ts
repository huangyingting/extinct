import { DataTexture, LinearFilter, Vector2 } from 'three';
import { terrainHeight } from './terrain';
export interface WakeSource { x: number; z: number; speed: number; radius: number }

// A moving, world-anchored patch. The 30 Hz step keeps c*dt/dx below 1/sqrt(2)
// even at the maximum simulated depth (c = sqrt(g*h)).
const cell = 0.16, step = 1 / 30, depthLimit = 0.85;

export class Ripples {
  readonly origin = new Vector2(1e6, 1e6);
  readonly texture: DataTexture;
  readonly span: number;
  private readonly size: number;
  private readonly pixels: Uint8ClampedArray;
  private readonly height: Float32Array;
  private readonly velocity: Float32Array;
  private readonly bed: Float32Array;
  private elapsed = 0;
  private remaining = 0;

  constructor(low: boolean) {
    const n = this.size = low ? 80 : 144;
    this.span = n * cell;
    this.height = new Float32Array(n * n);
    this.velocity = new Float32Array(n * n);
    this.bed = new Float32Array(n * n);
    this.pixels = new Uint8ClampedArray(n * n * 4).fill(128);
    this.texture = new DataTexture(new Uint8Array(this.pixels.buffer), n, n);
    this.texture.magFilter = this.texture.minFilter = LinearFilter;
    this.texture.needsUpdate = true;
  }

  private move(x: number, z: number) {
    const n = this.size;
    const left = Math.round(x / cell) - n / 2, top = Math.round(z / cell) - n / 2;
    const dx = left - Math.round(this.origin.x / cell), dz = top - Math.round(this.origin.y / cell);
    if (!dx && !dz) return;
    this.origin.set(left * cell, top * cell);
    // Copy overlapping rows in travel order so the wave doesn't follow the camera.
    for (let row = 0; row < n; row++) {
      const j = dz < 0 ? n - 1 - row : row;
      const start = j * n;
      const overlap = j + dz >= 0 && j + dz < n && Math.abs(dx) < n;
      const a = overlap ? Math.max(0, -dx) : n, b = overlap ? Math.min(n, n - dx) : n;
      if (overlap) {
        const from = (j + dz) * n + dx + a;
        for (const field of [this.height, this.velocity, this.bed]) field.copyWithin(start + a, from, from + b - a);
      }
      for (let i = 0; i < n; i++) {
        if (i >= a && i < b) continue;
        this.height[start + i] = this.velocity[start + i] = 0;
        this.bed[start + i] = terrainHeight((left + i) * cell, (top + j) * cell);
      }
    }
  }

  disturb(x: number, z: number, strength: number) {
    const i = Math.round((x - this.origin.x) / cell), j = Math.round((z - this.origin.y) / cell);
    const n = this.size;
    if (i < 2 || j < 2 || i >= n - 2 || j >= n - 2) return;
    this.remaining = 5;
    // Displace water outwards rather than adding water at each impact.
    const k = i + n * j;
    this.velocity[k] -= strength;
    this.velocity[k - 1] += strength / 4;
    this.velocity[k + 1] += strength / 4;
    this.velocity[k - n] += strength / 4;
    this.velocity[k + n] += strength / 4;
  }

  update(x: number, z: number, level: number, dt: number, sources: ReadonlySet<WakeSource>) {
    this.elapsed += Math.min(dt, 0.1);
    if (this.elapsed < step) return;
    this.move(x, z);
    const { size: n, height: h, velocity: v, pixels } = this;
    while (this.elapsed >= step) {
      this.elapsed -= step;
      for (const wake of sources) {
        if (wake.speed > 0.01) this.disturb(wake.x, wake.z, Math.min(wake.speed, 2) * Math.min(1, wake.radius) * 0.32);
      }
      if (this.remaining <= 0) { this.elapsed %= step; return; }
      this.remaining -= step;
      if (this.remaining <= 0) {
        h.fill(0);
        v.fill(0);
        pixels.fill(128);
        this.texture.needsUpdate = true;
        return;
      }
      for (let j = 1; j < n - 1; j++) {
        for (let i = 1; i < n - 1; i++) {
          const k = j * n + i;
          const depth = Math.min(depthLimit, level - this.bed[k]);
          if (depth <= 0) { v[k] = 0; continue; }
          const laplace = h[k + 1] + h[k - 1] + h[k + n] + h[k - n] - 4 * h[k];
          v[k] = (v[k] + 9.81 * depth * step / (cell * cell) * laplace) * 0.965;
        }
      }
      for (let k = 0; k < n * n; k++) {
        const i = k % n, j = Math.floor(k / n);
        const edge = Math.min(i, j, n - 1 - i, n - 1 - j);
        const fade = level <= this.bed[k] ? 0 : Math.min(1, edge / 6);
        h[k] = (h[k] + step * v[k]) * fade;
        v[k] *= fade;
      }
    }
    for (let k = n + 1; k < n * (n - 1) - 1; k++) {
      pixels[4 * k] = 128 + (h[k + 1] - h[k - 1]) * 256 / cell;
      pixels[4 * k + 1] = 128 + (h[k + n] - h[k - n]) * 256 / cell;
      pixels[4 * k + 2] = 128 + h[k] * 1024;
    }
    this.texture.needsUpdate = true;
  }
}
