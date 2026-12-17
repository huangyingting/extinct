import { useEffect, useMemo, useRef, type RefObject } from 'react';
import { useFrame } from '@react-three/fiber';
import { useAnimations, useGLTF } from '@react-three/drei';
import { CatmullRomCurve3, Group, LoopRepeat, MathUtils, Vector3, type AnimationAction, type Mesh, type MeshStandardMaterial } from 'three';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { animalUrl, FAUNA, type FaunaId } from '../data/fauna';
import { leaders, useApp } from '../state';
import { dressSkin } from '../three/skinRelief';
import { surfaceHeight, weather } from '../three/weather';
import { mulberry32, WATER_LEVEL } from '../world/terrain';
import { TurtleBody, Wake } from './Turtle';
import { garGeometry, garSkin } from '../three/gar';
import { flightRig } from './flight';

interface Props {
  id: string;
  fauna: FaunaId;
  path: [number, number][];
  start: number;
  /** Cruising speed, m/s. */
  speed: number;
  /** Swimmers: depth of the body centreline below the water surface. Flyers: height above the water. */
  level: number;
  /** The first of each kind registers for the camera to follow. */
  leader?: boolean;
}

function useLeader(fauna: FaunaId, root: RefObject<Group | null>, leader: boolean) {
  useEffect(() => {
    if (!leader || !root.current) return;
    leaders.set(fauna, root.current);
    const self = root.current;
    return () => {
      if (leaders.get(fauna) === self) leaders.delete(fauna);
    };
  }, [fauna, root, leader]);
}

function useCreature(fauna: FaunaId, leader: boolean) {
  const detail = useRef(leader && useApp.getState().quality === 'high').current;
  const gltf = useGLTF(animalUrl(fauna, detail)!);
  const model = useMemo(() => {
    const scene = clone(gltf.scene);
    scene.traverse((o) => {
      const mesh = o as Mesh;
      if (!mesh.isMesh) return;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      const material = (mesh.material as MeshStandardMaterial).clone();
      material.roughness = Math.max(material.roughness, 0.6);
      material.metalness = 0;
      dressSkin(material, fauna, leader);
      mesh.material = material;
    });
    return scene;
  }, [gltf.scene, fauna, leader]);
  return { gltf, model };
}

function useTrack(path: [number, number][]) {
  return useMemo(() => {
    // Round hairpins so long bodies do not pivot around a single waypoint.
    const points = path.flatMap(([x, z], i) => {
      const [nx, nz] = path[(i + 1) % path.length];
      return [0.22, 0.78].map((f) => new Vector3(MathUtils.lerp(x, nx, f), 0, MathUtils.lerp(z, nz, f)));
    });
    const curve = new CatmullRomCurve3(points, true, 'centripetal');
    curve.arcLengthDivisions = points.length * 16;
    const length = curve.getLength();
    const behind = new Vector3(), ahead = new Vector3();
    function heading(u: number, span: number) {
      const du = span / length;
      curve.getPointAt((u + 1 - du) % 1, behind);
      curve.getPointAt((u + du) % 1, ahead);
      return Math.atan2(ahead.x - behind.x, ahead.z - behind.z);
    }
    return { curve, length, heading };
  }, [path]);
}

const hash = (s: string) => [...s].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619), 2166136261) >>> 0;

export function Gar({ path, start, speed, level, leader = false }: Props) {
  const root = useRef<Group>(null);
  useLeader('gar', root, leader);
  const { curve, length, heading } = useTrack(path);
  const skin = useMemo(garSkin, []);
  const geometry = useMemo(() => garGeometry(leader && useApp.getState().quality === 'high'), [leader]);
  const motion = useRef({ time: 0, distance: start * length, speed: 0 });
  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.1);
    const s = motion.current, body = root.current!;
    s.time += dt;
    const effort = MathUtils.smoothstep(Math.sin(s.time * 1.17 + Math.sin(s.time * 0.44)), -0.2, 0.96);
    s.speed = MathUtils.damp(s.speed, speed * (0.32 + 1.45 * effort), 2, dt);
    s.distance += dt * s.speed;
    skin.beat.value += dt * (2.2 + 7 * effort);
    skin.amplitude.value = 0.025 + 0.13 * effort;
    const u = (s.distance / length) % 1;
    curve.getPointAt(u, body.position);
    body.rotation.y = heading(u, 0.65) - 0.028 * effort * Math.sin(skin.beat.value);
    // The track specifies clearance above the back, not depth at the spine.
    body.position.y = WATER_LEVEL + surfaceHeight(body.position.x, body.position.z) - level - 0.09;
  });
  return <group ref={root} name="river-gar">
    <mesh geometry={geometry} material={skin.material} />
    <Wake root={root} radius={0.34} />
  </group>;
}

