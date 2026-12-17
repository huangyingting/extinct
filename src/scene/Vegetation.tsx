import { useEffect, useMemo } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import { Color, DoubleSide, InstancedMesh, type MeshStandardMaterial, type Object3D } from 'three';
import assets from '../data/generated/assets.json';
import type { OutdoorScene } from '../data/scenes';
import { fernClump } from '../three/fernClump';
import { buildImpostors } from '../three/impostor';
import { buildInstances, cullChunks, windUniforms, type InstanceOptions } from '../three/instancing';
import { agents, leaders, useApp } from '../state';
import { distanceToLoop, fbm, FOREST_CENTRE, mulberry32, riverDistance, scatter, terrainHeight, WATER_LEVEL, type Placement } from '../world/terrain';
import { horsetails } from '../three/horsetails';

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const m = assets.models;

const foliage = (material: MeshStandardMaterial) => {
  material.side = DoubleSide;
  material.alphaTest = Math.max(material.alphaTest, 0.45);
  material.transparent = false;
  material.roughness = Math.max(material.roughness, 0.78);
  material.envMapIntensity = 0.75;
};
const bark = (material: MeshStandardMaterial) => {
  material.roughness = Math.max(material.roughness, 0.85);
  material.envMapIntensity = 0.6;
};

/**
 * The bald-cypress source carries Spanish moss (a bromeliad, which evolved long after the
 * Cretaceous), so that mesh is always dropped. `leafless` keeps only the woody parts for the
 * dead trees after the impact.
 */
const cypress = (leafless: boolean) => (name: string) => !/mousse/i.test(name) && (!leafless || /bark/i.test(name));
const broadleaf = (leafless: boolean) => (name: string) => !leafless || !/leaves/i.test(name);

const TREE: InstanceOptions = { castShadow: true, wind: 0.00035, tweak: foliage, tint: 0.14 };
const FAR_TREE: InstanceOptions = { ...TREE, castShadow: false };
const DEAD_TREE: InstanceOptions = { castShadow: true, tweak: bark, tint: 0.1 };
const FERN: InstanceOptions = { castShadow: false, wind: 0.07, tweak: foliage, tint: 0.22, cullDistance: 110, understorey: true };
const BIG_FERN: InstanceOptions = { ...FERN, cullDistance: 55 };
const SHRUB: InstanceOptions = { castShadow: false, wind: 0.05, tweak: foliage, tint: 0.2, cullDistance: 75 };
const SOLID: InstanceOptions = { castShadow: true, tweak: bark, tint: 0.12 };

const CLUMPS = [5, 7, 9].map((fronds, i) => (scene: Object3D) => fernClump(scene, fronds, 3, 11 + i * 17));

interface Layer {
  key: string;
  url: string | null;
  placements: Placement[];
  options: InstanceOptions;
  /** Build the instanced object from the loaded model instead of using it directly. */
  make?: (scene: Object3D) => Object3D;
  /** Draw as camera-facing billboards rendered from the model (distant trees only). */
  impostor?: boolean;
}

/**
 * Hell Creek stand-ins, scattered per habitat. Bald cypress stands in for the taxodiaceous conifers,
 * jacaranda and sapling models for the angiosperm (broadleaf) trees that dominated the fossil leaf
 * flora, ferns and shrubs for the ground layer. There is deliberately no grass, and no boulders:
 * the floodplain was built of river sand and mud.
 */
