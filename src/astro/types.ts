export type BodyId =
  | 'Sun' | 'Moon' | 'Mercury' | 'Venus' | 'Mars' | 'Jupiter' | 'Saturn' | 'Uranus' | 'Neptune' | 'Pluto'
  | 'NorthNode' | 'SouthNode' | 'Lilith' | 'ASC' | 'MC' | 'DC' | 'IC';

export type HouseSystem = 'placidus' | 'whole' | 'equal' | 'porphyry';
export type DecanSystem = 'chaldean' | 'triplicity';
export type OrbMode = 'tight' | 'standard' | 'wide';
export type DetailMode = 'simple' | 'aspects';

export type AspectId =
  | 'conjunction' | 'opposition' | 'trine' | 'square' | 'sextile'
  | 'quincunx' | 'semisextile' | 'semisquare' | 'sesquiquadrate' | 'quintile';

/** What the user typed, plus the resolved UTC instant. */
export interface ChartInput {
  date: string; // YYYY-MM-DD local
  time: string; // HH:mm local
  place: string;
  lat: number;
  lon: number; // east positive
  tz: string; // IANA
  utc: string; // ISO instant
}

export interface SavedChart {
  id: string;
  name: string;
  input: ChartInput;
  createdAt: string;
  /** the birth time is known exactly (a recorded time), so readings needn't hedge for an uncertain one */
  exactTime?: boolean;
}

export interface Point {
  id: BodyId;
  lon: number;
  retro: boolean;
  /** daily motion in degrees (0 for points with no meaningful motion, e.g. a midpoint composite) */
  speed?: number;
  house: number; // 1-12
}

export interface ComputedChart {
  points: Point[];
  cusps: number[];
  asc: number;
  mc: number;
  houseSystem: HouseSystem; // actually used (Placidus can fall back)
}

export interface Aspect {
  id: string;
  type: AspectId;
  a: BodyId;
  b: BodyId;
  orb: number; // degrees from exact
  /** for synastry: a belongs to chart A, b to chart B */
  cross?: boolean;
  /** which end sets the terms: the slower planet acts on the faster one; null = mutual (same planet in synastry) */
  acts?: 'a' | 'b' | null;
  /** applying (still building) / separating (past exact); null when it can't be told (angles, composites, two natal charts) */
  applying?: boolean | null;
  /** synastry: the contact only exists because both charts share a planet position (see lib/echo) */
  echo?: import('../lib/echo').Echo;
}

export interface Settings {
  planets: Record<BodyId, boolean>;
  aspects: Record<AspectId, boolean>;
  showDecans: boolean;
  showDegrees: boolean;
  /** Privacy mode: no degrees anywhere, no birth details on screen; orbs only in synastry/transits. */
  privacy: boolean;
  /** element/modality balance: weighted (Sun, Moon, Ascendant count more) or a plain count */
  balance: 'weighted' | 'basic';
  /** brighten what matters on the wheel: nothing, by weight (personal points, tight orbs) or by rarity. Drawing only: it never changes what counts. */
  intensity: 'none' | 'weights' | 'rarity' | 'both';
  /** what counts, by strength: every aspect, all but the weakest third, or only the strongest quarter (ranked by weight) */
  strengthCut: 'all' | 'hideWeak' | 'strongest';
  /** points whose aspects chatbot readings weigh like a planet's: Lilith, the AC–DC axis, the MC–IC axis, the nodes */
  weighLikePlanets: { Lilith: boolean; ASC: boolean; MC: boolean; NorthNode: boolean };
  /** which contacts count: all, those touching a personal point (Sun–Mars or an angle), or only those between personal points */
  aspectPlanets: 'all' | 'touches' | 'personal';
  /** synastry echoes: contacts that repeat one person's own aspect because both share a planet position */
  echoes: 'show' | 'dim' | 'hide';
  /** how close (degrees) the two copies of a planet must be to count as shared */
  echoOrb: number;
  /** aspects to each axis at all (AC–DC, MC–IC, the nodes); hidden ends draw nothing either way */
  aspectsToAcAxis: boolean;
  aspectsToMcAxis: boolean;
  aspectsToNodes: boolean;
  /** count aspects to Black Moon Lilith (it can stay on the wheel for its sign and house without them) */
  aspectsToLilith: boolean;
  /** draw an aspect to both ends of an axis (true), or once, to the end that reads best (false) */
  mirrors: boolean;
  /** the preset last loaded or saved, so the drawer can show it, and mark it * once settings drift from it */
  lastPreset: string | null;
  /** with mirrors off and both ends shown: which end each axis's lines go to ('auto': a conjunction to the end it sits on, else AC / MC / North Node) */
  axisEnds: { ASC: 'auto' | 'ASC' | 'DC'; MC: 'auto' | 'MC' | 'IC'; NorthNode: 'auto' | 'NorthNode' | 'SouthNode' };
  /** pattern detection: whether the angles, and the nodes and Lilith, may form patterns */
  patternAngles: boolean;
  patternPoints: boolean;
  /** also look for the shapes built from minor aspects (Thor's Hammer, Boomerang) */
  patternMinors: boolean;
  /** repeated contacts (synastry): how close an aspect must be to count, and how many make a thread */
  stackOrb: number;
  stackMin: number;
  /** let minor aspects within 1° count towards repeated contacts */
  stackMinors: boolean;
  orbMode: OrbMode;
  decanSystem: DecanSystem;
  houseSystem: HouseSystem;
  detail: DetailMode;
}

/** A named set of settings the user can save and reapply. Privacy mode is never part of one. */
export interface SettingsPreset {
  id: string;
  name: string;
  createdAt: string;
  settings: Partial<Settings>;
}