export function Turtle({ path, start, speed, level, leader = false }: Props) {
  const root = useRef<Group>(null);
  useLeader('turtle', root, leader);
  const { curve, length, heading } = useTrack(path);
  const motion = useRef({ time: 0, distance: start * length, stroke: 0, effort: 1 });
  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.1);
    const s = motion.current;
    const body = root.current!;
    s.time += dt;
    s.effort = MathUtils.smoothstep(Math.sin(s.time * 0.56 + 1), -0.92, -0.25);
    s.stroke += dt * (0.35 + 3.4 * s.effort);
    s.distance += dt * speed * (0.24 + s.effort * (0.76 + 0.13 * Math.sin(2 * s.stroke)));
    const u = (s.distance / length) % 1;
    curve.getPointAt(u, body.position);
    body.position.y = WATER_LEVEL + surfaceHeight(body.position.x, body.position.z) - level;
    body.rotation.y = heading(u, 0.48) + 0.047 * Math.sin(s.stroke) * s.effort;
  });
  return <group ref={root} name="river-turtle">
    <TurtleBody motion={motion} leader={leader} />
    <Wake root={root} radius={0.43} />
  </group>;
}

/** Mosasaurs, champsosaurs and crocodilians: swim along the path, sometimes drift and float. */
export function Swimmer({ id, fauna, path, start, speed, level, leader = false }: Props) {
  const { gltf, model } = useCreature(fauna, leader);
  const root = useRef<Group>(null);
  useLeader(fauna, root, leader);
  const { actions } = useAnimations(gltf.animations, root);
  const { curve, length, heading } = useTrack(path);
  const random = useMemo(() => mulberry32(hash(id)), [id]);
  const clips = useRef<{ swim?: AnimationAction; idle?: AnimationAction }>({});
  const s = useRef({ distance: start * length, speed, swimming: true, timer: 0, duration: 10, yaw: NaN, depth: level });
  const point = useMemo(() => new Vector3(), []);
  const size = FAUNA[fauna].model.length;
  const cadence = fauna === 'mosasaur' ? 0.47 : fauna === 'alligator' ? 0.72 : 0.96;

  useEffect(() => {
    clips.current = { swim: actions.Swim ?? undefined, idle: actions.Idle ?? undefined };
    for (const clip of Object.values(clips.current)) {
      clip?.reset().setLoop(LoopRepeat, Infinity).play();
      if (clip) clip.time = random() * clip.getClip().duration;
    }
    s.current.duration = 8 + random() * 14;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [actions]);

  useFrame((_, raw) => {
    const dt = Math.min(raw, 0.1);
    const st = s.current;
    const group = root.current;
    const { swim, idle } = clips.current;
    if (!group || !swim || !idle) return;
    st.timer += dt;
    if (st.timer > st.duration) {
      st.swimming = !st.swimming;
      st.timer = 0;
      st.duration = st.swimming ? 10 + random() * 16 : 4 + random() * 8;
    }
    // Each Swim clip contains two complete tail beats. Coast between power strokes.
    const beat = swim.time / swim.getClip().duration * 4 * Math.PI;
    const thrust = 1 - 0.16 * Math.cos(beat * 2) + 0.09 * Math.sin(st.timer * 0.85);
    st.speed = MathUtils.damp(st.speed, st.swimming ? speed * thrust : 0, st.swimming ? 2.2 : 0.7, dt);
    st.distance = (st.distance + st.speed * dt) % length;
    const u = st.distance / length;
    curve.getPointAt(u, point);
    const yaw = heading(u, size * 0.42);
    if (!Number.isFinite(st.yaw)) st.yaw = yaw;
    const turn = Math.atan2(Math.sin(yaw - st.yaw), Math.cos(yaw - st.yaw));
    st.yaw += turn * (1 - Math.exp(-dt * 3.5));
    // Drifting animals rise to the surface (only the back and eyes showing).
    const targetDepth = level * (st.swimming ? 0.82 : 0.55);
    st.depth = MathUtils.lerp(st.depth, targetDepth, 1 - Math.exp(-dt * 0.5));
    const w = MathUtils.clamp(st.speed / speed, 0, 1);
    const sway = Math.sin(beat) * w;
    const dx = Math.sin(st.yaw) * size * 0.32, dz = Math.cos(st.yaw) * size * 0.32;
    const bow = surfaceHeight(point.x + dx, point.z + dz);
    const stern = surfaceHeight(point.x - dx, point.z - dz);
    group.position.set(point.x, WATER_LEVEL + (bow + stern) * 0.5 - st.depth + size * 0.004 * Math.cos(beat * 2) * w, point.z);
    // Keep the snout near the surface while the propulsive tail stays submerged.
    const trim = (0.94 * st.depth) / size + 0.006 * Math.sin(beat) + (bow - stern) / (0.64 * size);
    group.rotation.set(-trim, st.yaw + 0.024 * sway, 0.016 * sway - 0.26 * turn, 'YXZ');
    swim.setEffectiveWeight(w);
    idle.setEffectiveWeight(1 - w);
    swim.timeScale = cadence * (0.32 + 0.68 * w);
  });

  return (
    <group ref={root} name={id}>
      <primitive object={model} />
      <Wake root={root} radius={size * 0.31} />
    </group>
  );
}

/** Azhdarchids: soar on a wide loop, banking into the turns, with occasional bursts of flapping. */
export function Flyer({ id, fauna, path, start, speed, level, leader = false }: Props) {
  const { gltf, model } = useCreature(fauna, leader);
  const root = useRef<Group>(null);
  useLeader(fauna, root, leader);
  const pose = useMemo(() => flightRig(model, gltf.animations.find((clip) => clip.name === 'Glide')!), [model, gltf.animations]);
  const { curve, length, heading } = useTrack(path);
  const random = useMemo(() => mulberry32(hash(id)), [id]);
  const s = useRef({ distance: start * length, flap: 0, flapping: false, timer: 0, duration: 2 + 5 * start,
    phase: start * Math.PI * 2, velocity: speed, roll: 0, clock: start * 100, altitude: 0 });
  const point = useMemo(() => new Vector3(), []);

  useFrame((_, raw) => {
    const dt = Math.min(raw, 0.1);
    const st = s.current;
    const group = root.current;
    if (!group) return;
    st.clock += dt;
    st.timer += dt;
    if (st.timer > st.duration) {
      st.flapping = !st.flapping;
      st.timer = 0;
      // Large pterosaurs probably soared most of the time, flapping in short bursts.
      st.duration = st.flapping ? 2 + random() * 2.5 : 8 + random() * 14;
    }
    st.flap = MathUtils.damp(st.flap, st.flapping ? 1 : 0, 2.5, dt);
    st.phase += dt * (5.1 + 0.65 * st.flap + 0.26 * Math.sin(st.clock * 0.92));
    st.velocity = MathUtils.damp(st.velocity, speed + 1.3 * st.flap + 0.44 * Math.sin(st.clock * 0.48), 0.9, dt);
    // Resolve airspeed into ground speed along the route and a crosswind correction.
    const course = heading(st.distance / length, 5);
    const air = weather.uAir.value;
    const along = air.x * Math.sin(course) + air.y * Math.cos(course);
    const cross = air.x * Math.cos(course) - air.y * Math.sin(course);
    const correction = Math.asin(MathUtils.clamp(-cross / st.velocity, -0.8, 0.8));
    const groundSpeed = Math.max(1, st.velocity * Math.cos(correction) + along);
    st.distance = (st.distance + groundSpeed * dt) % length;
    const u = st.distance / length;
    curve.getPointAt(u, point);
    const yaw = heading(u, 5);
    const turn = yaw - heading((u + 0.01) % 1, 5);
    const turnRate = Math.atan2(Math.sin(turn), Math.cos(turn)) / ((0.01 * length) / groundSpeed);
    // Coordinated turn: bank angle from speed and turn rate (tan φ = v ω / g).
    // (turnRate is positive for right turns here; a left turn rolls the left wing down, negative roll.)
    st.roll = MathUtils.damp(st.roll, MathUtils.clamp(Math.atan((st.velocity * turnRate) / 9.81), -0.72, 0.72), 2, dt);
    // Gliding sinks slowly, flapping climbs back.
    const climb = 1.25 * st.flap - 0.27 + 0.32 * Math.sin(st.clock * 0.19) - st.altitude * 0.1;
    st.altitude += climb * dt;
    group.position.set(point.x, WATER_LEVEL + level + st.altitude, point.z);
    const pitch = -0.045 - Math.atan2(climb, st.velocity) + 0.023 * st.flap * Math.sin(st.phase);
    group.rotation.set(pitch, yaw + correction, st.roll, 'YXZ');
    pose(st.clock, st.phase, st.flap, st.roll, pitch);
    model.position.y = 1.24 - 0.074 * st.flap * Math.cos(st.phase - 0.5);
  });

  return (
    <group ref={root} name={id}>
      <group position-z={-0.93}>
        <primitive object={model} />
      </group>
    </group>
  );
}