function layersFor(scene: OutdoorScene, low: boolean): Layer[] {
  const { habitat } = scene;
  const coast = scene.world === 'coast';
  const paths = [...new Set(scene.animals.map((a) => a.path))];
  for (const animal of scene.fauna ?? []) if (animal.fauna === 'anzu') paths.push(animal.path);
  const nearPath = (x: number, z: number, clearance: number) => paths.some((path) => distanceToLoop(path, x, z) < clearance);
  const grove = (x: number, z: number) =>
    clamp01(0.15 + fbm(x / 140 + 4, z / 140 - 2, 3) * 1.8 + (riverDistance(x, z) < 50 ? 0.35 : 0));
  // Broadleaf groves prefer the better-drained ground away from the channel.
  const broadleafGrove = (x: number, z: number) =>
    clamp01(0.1 + fbm(x / 110 - 9, z / 110 + 6, 3) * 2 + (riverDistance(x, z) > 45 ? 0.25 : -0.3));
  const fernPatch = (x: number, z: number) => clamp01(0.46 + fbm(x / 15 - 8, z / 15 + 1, 3) * 2.3);
  const shrubPatch = (x: number, z: number) => clamp01(0.3 + fbm(x / 34 + 3, z / 34 + 9, 3) * 2.2);
  const forest = (x: number, z: number) => {
    const d = Math.hypot(x - FOREST_CENTRE[0], z - FOREST_CENTRE[1]);
    return clamp01(1.25 - d / 150) * clamp01(0.75 + fbm(x / 60, z / 60, 2));
  };
  const centre = habitat === 'forest' ? FOREST_CENTRE : ([0, 0] as [number, number]);
  const dead = habitat === 'aftermath';
  const thin = <T,>(list: T[], keep: number) => (low ? list.filter((_, i) => i % keep === 0) : list);
  const layers: Layer[] = [];
  const add = (key: string, url: string | null, placements: Placement[], options: InstanceOptions, make?: Layer['make'], impostor = false) => {
    if (low && options.cullDistance) options = { ...options, cullDistance: options.cullDistance * 0.65 };
    layers.push({ key, url, placements, options, make, impostor });
  };

  // Trees. Near trees cast shadows; distant ones use a lighter broadleaf model.
  const treeAvoid = (x: number, z: number) => nearPath(x, z, habitat === 'forest' ? 8 : 9);
  if (habitat === 'forest') {
    add('cypress', m['bald-cypress'].url, scatter({
      seed: 51, count: 120, radius: 170, centre, scale: [0.55, 1.05], density: forest, avoid: treeAvoid, minRiverDistance: 20,
    }), { ...TREE, include: cypress(false) });
    const broad = scatter({
      seed: 52, count: 100, radius: 170, centre, scale: [0.6, 1.0], density: forest, avoid: treeAvoid, minRiverDistance: 30,
    });
    const near = (p: Placement) => Math.hypot(p.x - centre[0], p.z - centre[1]) < 50;
    const mid = (p: Placement) => !near(p) && Math.hypot(p.x - centre[0], p.z - centre[1]) < 100;
    add('broadleaf', m.jacaranda_tree.url, thin(broad.filter(near), 2), TREE);
    add('broadleaf-far', m.jacaranda_tree_far.url, broad.filter(mid), FAR_TREE, undefined, low);
    add('broadleaf-forest-edge', m.jacaranda_tree_far.url, broad.filter((p) => !near(p) && !mid(p)), FAR_TREE, undefined, true);
  } else {
    add('cypress', m['bald-cypress'].url, scatter({
      seed: 11, count: 120, radius: 230, scale: [0.55, 1.05], density: grove, avoid: treeAvoid, minRiverDistance: 17,
    }), dead ? { ...DEAD_TREE, include: cypress(true) } : { ...TREE, include: cypress(false) });
    const broad = scatter({
      seed: 13, count: 40, radius: 220, scale: [0.6, 1.0], density: broadleafGrove, avoid: (x, z) => nearPath(x, z, 14), minRiverDistance: 30,
    });
    const near = (p: Placement) => Math.hypot(p.x, p.z) < 90;
    if (dead) {
      add('broadleaf', m.jacaranda_tree_far.url, broad, { ...DEAD_TREE, include: broadleaf(true) });
    } else {
      add('broadleaf', m.jacaranda_tree.url, thin(broad.filter(near), 2), TREE);
      add('broadleaf-far', m.jacaranda_tree_far.url, broad.filter((p) => !near(p)), FAR_TREE, undefined, low);
    }
  }
  // Horizon trees are billboard impostors (two triangles each), so both quality tiers keep them,
  // and there can be more of them.
  const farCypress = scatter({
    seed: 12, count: 1080, radius: 570, scale: [0.38, 1.18],
    density: (x, z) => (Math.hypot(x, z) < 190 ? 0 : clamp01(0.09 + grove(x, z))),
  });
  add('cypress-far', m['bald-cypress'].url, farCypress, dead ? { ...DEAD_TREE, include: cypress(true) } : { ...FAR_TREE, include: cypress(false) }, undefined, true);
  add('broadleaf-horizon', m.jacaranda_tree_far.url, scatter({
    seed: 14, count: 800, radius: 525, scale: [0.34, 1.16],
    density: (x, z) => (Math.hypot(x, z) < 180 ? 0 : broadleafGrove(x, z)),
  }), dead ? { ...DEAD_TREE, include: broadleaf(true) } : FAR_TREE, undefined, true);

  // Ground layer. After the impact ferns take over the open ground (the "fern spike").
  // Full fern models add close-up detail over the cheap carpet below.
  add('ferns', m['fern-treeit'].url, thin(scatter({
    seed: 21, count: dead ? 1500 : 1000, radius: 110, centre, scale: dead ? [0.7, 1.5] : [0.6, 1.35],
    density: dead ? (x, z) => clamp01(0.55 + fernPatch(x, z) * 0.5) : fernPatch, sink: 0.05,
  }), 2), { ...FERN, cullDistance: 70 });
  // Dense, cheap fern carpet near the action: procedural clumps using the fern frond texture.
  const patches = scatter({
    seed: 26, count: dead ? 5000 : habitat === 'forest' ? 3400 : 4200, radius: 119, centre, scale: [0.55, 1.65],
    density: dead ? (x, z) => clamp01(0.75 + fernPatch(x, z) * 0.4) : (x, z) => clamp01(fernPatch(x, z) * 1.2),
    sink: 0.03,
  });
  const random = mulberry32(114);
  const carpet: Placement[] = [];
  for (const patch of patches) {
    carpet.push(patch);
    for (let i = 0; i < 5; i++) {
      const angle = random() * Math.PI * 2;
      const radius = 0.32 + random() * 1.36;
      const x = patch.x + Math.cos(angle) * radius;
      const z = patch.z + Math.sin(angle) * radius;
      const scale = patch.scale * (0.32 + random() * 0.58);
      if (low && i > 2) continue;
      const y = terrainHeight(x, z);
      if (y > WATER_LEVEL) carpet.push({ x, y: y - 0.025, z, scale, rotation: angle });
    }
  }
  // Three clump shapes so neighbours differ.
  for (const variant of [0, 1, 2]) {
    add(`fern-carpet-${variant}`, m['fern-treeit'].url, carpet.filter((_, i) => i % 3 === variant), { ...FERN, cullDistance: 85, tint: 0.32 }, CLUMPS[variant]);
  }
  add('broad-ferns', m.fern_02.url, thin(scatter({
    seed: 22, count: dead ? 180 : 100, radius: 100, centre, scale: [1.1, 1.9],
    density: fernPatch, avoid: (x, z) => nearPath(x, z, 3), sink: 0.05,
  }), 2), BIG_FERN);
  if (!dead) {
    if (!coast && habitat !== 'forest') {
      if (scene.id === 'marsh') {
        add('marsh-beds', null, scatter({
          seed: 88, count: low ? 310 : 540, radius: 38, centre: [-25, -43],
          minRiverDistance: 18, maxRiverDistance: 33, minHeight: WATER_LEVEL - 0.15,
          avoid: (x, z) => nearPath(x, z, 1.25),
          density: (x, z) => clamp01(0.15 + fbm(x / 6, z / 5, 2) * 3), scale: [0.34, 0.92], sink: 0.04,
        }), { wind: 0.045, tint: 0.32, cullDistance: 70, understorey: true });
      }
      add('horsetails', null, thin(scatter({
        seed: 87, count: 1150, radius: 155, minRiverDistance: 18, maxRiverDistance: 33, minHeight: WATER_LEVEL - 0.09,
        avoid: scene.id === 'marsh' ? (x, z) => nearPath(x, z, 2) : undefined,
        density: (x, z) => clamp01(0.19 + fbm(x / 7, z / 8, 2) * 2.7), scale: [0.33, 1.21], sink: 0.03,
      }), 2), { wind: 0.035, tint: 0.38, cullDistance: 55, understorey: true });
    }
    add('shrubs', m.shrub_02.url, thin(scatter({
      seed: 23, count: habitat === 'forest' ? 360 : 260, radius: 120, centre, scale: [0.85, 1.9],
      density: habitat === 'forest' ? (x, z) => clamp01(forest(x, z) + shrubPatch(x, z) * 0.4) : shrubPatch,
      avoid: (x, z) => nearPath(x, z, 3.5), sink: 0.05,
    }), 2), SHRUB);
    add('saplings', m.pachira_aquatica_01.url, thin(scatter({
      seed: 25, count: habitat === 'forest' ? 150 : 60, radius: 140, centre, scale: [1.2, 2.2],
      density: habitat === 'forest' ? forest : broadleafGrove, avoid: (x, z) => nearPath(x, z, 4), sink: 0.05,
    }), 2), SHRUB);
  }

  // Wood: driftwood and eroded root masses along the channel, fallen trunks in the forest.
  add('driftwood', m.dead_tree_trunk_02.url, scatter({
    seed: 41, count: dead ? 40 : 16, radius: 200, scale: [0.72, 1.8], minRiverDistance: 13, maxRiverDistance: dead ? 200 : 32,
    avoid: (x, z) => nearPath(x, z, 4), sink: 0.18, minHeight: WATER_LEVEL - 0.13,
  }), SOLID);
  add('root-banks', m.root_cluster_01.url, scatter({
    seed: 42, count: 22, radius: 200, scale: [0.55, 1.25], minRiverDistance: 19, maxRiverDistance: 30,
    avoid: (x, z) => nearPath(x, z, 3), sink: 0.21, minHeight: WATER_LEVEL - 0.06,
  }), SOLID);
  add('logs', m.dead_tree_trunk.url, scatter({
    seed: 43, count: dead ? 30 : habitat === 'forest' ? 18 : 6, radius: 150, centre, scale: [0.9, 1.4],
    avoid: (x, z) => nearPath(x, z, 5), sink: 0.1,
  }), SOLID);
  add('stumps', m.tree_stump_01.url, scatter({
    seed: 44, count: dead ? 24 : 8, radius: 160, centre, scale: [0.9, 1.4], avoid: (x, z) => nearPath(x, z, 4), sink: 0.05,
  }), SOLID);
  return layers;
}

