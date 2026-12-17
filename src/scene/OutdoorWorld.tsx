import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { Environment, OrbitControls } from '@react-three/drei';
import { Bloom, EffectComposer, N8AO, ToneMapping, Vignette } from '@react-three/postprocessing';
import { ToneMappingMode } from 'postprocessing';
import { Color, DirectionalLight, Euler, LinearSRGBColorSpace, Object3D, PerspectiveCamera, Vector3 } from 'three';
import { Ripples } from '../world/ripples';
import { weather } from '../three/weather';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import type { OutdoorScene } from '../data/scenes';
import { focusSize, isDinosaur } from '../data/fauna';
import { heads, leaders, useApp } from '../state';
import { FOREST_CENTRE, setWorld, terrainHeight, WATER_LEVEL } from '../world/terrain';
import { Flyer, Gar, Swimmer, Turtle } from './Fauna';
import { Soundscape } from '../audio/Soundscape';
import { Grade } from '../three/Grade';
import { Birds } from './Birds';
import { Dinosaur } from './Dinosaur';
import { Anzu } from './Anzu';
import { Dragonflies } from './Dragonflies';
import { EventSky, ImpactSky } from './ImpactSky';
import { Terrain } from './Terrain';
import { Tracks } from './Tracks';
import { Splashes } from './Splashes';
import { Vegetation } from './Vegetation';
import { Water } from './Water';

// Khronos PBR Neutral keeps sky and foliage colour that AgX washed out (compared side by side on
// 2026-11-17); `?tm=agx|aces|neutral` switches for comparison.
const TONE_MAPPING = {
  agx: ToneMappingMode.AGX,
  aces: ToneMappingMode.ACES_FILMIC,
  neutral: ToneMappingMode.NEUTRAL,
}[new URLSearchParams(location.search).get('tm') ?? 'neutral'] ?? ToneMappingMode.NEUTRAL;

