import assets from './generated/assets.json';
import type { SpeciesId } from './species';
import { coastX, loop, riverLoop, riverX, type World } from '../world/terrain';
import type { FaunaId, FocusId } from './fauna';
import type { AmbienceProfile } from '../audio/ambience';

export type SceneId = 'coast' | 'morning' | 'forest' | 'marsh' | 'dusk' | 'impact' | 'aftermath' | 'fossil';

export interface AnimalPlacement {
  key: string;
  species: SpeciesId;
  path: [number, number][];
  /** Fraction along the path where the animal starts. */
  start: number;
  /** Seed for this individual's behaviour timing, so group members do not move in lockstep. */
  phase: number;
  /** Sideways offset from the path in metres (positive = left of travel). */
  lateral?: number;
}

/** A special-purpose rig on a closed path. */
export interface FaunaPlacement {
  key: string;
  fauna: FaunaId;
  path: [number, number][];
  start: number;
  /** Cruising speed, m/s. */
  speed: number;
  /** Swimmers: body depth below the surface; flyers: height above the water. */
  level: number;
}

/**
 * Which plant community is scattered on the terrain.
 * floodplain: open fern ground with conifer and broadleaf groves along the channel.
 * forest: closed broadleaf/conifer stand with an understory.
 * aftermath: standing dead trunks, fallen timber and a fern-dominated ground cover.
 */
export type Habitat = 'floodplain' | 'forest' | 'aftermath';

/** A claim shown in the scene panel; `basis` says how firm it is. */
export interface SceneNote {
  text: string;
  basis: 'evidence' | 'inferred' | 'debated' | 'staging';
}

export interface Reference {
  label: string;
  url: string;
}

interface SceneBase {
  title: string;
  /** Rock unit the scene is drawn from (default: Hell Creek Formation). */
  formation?: string;
  /** Short label for the timeline. */
  short: string;
  subtitle: string;
  /** Short time label for the timeline and header. */
  era: string;
  hdri: string;
  notes: SceneNote[];
  references: Reference[];
}

export interface OutdoorScene extends SceneBase {
  id: Exclude<SceneId, 'fossil'>;
  kind: 'outdoor';
  habitat: Habitat;
  /**
   * Direction towards the sun, from the HDRI's brightest pixel (see docs/prototype.md); elevation is
   * raised where needed so the ground receives enough direct light for readable shadows. Image-based
   * light is kept low because the HDRI itself contains the sun, which would otherwise fill in every shadow.
   */
  sunDirection: [number, number, number];
  sunColor: string;
  sunIntensity: number;
  environmentIntensity: number;
  /** Rotation of the sky about the vertical axis (radians), so the HDRI sun matches `sunDirection`. */
  skyRotation?: number;
  exposure: number;
  /** Linear RGB, matched to the HDRI horizon so distant terrain dissolves into the sky. */
  fogColor: [number, number, number];
  fogDensity: number;
  /** Brightness of the visible sky (lighting is set separately), e.g. to darken the sky after the impact. */
  backgroundIntensity?: number;
  /** Colour grade applied before tone mapping: a multiplier and a saturation change (-1..1). */
  grade?: { tint?: string; saturation?: number; contrast?: number };
  waterTint: string;
  /** 0..1 pale clay layer over the ground (the K–Pg boundary clay). */
  boundaryClay?: number;
  dragonflies?: boolean;
  /** Re-entering ejecta streaks and a seiche surge in the river (impact scene only). */
  impact?: boolean;
  /** Procedural soundscape levels (see audio/ambience.ts). */
  ambience: AmbienceProfile;
  /** Landscape: Hell Creek's river floodplain (default) or the seaway shore. */
  world?: World;
  /** Pterosaurs and aquatic reptiles. */
  fauna?: FaunaPlacement[];
  /** Circling birds: how many, and their height range in metres. */
  birds?: { count: number; height: [number, number] };
  /**
   * Initial camera offset (world metres) from the focus animal, or from `target` when the scene has
   * no animals. Eye level keeps the scale legible.
   */
  camera: { offset: [number, number, number]; focus?: FocusId; target?: [number, number] };
  /** Additional field guide context for scenes without non-avian dinosaurs. */
  emptyNote?: string;
  animals: AnimalPlacement[];
}