type LayerProps = Omit<Layer, 'key' | 'url'> & { name: string; light: Color };

function ModelLayer({ url, ...props }: LayerProps & { url: string }) {
  const { scene } = useGLTF(url);
  return <Instanced {...props} scene={scene} />;
}

function Instanced({ name, scene, placements, options, make, impostor, light }: LayerProps & { scene?: Object3D }) {
  const camera = useThree((s) => s.camera);
  const gl = useThree((s) => s.gl);
  const group = useMemo(() => {
    if (!scene) return buildInstances(horsetails(), placements, options);
    if (impostor) return buildImpostors(gl, scene, placements, { include: options.include, light, tint: options.tint });
    return buildInstances(make ? make(scene) : scene, placements, options);
  }, [scene, placements, options, make, impostor, gl, light]);
  group.name = name;
  useFrame(() => {
    if (options.cullDistance) cullChunks(group as never, camera.position, options.cullDistance);
  });
  useEffect(
    () => () => {
      const resources = new Set<{ dispose(): void }>();
      group.traverse((o) => {
        if (!(o instanceof InstancedMesh)) return;
        o.dispose();
        resources.add(o.geometry);
        resources.add(o.material);
        if (o.customDepthMaterial) resources.add(o.customDepthMaterial);
        (o.userData.dispose as (() => void) | undefined)?.();
      });
      resources.forEach((resource) => resource.dispose());
    },
    [group],
  );
  return <primitive object={group} />;
}

