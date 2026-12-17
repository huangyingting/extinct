import { Suspense, useEffect, useState } from 'react';
import { Canvas, useThree } from '@react-three/fiber';
import { PerformanceMonitor, useGLTF } from '@react-three/drei';
import { SCENES, subjectsFor, type SceneId } from './data/scenes';
import { FAUNA, isFauna } from './data/fauna';
import { SPECIES } from './data/species';
import { FossilHall } from './scene/FossilHall';
import { OutdoorWorld } from './scene/OutdoorWorld';
import { useApp } from './state';
import { Overlay } from './ui/Overlay';

for (const id of subjectsFor(SCENES[useApp.getState().scene])) {
  const url = isFauna(id) ? FAUNA[id].model.url : SPECIES[id].model.url;
  if (url) useGLTF.preload(url);
}

/** `?debug` exposes the renderer and scene for headless inspection (pipeline/screenshot.mjs). */
function DebugHook() {
  const state = useThree();
  if (new URLSearchParams(location.search).has('debug')) Object.assign(window, { __three: state });
  return null;
}

function SceneReady({ scene, onReady }: { scene: SceneId; onReady: (scene: SceneId) => void }) {
  useEffect(() => {
    const frame = requestAnimationFrame(() => onReady(scene));
    return () => cancelAnimationFrame(frame);
  }, [scene, onReady]);
  return null;
}

export function App() {
  const sceneId = useApp((s) => s.scene);
  const scene = SCENES[sceneId];
  const [ready, setReady] = useState<SceneId>();
  // Drop the resolution on GPUs that cannot hold a steady frame rate.
  const low = useApp((s) => s.quality === 'low');
  const [dpr, setDpr] = useState(Math.min(window.devicePixelRatio, low ? 1 : 1.25));
  const setQuality = useApp((s) => s.setQuality);
  return (
    <>
      <Canvas
        key={scene.kind}
        shadows="percentage"
        dpr={dpr}
        gl={{ antialias: false, powerPreference: 'high-performance', stencil: false }}
        camera={{ fov: 40, near: 0.3, far: 2500, position: [0, 6, 20] }}
      >
        <DebugHook />
        <PerformanceMonitor
          iterations={6}
          bounds={() => [32, 55]}
          onIncline={() => setDpr((current) => Math.min(window.devicePixelRatio, low ? 1 : 1.5, current + 0.1))}
          onDecline={({ fps }) => {
            if (fps < 24) setQuality('low');
            setDpr((current) => Math.max(0.8, current - 0.2));
          }}
        />
        <Suspense fallback={null}>
          {scene.kind === 'outdoor' ? <OutdoorWorld key={scene.id} scene={scene} /> : <FossilHall scene={scene} />}
          <SceneReady scene={sceneId} onReady={setReady} />
        </Suspense>
      </Canvas>
      <Overlay ready={ready === sceneId} />
    </>
  );
}