export interface FossilScene extends SceneBase {
  id: 'fossil';
  kind: 'fossil';
}

export type SceneConfig = OutdoorScene | FossilScene;

const herdPath = riverLoop(-70, 50, 30, 62);
const innerHerdPath = riverLoop(-70, 50, 43, 53);
const rexPath = riverLoop(-120, 80, 25, 48, 18);
// Follow the low shelf, wading out onto the bank as the channel narrows.
const ford = riverLoop(-70, 50, 27, 62).map(([x, z], i): [number, number] =>
  i < 9 ? [riverX(z) + 22.1 + 0.0018 * (z + 35) ** 2, z] : [x, z]);
const farHerdPath = riverLoop(60, 160, -40, -70);
/** A loop through the forest stand east of the channel (see FOREST_CENTRE in world/terrain.ts). */
const forestRexPath = loop(118, -118, 46, 34, 16, 5);
const forestHerdPath = loop(130, -60, 24, 16, 12, 3);

// Pterosaur loops (flight height is set per placement) and swimming loops inside the channel.
const soarMorning = loop(-10, -20, 110, 80, 12, 10);
const soarDusk = loop(-60, 0, 120, 90, 12, 10);
const soarForest = loop(118, -110, 120, 90, 12, 10);
const riverSwimA = riverLoop(-110, 40, -5, 5, 16);
const riverSwimB = riverLoop(-30, 130, -6, 4, 16);
const shallows = riverLoop(-95, -20, 13, 17, 18);
const backwater = riverLoop(-85, -32, 7, 11, 18);
const seaSwimA = loop(coastX(0) - 110, -20, 70, 45, 14, 6);
const seaSwimB = loop(coastX(60) - 160, 60, 90, 60, 14, 8);
const soarCoast = loop(coastX(0) - 20, 0, 140, 100, 12, 12);