export function Vegetation({ scene }: { scene: OutdoorScene }) {
  const low = useApp((s) => s.quality === 'low');
  const layers = useMemo(() => layersFor(scene, low), [scene, low]);
  // Light for the impostors' baked texture: sun colour and strength plus sky fill, roughly matching
  // how the meshes are lit at that distance (fog does most of the work beyond 200 m).
  const light = useMemo(
    () => new Color(scene.sunColor).multiplyScalar(scene.sunIntensity * 0.06).addScalar(scene.environmentIntensity * 0.6),
    [scene],
  );
  useFrame(({ camera }) => {
    const { focus, follow } = useApp.getState();
    const subject = follow && leaders.get(focus);
    windUniforms.uLowSight.value = follow && focus === 'anzu';
    const sight = windUniforms.uSight.value;
    if (subject && focus !== 'azhdarchid') {
      sight.set(camera.position.x, camera.position.z, subject.position.x, subject.position.z);
    } else sight.set(9999, 9999, 9999, 9999);
    let i = 0;
    const animals = windUniforms.uAnimals.value;
    for (const { position, heading } of agents.values()) {
      if (i >= animals.length) break;
      animals[i++].set(position.x, position.z, Math.sin(heading), Math.cos(heading));
    }
    while (i < animals.length) animals[i++].set(9999, 9999, 0, 1);
  });
  return (
    <>
      {layers.map(({ key, url, ...layer }) => url
        ? <ModelLayer key={key} name={key} url={url} {...layer} light={light} />
        : <Instanced key={key} name={key} {...layer} light={light} />)}
    </>
  );
}
