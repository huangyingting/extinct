import { useEffect, useRef, useState } from 'react';
import { useProgress } from '@react-three/drei';
import {
  Aperture, BookOpen, Check, ChevronDown, Eye, EyeOff, Footprints, ChevronLeft, ChevronRight,
  Feather, Fish, Waves, Turtle, Binoculars,
  Maximize, Minimize, Pause, Play, Scan, Volume2, VolumeX,
} from 'lucide-react';
import { defaultFocus, SCENES, SCENE_ORDER, subjectsFor, type SceneId } from '../data/scenes';
import { SPECIES } from '../data/species';
import { FAUNA, focusLabel, isDinosaur, isFauna } from '../data/fauna';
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
    <span className="brand-name">Lost World<small>66 million years ago</small></span>
  </div>;
}

function Loader() {
  const { progress, errors } = useProgress();
  const scene = useApp((s) => s.scene);
  return <div className="loader" role="status" style={{ backgroundImage: `linear-gradient(#07100fd9, #07100fbb), url(./chapters/${scene}.webp)` }}>
    <Brand />
    <strong>{SCENES[scene].title}</strong>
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

function stepScene(direction: number) {
  const next = SCENE_ORDER.indexOf(useApp.getState().scene) + direction;
  visit(SCENE_ORDER[(next + SCENE_ORDER.length) % SCENE_ORDER.length]);
}

const number = (id: SceneId) => String(SCENE_ORDER.indexOf(id) + 1).padStart(2, '0');

function Timeline() {
  const scene = useApp((s) => s.scene);
  const current = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    current.current?.scrollIntoView({ inline: 'center', block: 'nearest' });
  }, [scene]);
  return <nav className="timeline" aria-label="Scenes in time order">
    {SCENE_ORDER.map((id) => (
      <button key={id} ref={scene === id ? current : null} aria-pressed={scene === id}
        title={`${SCENES[id].subtitle} · ${SCENES[id].era}`} onClick={() => visit(id)}>
        <img src={`./chapters/${id}.webp`} alt="" />
        <small aria-hidden>{number(id)}</small>
        <span>{SCENES[id].short}</span>
      </button>
    ))}
  </nav>;
}

function AnimalControls() {
  const { focus, follow, shot, behaviour, scene, setBehaviour, setShot, setFollow, setTour, setFocus, triggerAction, setPanel } = useApp();
  const [menu, open] = useState<'animal' | 'camera' | null>(null);
  const controls = useRef<HTMLDivElement>(null);
  const icon = (id: typeof focus) => id === 'gar' ? <Fish /> : id === 'turtle' ? <Turtle /> : id === 'azhdarchid' ? <Feather /> : isDinosaur(id) ? <Footprints /> : <Waves />;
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
    <button aria-expanded={menu === 'animal'} onClick={() => { setPanel(null); open(menu === 'animal' ? null : 'animal'); }}>
      {icon(focus)}{focusLabel(focus)}<ChevronDown />
    </button>
    <button aria-label="Camera" aria-expanded={menu === 'camera'} onClick={() => { setPanel(null); open(menu === 'camera' ? null : 'camera'); }}>
      <Aperture /><span>Camera</span><ChevronDown />
    </button>
    {menu === 'animal' && <div className="popover animals">
      <p className="eyebrow"><Binoculars />Follow an animal</p>
      <div className="subjects">{subjectsFor(SCENES[scene]).map((id) => (
        <button key={id} aria-pressed={focus === id && follow} onClick={() => {
          setTour(false); setFocus(id); open(null);
        }}>{icon(id)}{focusLabel(id)}{focus === id && follow && <Check />}</button>
      ))}</div>
      {isDinosaur(focus) && <>
        <p className="eyebrow">Lead animal</p>
        <div className="choices">
          {(['auto', 'walk', 'rest'] as const).map((id) => (
            <button key={id} aria-pressed={behaviour === id} onClick={() => setBehaviour(id)}>{id}</button>
          ))}
        </div>
        <button className="action" onClick={() => { triggerAction(); open(null); }}>{focus === 'anzu' ? 'Look around' : SPECIES[focus].actionLabel}<Play /></button>
      </>}
    </div>}
    {menu === 'camera' && <div className="popover">
      <p className="eyebrow">Camera</p>
      {(['portrait', 'head', 'feet', 'wide', 'aerial'] as const).map((id) => (id === 'head' || id === 'feet') && !isDinosaur(focus) ? null : (
        <button key={id} aria-pressed={follow && shot === id} onClick={() => { setShot(id); open(null); }}>
          {{ portrait: 'Close follow', head: 'Head study', feet: 'Footsteps', wide: 'Wide', aerial: 'Aerial' }[id]}{follow && shot === id && <Check />}
        </button>
      ))}
      <button aria-pressed={!follow} onClick={() => { setFollow(false); open(null); }}>Free orbit{!follow && <Check />}</button>
      <p className="small muted">Drag to orbit. Scroll or pinch to zoom. In free orbit, right-drag or use two fingers to pan.</p>
    </div>}
  </div>;
}