const references = {
  anzu: { label: 'Lamanna et al. 2014, A new large-bodied oviraptorosaurian theropod dinosaur from the latest Cretaceous of western North America (PLOS ONE)', url: 'https://doi.org/10.1371/journal.pone.0092022' },
  gar: { label: 'Comparative taphonomy of two Hell Creek microvertebrate accumulations, eastern Montana', url: 'https://www.jstor.org/stable/27670509' },
  turtle: { label: 'Lyson & Joyce 2010, A new baenid turtle from the Hell Creek Formation of North Dakota', url: 'https://doi.org/10.1080/02724631003618389' },
  hellCreekFlora: { label: 'Johnson 2002, Megaflora of the Hell Creek and lower Fort Union Formations (GSA Special Paper 361)', url: 'https://doi.org/10.1130/0-8137-2361-2.329' },
  wilfJohnson: { label: 'Wilf & Johnson 2004, Land plant extinction at the end of the Cretaceous: the North Dakota megafloral record (Paleobiology)', url: 'https://doi.org/10.1666/0094-8373(2004)030%3C0347:LPEATE%3E2.0.CO;2' },
  fastovsky: { label: 'Fastovsky & Bercovici 2016, The Hell Creek Formation and its contribution to the Cretaceous–Paleogene extinction: a short primer (Cretaceous Research)', url: 'https://doi.org/10.1016/j.cretres.2015.07.007' },
  rexGait: { label: 'van Bijlert et al. 2021, Natural frequency method: estimating the preferred walking speed of Tyrannosaurus rex (R. Soc. Open Sci.)', url: 'https://doi.org/10.1098/rsos.201441' },
  tanis: { label: 'DePalma et al. 2019, A seismically induced onshore surge deposit at the KPg boundary, North Dakota (PNAS)', url: 'https://doi.org/10.1073/pnas.1817407116' },
  spring: { label: 'During et al. 2022, The Mesozoic terminated in boreal spring (Nature)', url: 'https://doi.org/10.1038/s41586-022-04446-1' },
  chicxulub: { label: 'Schulte et al. 2010, The Chicxulub asteroid impact and mass extinction at the Cretaceous-Paleogene boundary (Science)', url: 'https://doi.org/10.1126/science.1177265' },
  age: { label: 'Sprain et al. 2018, Calibration of chron C29r: geochronologic constraints from the Hell Creek region (GSA Bulletin)', url: 'https://doi.org/10.1130/B31890.1' },
  ferns: { label: 'Tschudy et al. 1984, Disruption of the terrestrial plant ecosystem at the Cretaceous-Tertiary boundary (Science)', url: 'https://doi.org/10.1126/science.225.4666.1030' },
  lastTrike: { label: 'Lyson et al. 2011, Dinosaur extinction: closing the “3 m gap” (Biology Letters)', url: 'https://doi.org/10.1098/rsbl.2011.0470' },
  fires: { label: 'Belcher et al. 2009, Geochemical evidence for combustion of hydrocarbons during the K-T impact event (PNAS)', url: 'https://doi.org/10.1073/pnas.0813117106' },
  darkness: { label: 'Bardeen et al. 2017, On transient climate change at the Cretaceous-Paleogene boundary due to atmospheric soot injections (PNAS)', url: 'https://doi.org/10.1073/pnas.1708980114' },
  pearson: { label: 'Pearson et al. 2002, Vertebrate biostratigraphy of the Hell Creek Formation (GSA Special Paper 361)', url: 'https://doi.org/10.1130/0-8137-2361-2.145' },
  infernodrakon: { label: 'Thomas et al. 2024, Infernodrakon hastacollis, a new azhdarchid pterosaur from the Hell Creek Formation (J. Vertebrate Paleontology)', url: 'https://doi.org/10.1080/02724634.2024.2442476' },
  foxHillsMosasaur: { label: 'Harrell & Martin 2014, A mosasaur from the Maastrichtian Fox Hills Formation of the northern Western Interior Seaway (Netherlands J. Geosciences)', url: 'https://doi.org/10.1017/njg.2014.27' },
} satisfies Record<string, Reference>;

const riverFauna: SceneNote[] = [
  {
    basis: 'staging',
    text: 'Dragonfly-like insects and patches of horsetails suggest life around wet ground. Their exact species, abundance and flight paths are not known for this spot.',
  },
  {
    basis: 'evidence',
    text: 'Hell Creek river deposits preserve fish scales and the remains of freshwater reptiles, including the long-snouted Champsosaurus, crocodilians such as Brachychampsa and turtles.',
  },
  {
    basis: 'evidence',
    text: 'Pterosaurs are rare in Hell Creek rocks. Infernodrakon, a medium-sized azhdarchid, is known from one neck vertebra. Pterosaurs are flying reptiles, not dinosaurs.',
  },
  {
    basis: 'staging',
    text: 'The pterosaur model is a Quetzalcoatlus-like stand-in at a 5 m wingspan, and the crocodilian is a modern alligator model. Swimming and flight are animated procedurally.',
  },
];

const hellCreekSetting: SceneNote[] = [
  {
    basis: 'evidence',
    text: 'Hell Creek was a warm, humid coastal lowland of meandering rivers, west of the shrinking Western Interior Seaway. Its rocks are river sands and floodplain muds, not boulder fields.',
  },
  {
    basis: 'evidence',
    text: 'Flowering plants (angiosperms) made up most of the fossil leaf species; conifers related to the swamp cypress and ferns also grew. There were no grasslands, so there is no grass here.',
  },
  {
    basis: 'staging',
    text: 'The plants are modern stand-ins: bald cypress for taxodiaceous conifers, jacaranda and other broadleaves for the angiosperm trees, and modern ferns. Species, leaf shapes and colours differ from the real flora. The birds are generic silhouettes: Hell Creek birds, both enantiornithines and early relatives of modern birds, are known mostly from fragments.',
  },
];