/** Keeps the orbit target on the focused animal while preserving the user's orbit offset. */
function CameraRig({ scene }: { scene: OutdoorScene }) {
  const controls = useRef<OrbitControlsImpl>(null);
  const camera = useThree((s) => s.camera);
  const focus = useApp((s) => s.focus);
  const follow = useApp((s) => s.follow);
  const shot = useApp((s) => s.shot);
  const shotNonce = useApp((s) => s.shotNonce);
  const tour = useApp((s) => s.tour);
  const setTour = useApp((s) => s.setTour);
  const desired = useMemo(() => new Vector3(), []);
  const delta = useMemo(() => new Vector3(), []);
  const size = useThree((s) => s.size);
  const aspect = size.width / size.height;
  const subject = focusSize(focus);
  const span = Math.max(subject.length, 1.35);
  const close = shot === 'head';
  const footLevel = shot === 'feet';
  const portrait = focus === 'azhdarchid' ? 1.95 : isDinosaur(focus) ? 1.55 : 1.29;
  const framing = close ? (focus === 'trex' ? 0.36 : focus === 'triceratops' ? 0.53 : 0.56) : footLevel ? 0.8 : shot === 'portrait' ? portrait : 3.2;
  const distance = span * framing * Math.max(1, (close || footLevel ? 0.79 : 1.16) / aspect);

  // Anything followable: dinosaurs or the other animals.
  const hasAnimals = scene.animals.length > 0 || (scene.fauna?.length ?? 0) > 0;
  useEffect(() => {
    // Leaders register in their own effects, which run before this sibling's.
    const c = controls.current;
    if (!c) return;
    const leader = scene.camera.focus ? leaders.get(scene.camera.focus) : undefined;
    if (leader && scene.camera.focus) {
      c.target.copy(leader.position);
      c.target.y += focusSize(scene.camera.focus).height * 0.55;
    } else if (scene.camera.target) {
      const [tx, tz] = scene.camera.target;
      c.target.set(tx, terrainHeight(tx, tz) + 2.5, tz);
    } else return;
    const [ox, oy, oz] = scene.camera.offset;
    const x = c.target.x + ox;
    const z = c.target.z + oz;
    camera.position.set(x, terrainHeight(x, z) + oy, z);
    camera.lookAt(c.target);
    c.update();
  }, [scene, camera]);

  // Keep the followed animal centred in the area not covered by the side panel.
  const panelOpen = useApp((s) => s.panel !== null);
  useEffect(() => {
    const shift = panelOpen && size.width > 760 ? Math.min(210, size.width * 0.16) : 0;
    const perspective = camera as PerspectiveCamera;
    perspective.setViewOffset(size.width, size.height, shift, size.height * (aspect < 1 ? 0.1 : 0.065), size.width, size.height);
    perspective.updateProjectionMatrix();
    return () => perspective.clearViewOffset();
  }, [camera, panelOpen, size.width, size.height, aspect]);

  // On switching to another animal, pull the camera in to a distance that suits its size.
  const reframe = useRef(0);
  const lastSubject = useRef(focus);
  const flightHeading = useRef<number | null>(null);
  const up = useMemo(() => new Vector3(0, 1, 0), []);
  useEffect(() => {
    reframe.current = follow ? 1.5 : 0;
    flightHeading.current = null;
  }, [focus, shot, shotNonce, follow, distance]);

  useFrame((_, dt) => {
    const c = controls.current;
    if (!c) return;
    const cut = lastSubject.current !== focus && follow;
    lastSubject.current = focus;
    const leader = hasAnimals ? leaders.get(focus) : undefined;
    const flying = focus === 'azhdarchid' && follow && leader;
    if (flying && flightHeading.current !== null) {
      camera.position.sub(c.target).applyAxisAngle(up, flying.rotation.y - flightHeading.current).add(c.target);
      flightHeading.current = flying.rotation.y;
    }
    if (reframe.current > 0) {
      const subjectAngle = flying ? 0.29 : focus === 'gar' || focus === 'champsosaurus' ? 0.72 : isDinosaur(focus) ? 0.07 : 0.48;
      const elevation = shot === 'aerial' ? 0.92 : shot === 'wide' ? 0.26 : footLevel ? 0.2 : subjectAngle;
      const azimuth = flying ? flying.rotation.y - 2.28 : leader && !isDinosaur(focus) ? leader.rotation.y + 1.2 : c.getAzimuthalAngle();
      if (flying) flightHeading.current = flying.rotation.y;
      desired.setFromSphericalCoords(distance, Math.PI / 2 - elevation, azimuth).add(c.target);
      camera.position.lerp(desired, cut ? 1 : 1 - Math.exp(-3 * dt));
      reframe.current -= dt;
    }
    if (follow && leader) {
      const head = close && heads.get(focus);
      if (head) {
        head.getWorldPosition(desired);
        const lead = focus === 'anzu' ? 0.07 : focus === 'triceratops' ? 1.05 : 0.48;
        desired.x += Math.sin(leader.rotation.y) * lead;
        desired.z += Math.cos(leader.rotation.y) * lead;
        desired.y += focus === 'anzu' ? 0.04 : focus === 'triceratops' ? 0.57 : 0.21;
      } else {
        desired.copy(leader.position);
        desired.y += footLevel ? 0.57 : flying ? 0.05 : subject.height * 0.55;
        if (!flying && !isDinosaur(focus)) {
          const lead = subject.length * 0.065;
          desired.x += Math.sin(leader.rotation.y) * lead;
          desired.z += Math.cos(leader.rotation.y) * lead;
        }
      }
      const tracking = head ? 6 : isDinosaur(focus) ? 4 : 10;
      delta.copy(desired).sub(c.target).multiplyScalar(cut || flying ? 1 : 1 - Math.exp(-tracking * dt));
      c.target.add(delta);
      camera.position.add(delta);
    }
    const ground = Math.max(-0.4, terrainHeight(camera.position.x, camera.position.z) + (focus === 'turtle' || focus === 'gar' || focus === 'anzu' ? 0.22 : 1.4));
    if (camera.position.y < ground) camera.position.y = ground;
    camera.lookAt(c.target);
  });

  return (
    <OrbitControls
      ref={controls}
      makeDefault
      enableDamping
      dampingFactor={0.08}
      minDistance={span * (close ? 0.32 : 0.6)}
      maxDistance={follow ? Math.max(span * 9, distance) : 140}
      maxPolarAngle={Math.PI * 0.495}
      enablePan={!follow || !hasAnimals}
      autoRotate={tour}
      autoRotateSpeed={0.35}
      onStart={() => {
        reframe.current = 0;
        if (tour) setTour(false);
      }}
    />
  );
}

