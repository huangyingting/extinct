import assert from 'node:assert/strict';
import { createServer } from 'vite';

const server = await createServer({ server: { middlewareMode: true, hmr: false }, appType: 'custom' });
try {
  const { Ripples } = await server.ssrLoadModule('/src/world/ripples.ts');
  const { riverX, WATER_LEVEL } = await server.ssrLoadModule('/src/world/terrain.ts');
  const x = riverX(0), still = new Set();
  for (const low of [false, true]) {
    const fixed = new Ripples(low), moving = new Ripples(low);
    const tick = (grid, px, pz, dt) => grid.update(px, pz, WATER_LEVEL, dt, still);
    for (const grid of [fixed, moving]) {
      tick(grid, x, 0, 1 / 30);
      grid.disturb(x, 0, 1.5);
    }
    for (let i = 0; i < 12; i++) {
      tick(fixed, x, 0, 1 / 30);
      tick(moving, x + 0.32, -0.48, 1 / 60);
      tick(moving, x + 0.32, -0.48, 1 / 60);
    }
    const n = fixed.texture.image.width;
    const a = fixed.texture.image.data, b = moving.texture.image.data;
    let propagated = false;
    for (let j = 10; j < n - 10; j++) {
      for (let i = 10; i < n - 10; i++) {
        const k = 4 * (j * n + i) + 2;
        assert.equal(a[k], b[k + 4 * (3 * n - 2)], 'camera motion or frame rate moved a wave');
        if (Math.abs(i - n / 2) > 2 && a[k] !== 128) propagated = true;
      }
    }
    assert(propagated, 'impulse did not travel beyond the source');
    for (let i = 0; i < 180; i++) tick(fixed, x, 0, 1 / 30);
    assert(a.every((value) => value === 128), 'water did not settle');
    tick(fixed, x + 80, 0, 0.1);
    fixed.disturb(x + 80, 0, 1);
    tick(fixed, x + 80, 0, 0.1);
    assert(a.every((value) => value === 128), 'waves propagated on dry land');
    fixed.texture.dispose();
    moving.texture.dispose();
  }
  console.log('ripple check passed');
} finally {
  await server.close();
}
