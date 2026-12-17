import { create } from 'zustand';
import type { Object3D, Vector3 } from 'three';
import { defaultFocus, SCENES, type SceneId } from './data/scenes';
import type { FocusId } from './data/fauna';
import type { SpeciesId } from './data/species';

export type Behaviour = 'auto' | 'walk' | 'rest';
export type Quality = 'high' | 'low';
export type Shot = 'portrait' | 'head' | 'feet' | 'wide' | 'aerial';

interface AppState {
  scene: SceneId;
  focus: FocusId;
  follow: boolean;
  shot: Shot;
  shotNonce: number;
  setShot: (shot: Shot) => void;
  behaviour: Behaviour;
  /** Incremented to request the focused species' one-shot action (roar / look up). */
  actionNonce: number;
  panel: 'species' | 'scene' | 'credits' | null;
  /** 'low' reduces ground cover and skips planar reflections and AO. */
  quality: Quality;
  /** Procedural ambience; off until the user turns it on (browsers need a gesture to start audio). */
  sound: boolean;
  setSound: (sound: boolean) => void;
  /** Guided tour: slow orbit, focus changes and scene advance until the user takes the camera. */
  tour: boolean;
  setTour: (tour: boolean) => void;
  setQuality: (quality: Quality) => void;
  setScene: (scene: SceneId, focus?: FocusId) => void;
  setFocus: (focus: FocusId) => void;
  setFollow: (follow: boolean) => void;
  setBehaviour: (behaviour: Behaviour) => void;
  triggerAction: () => void;
  setPanel: (panel: AppState['panel']) => void;
}

const params = new URLSearchParams(location.search);

const hasConfiguredFocus = (id: SceneId) => {
  const scene = SCENES[id];
  return scene.kind === 'outdoor' && scene.camera.focus !== undefined;
};
/** `?scene=<id>` opens a scene directly. */
const initialScene = (params.get('scene') ?? 'morning') as SceneId;
const startScene = Object.hasOwn(SCENES, initialScene) ? initialScene : 'morning';

export const useApp = create<AppState>((set) => ({
  scene: startScene,
  focus: defaultFocus(startScene) ?? 'triceratops',
  follow: hasConfiguredFocus(startScene),
  shot: 'portrait',
  shotNonce: 0,
  setShot: (shot) => set((s) => ({ shot, shotNonce: s.shotNonce + 1, follow: true, tour: false })),
  behaviour: 'auto',
  actionNonce: 0,
  panel: null,
  quality: params.get('quality') === 'low' || (!params.has('quality') && matchMedia('(pointer: coarse)').matches) ? 'low' : 'high',
  setQuality: (quality) => set({ quality }),
  sound: false,
  setSound: (sound) => set({ sound }),
  tour: false,
  setTour: (tour) => set(tour ? { tour, follow: true, shot: 'portrait', behaviour: 'auto', panel: null } : { tour }),
  setScene: (scene, focus) =>
    set((s) => ({
      scene,
      focus: focus ?? s.focus,
      actionNonce: 0,
      shot: 'portrait',
      behaviour: 'auto',
      // Scenes framed on a landscape (no configured focus) start with the camera free.
      follow: hasConfiguredFocus(scene),
      // Without animals there is no species panel: outdoor scenes show the scene notes instead,
      // and the fossil scan stays unobstructed.
      panel: s.panel === 'species' && !focus ? (SCENES[scene].kind === 'outdoor' ? 'scene' : null) : s.panel,
    })),
  setFocus: (focus) => set((s) => ({ focus, follow: true, behaviour: 'auto', shot: s.shot === 'head' || s.shot === 'feet' ? 'portrait' : s.shot })),
  setFollow: (follow) => set({ follow, tour: false }),
  setBehaviour: (behaviour) => set({ behaviour, tour: false }),
  triggerAction: () => set((s) => ({ actionNonce: s.actionNonce + 1, tour: false })),
  setPanel: (panel) => set({ panel }),
}));

/**
 * The first animal of each species in the current scene registers its root here so the
 * camera rig can follow it without threading refs through React state on every frame.
 */
export const leaders = new Map<FocusId, Object3D>();
export const heads = new Map<FocusId, Object3D>();

/** Live position and heading of every animal, for spacing, looking at each other and alarm responses. */
export interface Agent {
  species: SpeciesId | 'anzu';
  feet: Vector3[];
  landings: Vector3[];
  position: Vector3;
  /** Heading in radians; forward is (sin, 0, cos). */
  heading: number;
}
export const agents = new Map<string, Agent>();
