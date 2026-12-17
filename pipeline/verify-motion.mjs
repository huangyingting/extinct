// Motion regression check: serves dist/ with `vite preview`, loads the walking scenes and fails if
//  - a planted foot slides (stance-foot speed over the ground: median > 0.05 m/s or p90 > 0.2 m/s),
//  - planted toes rotate, wet steps produce no splash or dry steps leave no tracks,
//  - the Triceratops tail tip drops below 0.3 m (the source walk drags it on the ground),
//  - any scene-graph transform becomes NaN, or the page throws.
// Usage: npm run build && npm run verify:motion   (ANGLE=gl-egl CHROME_CHANNEL= for a headless GPU)
import { spawn } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const port = 4183;
const server = spawn(join(root, 'node_modules', '.bin', 'vite'), ['preview', '--port', String(port), '--strictPort'], { cwd: root, stdio: 'ignore' });
await new Promise((resolve) => setTimeout(resolve, 2500));

const angle = process.env.ANGLE ?? 'swiftshader';
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH,
  channel: process.env.CHROME_PATH ? undefined : (process.env.CHROME_CHANNEL ?? 'chrome') || undefined,
  args: [`--use-angle=${angle}`, '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
const seconds = Number(process.env.SECONDS ?? 12);
const quality = process.env.QUALITY === 'high' ? 'high' : 'low';
const MAX_SLIP = 0.05;
const MAX_SLIP_P90 = 0.2;
const MIN_TAIL = 0.3;
const failures = [];

try {
  for (const scene of ['morning', 'forest', 'marsh', 'dusk']) {
    const page = await browser.newPage({ viewport: { width: 480, height: 300 } });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (message) => {
      if (message.type() === 'error' && /shader|webgl/i.test(message.text())) errors.push(message.text());
    });
    await page.goto(`http://localhost:${port}/?scene=${scene}&debug&quality=${quality}`);
    await page.waitForFunction(() => !document.querySelector('.loader') && window.__dinos?.length, null, { timeout: 300000 });
    const detail = await page.evaluate(() => performance.getEntriesByType('resource')
      .some(({ name }) => name.endsWith('-detail.glb')));
    if (detail !== (quality === 'high')) failures.push(`${scene}: unexpected model tier for ${quality}`);
    // Run the real frame callbacks at a fixed rate without submitting GPU work.
    // Otherwise software WebGL can produce zero eligible stance samples and falsely pass.
    const result = await page.evaluate((duration) => {
      window.__three.setFrameloop('never');
      window.__three.gl.render = () => {};
      // Planted-foot slip read from the gait system itself: how fast each foot moves over the
      // ground while its leg is in stance (not swinging).
      const dinos = window.__dinos.filter((d) => d.bones.gait);
      const V = dinos[0].mixer._root.position.constructor;
      const { scene } = window.__three;
      const trike = dinos.find((d) => d.id === 'morning-trike-a');
      trike?.mixer._root.traverse((mesh) => {
        if (!mesh.isSkinnedMesh) return;
        const { position, skinIndex, skinWeight } = mesh.geometry.attributes;
        const jaw = mesh.skeleton.bones.findIndex((b) => b.name === 'Bone003_Armature');
        if (jaw < 0) throw Error('Missing Triceratops jaw bone');
        // Embedded guides in the original mesh protruded when the head moved.
        for (let i = 0; i < position.count; i++) {
          if (position.getZ(i) > -0.28) continue;
          for (let k = 0; k < 4; k++) {
            if (skinIndex.getComponent(i, k) === jaw && skinWeight.getComponent(i, k) > 0.001) {
              throw Error('Triceratops tail vertex driven by the head');
            }
          }
        }
      });
      const anzu = scene.getObjectByName('marsh-anzu');
      const toes = anzu?.children.filter((part) => part.name === 'anzu-foot') ?? [];
      const initial = anzu?.position.clone();
      const steps = toes.map(() => 0);
      const flyer = scene.getObjectByName('morning-azhdarchid');
      const tips = flyer ? ['Bone001_L005_end_034', 'Bone001_R005_end_032'].map((name) => ({
        bone: flyer.getObjectByName(name), last: null, low: Infinity, high: -Infinity,
      })) : [];
      let tipJump = 0, asymmetry = 0;
      const tails = [];
      scene.traverse((o) => {
        if (o.name !== 'Bone011_Armature') return;
        let r = o;
        while (r.parent && r.parent.type !== 'Scene') r = r.parent;
        tails.push({ o, r });
      });
      const slip = new Map();
      const prev = new Map();
      let tailMin = Infinity;
      let nan = 0;
      let spray = 0, ripples = 0, sink = 0, tracks = 0, toeDrift = 0;
      const water = scene.getObjectByName('foot-ripples');
      const drops = scene.getObjectByName('foot-spray');
      const footprints = scene.getObjectByName('tracks');
      const dt = 1 / 60;
      const starts = dinos.map((d) => d.state.position.clone());
      let trunkRise = 0;
      const trunk = new Map();
      for (let frame = 1; frame <= duration / dt; frame++) {
        window.__three.advance(window.__three.clock.elapsedTime + dt);
        spray = Math.max(spray, drops?.count ?? 0);
        ripples = Math.max(ripples, water?.count ?? 0);
        tracks = Math.max(tracks, footprints?.count ?? 0);
        scene.updateMatrixWorld();
        for (const [i, foot] of toes.entries()) {
          const p = foot.getWorldPosition(new V());
          const rotation = foot.getWorldQuaternion(foot.quaternion.clone()).normalize();
          const q = prev.get(foot);
          if (q && foot.userData.planted) {
            if (q.planted) {
              toeDrift = Math.max(toeDrift, rotation.angleTo(q.rotation));
              if (!slip.has(anzu.name)) slip.set(anzu.name, []);
              slip.get(anzu.name).push(p.distanceTo(q.p) / dt);
            } else steps[i]++;
          }
          prev.set(foot, { p, rotation, planted: foot.userData.planted });
        }
        // Remove travel and banking so a turn cannot pass for a wingbeat.
        for (const tip of tips) {
          const p = flyer.worldToLocal(tip.bone.getWorldPosition(new V()));
          if (tip.last) tipJump = Math.max(tipJump, p.distanceTo(tip.last));
          tip.last = p;
          tip.low = Math.min(tip.low, p.y);
          tip.high = Math.max(tip.high, p.y);
        }
        if (flyer) asymmetry = Math.max(asymmetry, Math.abs(tips[0].last.y - tips[1].last.y));
        scene.traverse((o) => { if (o.matrixWorld.elements.some((v) => !Number.isFinite(v))) nan++; });
        for (const t of tails) tailMin = Math.min(tailMin, t.o.getWorldPosition(new V()).y - t.r.position.y);
        for (const d of dinos) {
          if (d.bones.gait.legs.length === 4) {
            const y = d.mixer._root.position.y - d.state.y;
            const history = trunk.get(d) ?? [];
            if (d.state.speed < 0.3 || frame < 40) history.length = 0;
            else {
              history.push(y);
              if (history.length > 25) history.shift();
              trunkRise = Math.max(trunkRise, y - Math.min(...history));
            }
            trunk.set(d, history);
          }
          for (const leg of d.bones.gait.legs) {
            if (!leg.swinging) sink = Math.max(sink, leg.planted.y - leg.foot.y);
            const key = `${d.id}:${leg.spec.contact}`;
            const p = leg.contact.getWorldPosition(new V());
            const toes = leg.contact.getWorldQuaternion(leg.contact.quaternion.clone()).normalize();
            const q = prev.get(key);
            if (q && q.planted && !leg.swinging) {
              toeDrift = Math.max(toeDrift, q.toes.angleTo(toes));
              if (!slip.has(d.id)) slip.set(d.id, []);
              slip.get(d.id).push(Math.hypot(p.x - q.p.x, p.z - q.p.z) / dt);
            }
            prev.set(key, { p, toes, planted: !leg.swinging });
          }
        }
      }
      return {
        nan,
        trunkRise: +trunkRise.toFixed(3),
        flight: flyer && { stroke: tips.map((t) => t.high - t.low), tipJump, asymmetry },
        spray, ripples, tracks, sink: +sink.toFixed(3), toeDrift: +toeDrift.toFixed(5),
        count: dinos.length + (anzu ? 1 : 0),
        steps,
        moved: anzu ? anzu.position.distanceTo(initial) > 0.1 : dinos.some((d, i) => d.state.position.distanceTo(starts[i]) > 0.1),
        tailMin: tails.length ? +tailMin.toFixed(2) : null,
        animals: [...slip].map(([name, values]) => {
          const sorted = values.sort((x, y) => x - y);
          return { name, samples: sorted.length, slipMedian: +sorted[sorted.length >> 1].toFixed(3), slipP90: +sorted[Math.floor(sorted.length * 0.9)].toFixed(3) };
        }),
      };
    }, seconds);
    console.log(scene, JSON.stringify(result));
    if (errors.length) failures.push(`${scene}: page errors: ${errors.join(' | ')}`);
    if (result.nan) failures.push(`${scene}: ${result.nan} NaN transforms`);
    if (result.trunkRise > 0.065) failures.push(`${scene}: Triceratops rose ${result.trunkRise} m above terrain in 0.4 s`);
    if (!result.moved) failures.push(`${scene}: no animal moved`);
    if (scene === 'marsh' && (result.steps.length !== 2 || (seconds >= 5 && result.steps.some((n) => n < 2)))) {
      failures.push('marsh: Anzu did not take alternating steps');
    }
    if (scene === 'morning' && (!result.flight || result.flight.tipJump > 0.25 || result.flight.asymmetry > 0.5 ||
      (seconds >= 8 && result.flight.stroke.some((height) => height < 1)))) {
      failures.push('morning: missing, discontinuous or asymmetric wingbeat');
    }
    if (result.toeDrift > 0.001) failures.push(`${scene}: planted toes rotated ${result.toeDrift} radians`);
    if (scene === 'morning' && (!result.spray || !result.ripples || result.sink < 0.03)) failures.push('morning: missing shallow-water or mud response');
    if (scene === 'forest' && (result.spray || result.ripples || result.sink || !result.tracks)) failures.push('forest: incorrect dry-ground response');
    if (result.animals.length !== result.count || result.animals.some((a) => a.samples < 30)) failures.push(`${scene}: insufficient foot samples`);
    if (result.tailMin !== null && result.tailMin < MIN_TAIL) failures.push(`${scene}: Triceratops tail tip down to ${result.tailMin} m`);
    for (const a of result.animals) {
      if (a.samples >= 30 && (a.slipMedian > MAX_SLIP || a.slipP90 > MAX_SLIP_P90)) failures.push(`${scene}: ${a.name} planted-foot slip median ${a.slipMedian}, p90 ${a.slipP90} m/s`);
    }
    await page.close();
  }
} finally {
  await browser.close();
  server.kill();
}

if (failures.length) {
  console.error(`motion check failed:\n${failures.join('\n')}`);
  process.exit(1);
}
console.log('motion check passed');
