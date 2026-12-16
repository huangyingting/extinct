import { useEffect, useRef, useState } from 'react';
import { useProgress } from '@react-three/drei';
import {
  Aperture, BookOpen, Check, ChevronDown, Eye, EyeOff, Footprints, MapPin,
  Maximize, Minimize, Pause, Play, Scan, Volume2, VolumeX,
} from 'lucide-react';
import { defaultFocus, SCENES, SCENE_ORDER, subjectsFor, type SceneId } from '../data/scenes';
import { SPECIES } from '../data/species';
import { focusLabel, isFauna } from '../data/fauna';
import { useApp } from '../state';
import { CreditsPanel } from './CreditsPanel';
import { ScenePanel } from './ScenePanel';
import { TourDriver } from './TourDriver';
import { FpsMeter } from './FpsMeter';
import { SpeciesPanel } from './SpeciesPanel';

function ageLabel(id: SceneId) {
  if (id === 'fossil') return 'Today';
  if (id === 'aftermath') return 'Early Paleocene';
  return id === 'coast' ? '68 million years ago' : '66 million years ago';
}

function Brand() {
  return <div className="brand">
    <svg viewBox="0 0 48 48" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M43 30C49 7 19-5 7 14C-6 35 23 54 36 35C46 19 24 6 16 20C9 32 26 40 30 29C33 21 22 19 22 26Q22 29 25 28" />
      <path d="M43 30L32 17M44 22L30 16M41 14L28 16M36 8L25 16M29 5L22 16M21 5L20 17M14 8L18 19M8 13L16 22M5 20L15 25M4 27L15 28M7 34L17 31M12 39L20 33M19 42L23 34M26 42L26 33M32 39L29 31M37 33L30 28M38 27L30 25M36 21L28 23" strokeWidth="1.4" />
    </svg>
    Extinct
  </div>;
}

function Loader() {
  const { progress, errors } = useProgress();
  return <div className="loader" role="status">
    <Brand />
    {errors.length ? <button onClick={() => location.reload()}>Scene unavailable · Retry</button> : <>
      <div className="loader-bar"><span style={{ width: `${progress}%` }} /></div>
      <span>Loading landscape · {Math.round(progress)}%</span>
    </>}
  </div>;
}

function visit(id: SceneId) {
  const { setTour, setScene, setPanel } = useApp.getState();
  setTour(false);
  setPanel(null);
  setScene(id, defaultFocus(id));
}

function Timeline() {
  const scene = useApp((s) => s.scene);
  const current = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    current.current?.scrollIntoView({ inline: 'center', block: 'nearest' });
    const url = new URL(location.href);
    url.searchParams.set('scene', scene);
    history.replaceState(null, '', url);
  }, [scene]);
  return <nav className="timeline" aria-label="Scenes in time order">
    {SCENE_ORDER.map((id) => (
      <button key={id} ref={scene === id ? current : null} aria-pressed={scene === id}
        title={`${SCENES[id].subtitle} · ${SCENES[id].era}`} onClick={() => visit(id)}>
        <img src={`./chapters/${id}.webp`} alt="" />
        <span>{SCENES[id].short}</span>
      </button>
    ))}
  </nav>;
}

function AnimalControls() {
  const { focus, follow, shot, behaviour, scene, setBehaviour, setShot, setFollow, setTour, setFocus, triggerAction } = useApp();
  const [menu, open] = useState<'animal' | 'camera' | null>(null);
  const controls = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const close = (event: Event) => {
      if (!controls.current?.contains(event.target as Node)) open(null);
    };
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') open(null); };
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', close);
      document.removeEventListener('keydown', escape);
    };
  }, []);
  return <div className="controls" ref={controls}>
    <button aria-expanded={menu === 'animal'} onClick={() => open(menu === 'animal' ? null : 'animal')}>
      <Footprints />{focusLabel(focus)}<ChevronDown />
    </button>
    <button aria-label="Camera" aria-expanded={menu === 'camera'} onClick={() => open(menu === 'camera' ? null : 'camera')}>
      <Aperture /><span>Camera</span><ChevronDown />
    </button>
    {menu === 'animal' && <div className="popover">
      <p className="eyebrow">Follow an animal</p>
      {subjectsFor(SCENES[scene]).map((id) => (
        <button key={id} aria-pressed={focus === id && follow} onClick={() => {
          setTour(false); setFocus(id); open(null);
        }}>{focusLabel(id)}{focus === id && follow && <Check />}</button>
      ))}
      {!isFauna(focus) && <>
        <p className="eyebrow">Behaviour</p>
        <div className="choices">
          {(['auto', 'walk', 'rest'] as const).map((id) => (
            <button key={id} aria-pressed={behaviour === id} onClick={() => setBehaviour(id)}>{id}</button>
          ))}
        </div>
        <button className="action" onClick={() => { triggerAction(); open(null); }}>{SPECIES[focus].actionLabel}<Play /></button>
      </>}
    </div>}
    {menu === 'camera' && <div className="popover">
      <p className="eyebrow">Camera</p>
      {(['portrait', 'wide', 'aerial'] as const).map((id) => (
        <button key={id} aria-pressed={follow && shot === id} onClick={() => { setShot(id); open(null); }}>
          {{ portrait: 'Close follow', wide: 'Wide', aerial: 'Aerial' }[id]}{follow && shot === id && <Check />}
        </button>
      ))}
      <button aria-pressed={!follow} onClick={() => { setFollow(false); open(null); }}>Free orbit{!follow && <Check />}</button>
      <p className="small muted">Drag to orbit. Scroll or pinch to zoom. In free orbit, right-drag or use two fingers to pan.</p>
    </div>}
  </div>;
}