/** Sun with a tight shadow frustum that travels with the camera target. */
function Sun({ scene, mapSize }: { scene: OutdoorScene; mapSize: number }) {
  const focus = useApp((s) => s.focus);
  const follow = useApp((s) => s.follow);
  const shot = useApp((s) => s.shot);
  const extent = follow && shot !== 'wide' && shot !== 'aerial'
    ? Math.max(12, focusSize(focus).length * (shot === 'portrait' ? 3.6 : 1.7)) : 70;
  const light = useRef<DirectionalLight>(null);
  const target = useMemo(() => new Object3D(), []);
  const direction = useMemo(() => new Vector3(...scene.sunDirection).normalize(), [scene]);
  const right = useMemo(() => new Vector3(direction.z, 0, -direction.x).normalize(), [direction]);
  const up = useMemo(() => direction.clone().cross(right), [direction, right]);
  const texel = 2 * extent / mapSize;
  const controls = useThree((s) => s.controls) as OrbitControlsImpl | null;
  useFrame(() => {
    const l = light.current;
    if (!l) return;
    const focus = controls?.target ?? target.position;
    // Snap in the light's image plane, not in world metres, to keep fine shadows stable.
    const x = focus.dot(right), y = focus.dot(up);
    target.position.copy(focus)
      .addScaledVector(right, Math.round(x / texel) * texel - x)
      .addScaledVector(up, Math.round(y / texel) * texel - y);
    l.position.copy(target.position).addScaledVector(direction, 160);
    target.updateMatrixWorld();
  });
  return (
    <>
      <primitive object={target} />
      <directionalLight
        ref={light}
        target={target}
        color={scene.sunColor}
        intensity={scene.sunIntensity}
        castShadow
        shadow-mapSize={[mapSize, mapSize]}
        shadow-bias={-0.00004}
        shadow-radius={1.5}
        shadow-normalBias={extent / mapSize * 1.4}
        shadow-camera-near={10}
        shadow-camera-far={400}
        shadow-camera-left={-extent}
        shadow-camera-right={extent}
        shadow-camera-top={extent}
        shadow-camera-bottom={-extent}
      />
    </>
  );
}

function Exposure({ value }: { value: number }) {
  const gl = useThree((s) => s.gl);
  useEffect(() => {
    gl.toneMappingExposure = value;
  }, [gl, value]);
  return null;
}