export const SCENES: Record<SceneId, SceneConfig> = {
  coast: {
    id: 'coast',
    kind: 'outdoor',
    habitat: 'floodplain',
    world: 'coast',
    title: 'The Inland Sea',
    short: 'Coast',
    subtitle: 'Mosasaurs off the shore of the Western Interior Seaway',
    era: 'Maastrichtian · c. 68 Ma',
    hdri: assets.hdri.kloofendal_48d_partly_cloudy_puresky.url,
    sunDirection: [0.55, 0.74, 0.38],
    sunColor: '#fff3e0',
    sunIntensity: 5.6,
    environmentIntensity: 0.5,
    exposure: 1.0,
    fogColor: [0.55, 0.66, 0.8],
    fogDensity: 0.0012,
    waterTint: '#2a4a52',
    ambience: { wind: 0.8, river: 1, insects: 0.15, rumble: 0 },
    birds: { count: 8, height: [15, 40] },
    camera: { offset: [16, 3.5, 10], focus: 'mosasaur' },
    formation: 'Fox Hills Formation',
    emptyNote: 'Neither mosasaurs nor pterosaurs were dinosaurs. They belonged to separate groups of reptiles.',
    animals: [],
    fauna: [
      { key: 'mosasaur-a', fauna: 'mosasaur', path: seaSwimA, start: 0, speed: 2.2, level: 0.45 },
      { key: 'mosasaur-b', fauna: 'mosasaur', path: seaSwimB, start: 0.5, speed: 1.8, level: 0.6 },
      { key: 'azhdarchid-a', fauna: 'azhdarchid', path: soarCoast, start: 0.2, speed: 11, level: 30 },
      { key: 'azhdarchid-b', fauna: 'azhdarchid', path: soarCoast, start: 0.7, speed: 12, level: 42 },
    ],
    notes: [
      {
        basis: 'evidence',
        text: 'The Fox Hills Formation, the shoreline and shallow-sea sands that underlie and interfinger with the Hell Creek Formation, records the Western Interior Seaway retreating east across the Dakotas.',
      },
      {
        basis: 'evidence',
        text: 'A Mosasaurus hoffmannii skull from the Fox Hills Formation of South Dakota, dated to 68.3–67.6 Ma, is the northernmost record of the species in the seaway. Mosasaurs were marine lizards, not dinosaurs, and died out at the end of the Cretaceous.',
      },
      {
        basis: 'staging',
        text: 'The mosasaur model is a Tylosaurus sculpt used as a stand-in, so its skull is longer and narrower than Mosasaurus. It is shown at 12 m; estimates for M. hoffmannii range up to about 17 m.',
      },
      {
        basis: 'staging',
        text: 'The azhdarchid pterosaurs stand for the Hell Creek form (Infernodrakon), placed on the coast here. Whether azhdarchids foraged mainly inland or along coasts is debated.',
      },
      {
        basis: 'staging',
        text: 'The coastline, beach and plants are illustrative; no dinosaurs are shown on the shore.',
      },
    ],
    references: [references.foxHillsMosasaur, references.infernodrakon],
  },
  morning: {
    id: 'morning',
    kind: 'outdoor',
    habitat: 'floodplain',
    title: 'Morning Floodplain',
    birds: { count: 10, height: [22, 55] },
    ambience: { wind: 0.5, river: 0.6, insects: 0.5, rumble: 0 },
    short: 'Floodplain',
    subtitle: 'A group of Triceratops on the river floodplain',
    era: 'Late Maastrichtian · c. 66.1 Ma',
    hdri: assets.hdri.citrus_orchard_puresky.url,
    sunDirection: [-0.56, 0.42, 0.86],
    sunColor: '#ffe2bd',
    sunIntensity: 6.5,
    environmentIntensity: 0.42,
    exposure: 1.0,
    fogColor: [0.78, 0.69, 0.54],
    fogDensity: 0.0036,
    waterTint: '#3a3a2c',
    dragonflies: true,
    camera: { offset: [-12, 2.6, 5], focus: 'triceratops' },
    fauna: [
      { key: 'champso-a', fauna: 'champsosaurus', path: riverSwimA, start: 0.1, speed: 0.9, level: 0.03 },
      { key: 'turtle', fauna: 'turtle', path: shallows, start: 0.27, speed: 0.32, level: 0.038 },
      { key: 'gar', fauna: 'gar', path: backwater, start: 0.22, speed: 0.46, level: 0.04 },
      { key: 'champso-b', fauna: 'champsosaurus', path: riverSwimA, start: 0.55, speed: 0.8, level: 0.03 },
      { key: 'gator', fauna: 'alligator', path: riverSwimB, start: 0.3, speed: 0.6, level: 0.1 },
      { key: 'azhdarchid', fauna: 'azhdarchid', path: soarMorning, start: 0, speed: 11, level: 38 },
    ],
    animals: [
      { key: 'trike-a', species: 'triceratops', path: ford, start: 0.046, phase: 0 },
      { key: 'trike-b', species: 'triceratops', path: herdPath, start: 0.01, phase: 7, lateral: 2.5 },
      { key: 'trike-c', species: 'triceratops', path: herdPath, start: 0.12, phase: 13, lateral: 0 },
      { key: 'trike-d', species: 'triceratops', path: innerHerdPath, start: 0.022, phase: 19 },
      { key: 'trike-e', species: 'triceratops', path: innerHerdPath, start: 0.096, phase: 23, lateral: -2.1 },
      { key: 'rex-far', species: 'trex', path: farHerdPath, start: 0.3, phase: 4 },
    ],
    notes: [
      ...hellCreekSetting,
      ...riverFauna,
      {
        basis: 'staging',
        text: 'Most Triceratops are found as isolated skeletons. Showing five together is a staging choice, not a claim that they lived in herds.',
      },
    ],
    references: [references.gar, references.turtle, references.pearson, references.infernodrakon, references.hellCreekFlora, references.fastovsky],
  },
  forest: {
    id: 'forest',
    kind: 'outdoor',
    habitat: 'forest',
    title: 'Midday Forest',
    birds: { count: 6, height: [32, 60] },
    ambience: { wind: 0.35, river: 0.15, insects: 0.8, rumble: 0 },
    short: 'Forest',
    subtitle: 'Tyrannosaurus moving through a broadleaf and conifer stand',
    era: 'Late Maastrichtian · c. 66.1 Ma',
    hdri: assets.hdri.kloofendal_48d_partly_cloudy_puresky.url,
    sunDirection: [-0.45, 0.74, 0.55],
    sunColor: '#fff3e0',
    sunIntensity: 5.2,
    environmentIntensity: 0.5,
    exposure: 0.95,
    fogColor: [0.5, 0.6, 0.66],
    fogDensity: 0.0028,
    waterTint: '#33352a',
    dragonflies: true,
    camera: { offset: [-20, 2.4, 12], focus: 'trex' },
    fauna: [{ key: 'azhdarchid', fauna: 'azhdarchid', path: soarForest, start: 0.4, speed: 11, level: 48 }],
    animals: [
      { key: 'rex', species: 'trex', path: forestRexPath, start: 0.0, phase: 2 },
      { key: 'trike-a', species: 'triceratops', path: forestHerdPath, start: 0.2, phase: 5 },
    ],
    notes: [
      ...hellCreekSetting,
      ...riverFauna,
      {
        basis: 'evidence',
        text: 'Fossil leaf sites show forests on the better-drained parts of the floodplain and along channels. Canopy height and density here are estimates.',
      },
      {
        basis: 'inferred',
        text: 'The walking speed of the Tyrannosaurus (about 1.5 m/s) follows a biomechanical estimate of its preferred walking speed, about 1.3 m/s, from the natural frequency of its tail.',
      },
    ],
    references: [references.pearson, references.infernodrakon, references.hellCreekFlora, references.rexGait],
  },
  marsh: {
    id: 'marsh',
    kind: 'outdoor',
    habitat: 'floodplain',
    title: 'Horsetail Marsh',
    short: 'Marsh',
    subtitle: 'Anzu at the muddy edge of a quiet river bend',
    era: 'Late Maastrichtian · c. 66.1 Ma',
    hdri: assets.hdri.qwantani_late_afternoon_puresky.url,
    sunDirection: [0.69, 0.46, -0.56],
    sunColor: '#ffe0ad',
    sunIntensity: 4.8,
    environmentIntensity: 0.54,
    exposure: 1.04,
    fogColor: [0.56, 0.57, 0.47],
    fogDensity: 0.009,
    waterTint: '#344039',
    birds: { count: 7, height: [12, 24] },
    dragonflies: true,
    ambience: { wind: 0.24, river: 0.44, insects: 0.93, rumble: 0 },
    camera: { offset: [5, 1.6, -2], focus: 'anzu' },
    animals: [{ key: 'trike', species: 'triceratops', path: farHerdPath, start: 0, phase: 6 }],
    fauna: [
      { key: 'anzu', fauna: 'anzu', start: 0, speed: 0.93, level: 0,
        path: [[26, -56], [24, -49], [22, -40], [24, -30], [27, -23], [33, -21], [38, -28],
          [39, -44], [36, -58], [31, -62]].map(([d, z]) => [riverX(z) + d, z]) },
      { key: 'turtle', fauna: 'turtle', path: shallows, start: 0.29, speed: 0.24, level: 0.034 },
      { key: 'gar', fauna: 'gar', path: backwater, start: 0.37, speed: 0.41, level: 0.04 },
      { key: 'champso', fauna: 'champsosaurus', path: riverSwimA, start: 0.21, speed: 0.7, level: 0.03 },
    ],
    notes: [
      { basis: 'evidence', text: 'The first Anzu skeletons described from South Dakota lay in fine floodplain mud. A coal seam above one site suggests a swamp nearby.' },
      { basis: 'inferred', text: 'Feathered relatives suggest a covering of plumage. No Anzu fossil records this colour pattern or the shape of this tail fan.' },
      { basis: 'staging', text: 'This bend, the horsetail beds and the animals sharing the bank are an imagined moment, not a mapped fossil locality.' },
      ...hellCreekSetting,
    ],
    references: [references.anzu, references.gar, references.turtle, references.pearson, references.hellCreekFlora],
  },
  dusk: {
    id: 'dusk',
    kind: 'outdoor',
    habitat: 'floodplain',
    title: 'River at Dusk',
    birds: { count: 8, height: [18, 45] },
    ambience: { wind: 0.4, river: 0.7, insects: 1, rumble: 0 },
    short: 'Dusk',
    subtitle: 'Tyrannosaurus patrolling the channel bank',
    era: 'Late Maastrichtian · c. 66.1 Ma',
    hdri: assets.hdri.belfast_sunset_puresky.url,
    sunDirection: [0.79, 0.27, 0.6],
    sunColor: '#ff9a55',
    sunIntensity: 5.5,
    environmentIntensity: 0.36,
    exposure: 0.9,
    fogColor: [0.6, 0.45, 0.38],
    fogDensity: 0.0019,
    waterTint: '#352f26',
    dragonflies: true,
    camera: { offset: [15, 2.0, -20], focus: 'trex' },
    fauna: [
      { key: 'champso', fauna: 'champsosaurus', path: riverSwimB, start: 0.2, speed: 0.8, level: 0.03 },
      { key: 'gator-a', fauna: 'alligator', path: riverSwimA, start: 0.4, speed: 0.6, level: 0.1 },
      { key: 'turtle', fauna: 'turtle', path: shallows, start: 0.78, speed: 0.26, level: 0.035 },
      { key: 'gar', fauna: 'gar', path: backwater, start: 0.69, speed: 0.38, level: 0.04 },
      { key: 'gator-b', fauna: 'alligator', path: riverSwimB, start: 0.7, speed: 0.5, level: 0.1 },
      { key: 'azhdarchid', fauna: 'azhdarchid', path: soarDusk, start: 0.6, speed: 10, level: 32 },
    ],
    animals: [
      { key: 'rex', species: 'trex', path: rexPath, start: 0.05, phase: 0 },
      { key: 'trike-far-a', species: 'triceratops', path: farHerdPath, start: 0.1, phase: 3, lateral: -2 },
      { key: 'trike-far-b', species: 'triceratops', path: farHerdPath, start: 0.16, phase: 9, lateral: 2 },
    ],
    notes: [
      ...hellCreekSetting,
      ...riverFauna,
      {
        basis: 'evidence',
        text: 'Tyrannosaurus and Triceratops are the two most common large dinosaurs in Hell Creek rocks, and Triceratops bones with healed tyrannosaur bite marks show the two met.',
      },
    ],
    references: [references.gar, references.turtle, references.pearson, references.infernodrakon, references.hellCreekFlora, references.fastovsky],
  },
  impact: {
    id: 'impact',
    kind: 'outdoor',
    habitat: 'floodplain',
    title: 'The Impact',
    ambience: { wind: 0.6, river: 0.7, insects: 0, rumble: 1 },
    short: 'Impact',
    subtitle: 'Ejecta from Chicxulub, about 3,000 km away, re-entering over Hell Creek',
    era: 'K–Pg boundary · 66.0 Ma',
    hdri: assets.hdri.qwantani_late_afternoon_puresky.url,
    sunDirection: [0.76, 0.4, 0.56],
    sunColor: '#ffc690',
    sunIntensity: 4.2,
    environmentIntensity: 0.3,
    exposure: 0.92,
    fogColor: [0.6, 0.4, 0.3],
    fogDensity: 0.0034,
    backgroundIntensity: 0.85,
    grade: { tint: '#ffd2b0', saturation: -0.05 },
    waterTint: '#3b3428',
    impact: true,
    camera: { offset: [-12, 1.6, 16], focus: 'triceratops' },
    animals: [
      { key: 'trike-a', species: 'triceratops', path: herdPath, start: 0.3, phase: 2, lateral: -2 },
      { key: 'trike-b', species: 'triceratops', path: herdPath, start: 0.25, phase: 11, lateral: 2 },
      { key: 'rex-far', species: 'trex', path: farHerdPath, start: 0.5, phase: 6 },
    ],
    notes: [
      {
        basis: 'evidence',
        text: 'About 66.0 million years ago an asteroid roughly 10 km across struck the Yucatán Peninsula, forming the Chicxulub crater. Its ejecta layer, rich in iridium and shocked quartz, marks the end of the Cretaceous worldwide, including in the Hell Creek area.',
      },
      {
        basis: 'evidence',
        text: 'Non-avian dinosaurs persist in Hell Creek rocks up to the boundary: a Triceratops horn was found about 13 cm below the boundary clay in Montana.',
      },
      {
        basis: 'debated',
        text: 'At the Tanis site in the Hell Creek Formation of North Dakota, glassy impact spherules fell into a river surge deposit. Its excavators interpret the surge as a seismic seiche that began within an hour of the impact. Several of the site’s other claims remain disputed.',
      },
      {
        basis: 'evidence',
        text: 'Growth lines in fish bones from Tanis indicate the impact happened in the northern spring.',
      },
      {
        basis: 'debated',
        text: 'How hot the sky became as ejecta re-entered, and whether that ignited widespread fires, is still debated. The fireball is an imagined fragment breaking up in the atmosphere, not a view of the distant crater or a local strike.',
      },
      {
        basis: 'staging',
        text: 'Time is compressed. The streak density, the river surge and the direction of the incoming ejecta (from the south-south-east, towards Chicxulub) are illustrative.',
      },
    ],
    references: [references.chicxulub, references.age, references.tanis, references.spring, references.lastTrike, references.fires],
  },
  aftermath: {
    id: 'aftermath',
    kind: 'outdoor',
    habitat: 'aftermath',
    title: 'After the Impact',
    birds: { count: 4, height: [20, 40] },
    ambience: { wind: 0.9, river: 0.5, insects: 0.08, rumble: 0 },
    short: 'Aftermath',
    subtitle: 'A dim, fern-covered floodplain without non-avian dinosaurs',
    era: 'Earliest Paleocene · just after 66.0 Ma',
    hdri: assets.hdri.wasteland_clouds_puresky.url,
    sunDirection: [0.8, 0.35, 0.58],
    sunColor: '#c9c3b8',
    sunIntensity: 1.6,
    environmentIntensity: 0.55,
    exposure: 0.85,
    fogColor: [0.36, 0.36, 0.35],
    fogDensity: 0.007,
    backgroundIntensity: 0.55,
    grade: { tint: '#e6e4df', saturation: -0.38 },
    waterTint: '#33322c',
    boundaryClay: 0.5,
    camera: { offset: [20, 2.4, 12], target: [riverX(0) + 22, -8] },
    emptyNote: 'Non-avian dinosaurs do not occur above the boundary clay. Champsosaurs and crocodilians survived.',
    // Champsosaurs and crocodilians survived; pterosaurs did not.
    fauna: [
      { key: 'champso-a', fauna: 'champsosaurus', path: riverSwimA, start: 0.3, speed: 0.8, level: 0.03 },
      { key: 'champso-b', fauna: 'champsosaurus', path: riverSwimB, start: 0.1, speed: 0.7, level: 0.03 },
      { key: 'gator', fauna: 'alligator', path: riverSwimA, start: 0.8, speed: 0.5, level: 0.1 },
    ],
    animals: [],
    notes: [
      {
        basis: 'evidence',
        text: 'Pollen and spore records across the boundary in the Western Interior show a “fern spike”: just above the boundary clay, fern spores briefly dominate while flowering-plant pollen nearly disappears. Ferns recolonised the disturbed ground first.',
      },
      {
        basis: 'evidence',
        text: 'Fossil leaves from the Williston Basin, which includes Hell Creek, suggest that roughly 57% of the plant species did not survive.',
      },
      {
        basis: 'evidence',
        text: 'No non-avian dinosaur fossils occur above the boundary. Birds, mammals, crocodilians, champsosaurs, turtles and fish survived; pterosaurs and mosasaurs did not.',
      },
      {
        basis: 'inferred',
        text: 'Soot, dust and sulfate aerosols probably dimmed sunlight for months to years. How dark it became, and for how long, varies between models.',
      },
      {
        basis: 'staging',
        text: 'The dead trunks, the pale clay layer on the ground and the overcast sky are illustrative. The few circling birds stand for the dinosaur lineage that survived; they are generic silhouettes. A real fern spike is identified from microscopic spores in the rock, not from a scene like this.',
      },
    ],
    references: [references.ferns, references.wilfJohnson, references.darkness, references.fastovsky],
  },
  fossil: {
    id: 'fossil',
    kind: 'fossil',
    title: 'Fossil Hall',
    short: 'Fossils',
    subtitle: 'Smithsonian 3D scan of a mounted T. rex over Triceratops',
    era: 'Today',
    hdri: assets.hdri.studio_small_09.url,
    notes: [
      {
        basis: 'evidence',
        text: 'Photogrammetry of the Smithsonian’s mounted Tyrannosaurus rex, a single individual excavated in Montana from 1988. The Triceratops is a digital composite scaled from several specimens.',
      },
    ],
    references: [],
  },
};

export const SCENE_ORDER: SceneId[] = ['coast', 'morning', 'forest', 'marsh', 'dusk', 'impact', 'aftermath', 'fossil'];

export function subjectsFor(scene: SceneConfig): FocusId[] {
  if (scene.kind !== 'outdoor') return [];
  return [...new Set<FocusId>([...scene.animals.map((a) => a.species), ...(scene.fauna ?? []).map((f) => f.fauna)])];
}

/** Who the camera follows on entering a scene: the configured animal, else the first one present. */
export function defaultFocus(id: SceneId): FocusId | undefined {
  const scene = SCENES[id];
  if (scene.kind !== 'outdoor') return undefined;
  return scene.camera.focus ?? scene.animals[0]?.species ?? scene.fauna?.[0]?.fauna;
}