export function Overlay({ ready }: { ready: boolean }) {
  const { scene, panel, sound, tour, setPanel, setSound, setTour } = useApp();
  const config = SCENES[scene];
  const outdoor = config.kind === 'outdoor';
  const [hidden, hide] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  useEffect(() => {
    const sync = () => setFullscreen(!!document.fullscreenElement);
    const key = (e: KeyboardEvent) => {
      if (e.altKey || e.ctrlKey || e.metaKey) return;
      if (e.key === 'Escape') { hide(false); setPanel(null); }
      if (e.key.toLowerCase() === 'h') hide((value) => !value);
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        const next = SCENE_ORDER.indexOf(scene) + (e.key === 'ArrowRight' ? 1 : -1);
        visit(SCENE_ORDER[(next + SCENE_ORDER.length) % SCENE_ORDER.length]);
      }
    };
    document.addEventListener('fullscreenchange', sync);
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('fullscreenchange', sync);
      document.removeEventListener('keydown', key);
    };
  }, [scene, setPanel]);

  return <div className={`overlay${hidden ? ' hidden' : ''}`}>
    {ready && <TourDriver />}
    {ready && <div className="scene-fade" key={scene} aria-hidden />}
    {hidden ? <button className="restore" title="Show controls (H)" onClick={() => hide(false)}><Eye /></button> : <>
      <header className="masthead">
        <Brand />
        <div className="tools">
          <button aria-label="Field guide" aria-expanded={!!panel} onClick={() => {
            setTour(false); setPanel(panel ? null : outdoor ? 'species' : 'scene');
          }}><BookOpen /><span>Field guide</span></button>
          {outdoor && <button title={sound ? 'Mute ambience' : 'Play ambience'} aria-pressed={sound} onClick={() => setSound(!sound)}>
            {sound ? <Volume2 /> : <VolumeX />}
          </button>}
          <button title="Hide controls (H)" onClick={() => hide(true)}><EyeOff /></button>
          {document.fullscreenEnabled && <button title={fullscreen ? 'Exit fullscreen' : 'Fullscreen'}
            onClick={() => fullscreen ? document.exitFullscreen() : document.documentElement.requestFullscreen()}>
            {fullscreen ? <Minimize /> : <Maximize />}
          </button>}
        </div>
      </header>
      <div className="deck">
        <div className="scene-row">
          <div className="caption" aria-live="polite">
            <p className="eyebrow"><MapPin />{outdoor ? config.formation ?? 'Hell Creek Formation' : 'Smithsonian'}<b />{ageLabel(scene)}</p>
            <h1>{config.title}</h1>
          </div>
          <div className="actions">
            {outdoor && <AnimalControls key={scene} />}
            <button className="primary" aria-pressed={tour} onClick={() => setTour(!tour)}>
              {tour ? <Pause /> : <Play />}{tour ? 'Stop tour' : 'Watch tour'}
            </button>
          </div>
        </div>
        <Timeline />
      </div>
      {panel && <div className="guide">
        <nav aria-label="Field guide">
          {outdoor && <button aria-pressed={panel === 'species'} onClick={() => setPanel('species')}>Species</button>}
          <button aria-pressed={panel === 'scene'} onClick={() => setPanel('scene')}>Scene notes</button>
          <button aria-pressed={panel === 'credits'} onClick={() => setPanel('credits')}>Sources</button>
        </nav>
        {panel === 'species' && outdoor && <SpeciesPanel />}
        {panel === 'scene' && <ScenePanel />}
        {panel === 'credits' && <CreditsPanel />}
      </div>}
      {!outdoor && <p className="hint"><Scan /> Drag to orbit · Scroll or pinch to zoom</p>}
    </>}
    <FpsMeter />
    {!ready && <Loader />}
  </div>;
}