export function OutdoorWorld({ scene }: { scene: OutdoorScene }) {
  // Everything below samples the terrain, so select the landscape before the children render.
  setWorld(scene.world ?? 'floodplain');
  const fogColor = useMemo(() => new Color().setRGB(...scene.fogColor, LinearSRGBColorSpace), [scene]);
  const low = useApp((s) => s.quality === 'low');
  const waterline = useRef(WATER_LEVEL);
  const waves = useMemo(() => new Ripples(low), [low]);
  useEffect(() => () => waves.texture.dispose(), [waves]);
  useFrame((_, delta) => {
    weather.uTime.value += Math.min(delta, 0.1);
    const speed = scene.ambience.wind * 6;
    weather.uAir.value.set(0.8 * speed, 0.6 * speed);
    weather.uSwell.value = speed * speed * (scene.world === 'coast' ? 0.004 : scene.impact ? 0.002 : 0.00085);
  }, -2);
  const seenLeader = new Set<string>();
  const rotation = useMemo(() => new Euler(0, scene.skyRotation ?? 0, 0), [scene]);
  const birdCentre = useMemo<[number, number]>(() => (scene.habitat === 'forest' ? FOREST_CENTRE : [0, 0]), [scene]);
  // Keep bright leaves and skin muted under direct light.
  const g = { tint: '#fffdf7', saturation: -0.06, contrast: 0.045, ...scene.grade };
  const grade = <Grade tint={g.tint} saturation={g.saturation} contrast={g.contrast} />;
  return (
    <>
      <Exposure value={scene.exposure} />
      <Environment
        files={scene.hdri}
        background
        environmentIntensity={scene.environmentIntensity}
        backgroundIntensity={scene.backgroundIntensity ?? 1}
        backgroundRotation={rotation}
        environmentRotation={rotation}
      />
      <fogExp2 attach="fog" args={[fogColor, scene.fogDensity]} />
      <Sun scene={scene} key={low ? 'low' : 'high'} mapSize={low ? 1024 : 2048} />
      <Terrain clay={scene.boundaryClay ?? 0} wet={scene.world === 'coast' ? 'sand' : 'mud'} />
      <Water waterline={waterline} waves={waves} tint={scene.waterTint} reflect={!low} surge={scene.impact} sea={scene.world === 'coast'} />
      <Vegetation scene={scene} />
      {scene.animals.map((animal) => {
        const leader = !seenLeader.has(animal.species);
        seenLeader.add(animal.species);
        return (
          <Dinosaur
            key={`${scene.id}-${animal.key}`}
            id={`${scene.id}-${animal.key}`}
            species={animal.species}
            path={animal.path}
            start={animal.start}
            phase={animal.phase}
            lateral={animal.lateral ?? 0}
            leader={leader}
          />
        );
      })}
      {scene.animals.length > 0 && <Tracks />}
      {scene.animals.length > 0 && <Splashes waterline={waterline} ripples={waves} />}
      {scene.fauna?.map((f, i) => {
        const Component = f.fauna === 'anzu' ? Anzu : f.fauna === 'azhdarchid' ? Flyer : f.fauna === 'turtle' ? Turtle : f.fauna === 'gar' ? Gar : Swimmer;
        const leader = scene.fauna!.findIndex((other) => other.fauna === f.fauna) === i;
        return <Component key={`${scene.id}-${f.key}`} id={`${scene.id}-${f.key}`} fauna={f.fauna} path={f.path} start={f.start} speed={f.speed} level={f.level} leader={leader} />;
      })}
      {scene.dragonflies && <Dragonflies forest={scene.habitat === 'forest'} />}
      {scene.impact && <ImpactSky />}
      {scene.habitat === 'aftermath' && <EventSky aftermath />}
      <Soundscape scene={scene} />
      {scene.birds && <Birds count={scene.birds.count} height={scene.birds.height} centre={birdCentre} />}
      <CameraRig scene={scene} />
      <EffectComposer key={low ? 'low' : 'high'} multisampling={low ? 0 : 2}>
        <>{!low && <N8AO aoRadius={2.5} distanceFalloff={1.2} intensity={2.2} halfRes />}</>
        <>{grade}</>
        <>{(!low || scene.impact) && <Bloom mipmapBlur luminanceThreshold={1.1} intensity={scene.impact ? 0.8 : 0.35} />}</>
        <ToneMapping mode={TONE_MAPPING} />
        <Vignette offset={0.25} darkness={0.45} />
      </EffectComposer>
    </>
  );
}