export function Overlay({ ready }: { ready: boolean }) {
  const { scene, focus, follow, panel, sound, tour, setPanel, setSound, setTour } = useApp();
  const config = SCENES[scene];
  const outdoor = config.kind === 'outdoor';
  const tracking = outdoor && follow && subjectsFor(config).includes(focus);
  const scientific = isFauna(focus) ? FAUNA[focus].scientific : SPECIES[focus].scientificName;
  const [hidden, hide] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [quiet, setQuiet] = useState(false);
  useEffect(() => {
    if (!tour || !ready) { setQuiet(false); return; }
    let timer: number;
    const wake = () => {
      setQuiet(false);
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setQuiet(true), 4000);
    };
    wake();
    window.addEventListener('pointermove', wake);
    window.addEventListener('pointerdown', wake);
    window.addEventListener('keydown', wake);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('pointermove', wake);
      window.removeEventListener('pointerdown', wake);
      window.removeEventListener('keydown', wake);
    };
  }, [tour, ready, scene]);
  useEffect(() => {
    const url = new URL(location.href);
    url.searchParams.set('scene', scene);
    history.replaceState(null, '', url);
  }, [scene]);
  useEffect(() => {
    const sync = () => setFullscreen(!!document.fullscreenElement);
    const key = (e: KeyboardEvent) => {
      if (e.altKey || e.ctrlKey || e.metaKey) return;
      if (e.key === 'Escape') { hide(false); setPanel(null); }
      if (e.key.toLowerCase() === 'h') hide((value) => !value);
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        stepScene(e.key === 'ArrowRight' ? 1 : -1);
      }
    };
    document.addEventListener('fullscreenchange', sync);
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('fullscreenchange', sync);
      document.removeEventListener('keydown', key);
    };
  }, [setPanel]);

  return <div className={`overlay${hidden ? ' hidden' : ''}${quiet ? ' quiet' : ''}`}>
    {ready && <TourDriver />}
    {ready && <div className="scene-fade" key={`${scene}-${focus}`} aria-hidden />}
    {hidden ? <button className="restore" title="Show controls (H)" onClick={() => hide(false)}><Eye /></button> : <>
      <header className="masthead">
        <Brand />
        <div className="chapter-nav" role="group" aria-label="Chapter navigation">
          <button title="Previous scene" onClick={() => stepScene(-1)}><ChevronLeft /></button>
          <span>Chapter <b>{number(scene)}</b><i />{String(SCENE_ORDER.length).padStart(2, '0')}</span>
          <button title="Next scene" onClick={() => stepScene(1)}><ChevronRight /></button>
        </div>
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
          <div className="caption" key={scene} aria-live="polite">
            <p className="eyebrow">{outdoor ? config.formation ?? 'Hell Creek Formation' : 'Smithsonian'}<b />{ageLabel(scene)}</p>
            <h1>{config.title}</h1>
            <p className="subtitle">{tracking ? <><span>Following</span> <i>{scientific}</i></> : config.subtitle}</p>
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
