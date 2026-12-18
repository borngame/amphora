import type { Settings } from '../astro/types';
import { DEFAULTS } from './defaults';
import { POINTS } from '../data/meanings';
import { ASPECT_INFO } from '../data/meanings';

/** A preset that ships with the app: always there, can be loaded or exported, never changed or deleted. */
export interface BuiltInPreset { id: string; name: string; description: string; settings: Settings }

const allAspects = Object.fromEntries(Object.keys(DEFAULTS.aspects).map((k) => [k, true])) as Settings['aspects'];
const allPoints = Object.fromEntries(Object.keys(DEFAULTS.planets).map((k) => [k, true])) as Settings['planets'];

export const BUILT_IN: BuiltInPreset[] = [
  {
    id: 'builtin-balanced', name: 'Balanced',
    description: 'The app\u2019s standard settings: every aspect, standard orbs, echoes dimmed. Use it to reset everything.',
    settings: DEFAULTS,
  },
  {
    id: 'builtin-tighter', name: 'Tighter',
    description: 'Standard orbs, but only aspects touching a personal point (Sun to Mars, or an angle), and synastry echoes hidden.',
    settings: { ...DEFAULTS, aspectPlanets: 'touches', echoes: 'hide' },
  },
  {
    id: 'builtin-very-tight', name: 'Very tight',
    description: 'Only the contacts that matter most: tight orbs, personal points only, echoes hidden, minor aspects off, and the weakest third of the aspects left out.',
    settings: {
      ...DEFAULTS, aspectPlanets: 'touches', echoes: 'hide', orbMode: 'tight', intensity: 'both', strengthCut: 'hideWeak',
      aspects: Object.fromEntries(Object.entries(DEFAULTS.aspects).map(([k]) => [k, ['conjunction', 'opposition', 'trine', 'square', 'sextile'].includes(k)])) as Settings['aspects'],
    },
  },
  {
    id: 'builtin-traditional', name: 'Traditional',
    description: 'Closer to Hellenistic and medieval practice: whole-sign houses, the five Ptolemaic aspects only, and the seven visible planets (Uranus, Neptune, Pluto and Lilith hidden). The angles and nodes stay on the wheel but out of patterns, which are a modern idea. An approximation: traditional techniques such as sect, sign-based aspects and the lots are not modelled, and the meanings stay modern.',
    settings: {
      ...DEFAULTS, houseSystem: 'whole', patternAngles: false,
      planets: { ...DEFAULTS.planets, Uranus: false, Neptune: false, Pluto: false, Lilith: false },
      aspects: Object.fromEntries(Object.entries(DEFAULTS.aspects).map(([k]) => [k, ['conjunction', 'opposition', 'trine', 'square', 'sextile'].includes(k)])) as Settings['aspects'],
    },
  },
  {
    id: 'builtin-wide', name: 'Wide',
    description: 'Everything: every point visible, every aspect on with wide orbs, echoes shown, aspects drawn to both ends of each axis, the nodes, Lilith and minor aspects allowed into patterns, and tight minor aspects counted in repeated contacts. Useful for checking whether a contact exists at all.',
    settings: { ...DEFAULTS, planets: allPoints, aspects: allAspects, orbMode: 'wide', echoes: 'show', mirrors: true, patternPoints: true, patternMinors: true, stackMinors: true },
  },
];

export const isBuiltInName = (name: string) => BUILT_IN.some((b) => b.name.toLowerCase() === name.trim().toLowerCase());

/* ---- what loading a preset would change ---- */

const LABEL: Partial<Record<keyof Settings, string>> = {
  orbMode: 'Orbs', aspectPlanets: 'Which contacts count', echoes: 'Synastry echoes', echoOrb: 'Echoes shared within', intensity: 'Intensity visualizer',
  strengthCut: 'Strength', mirrors: 'Mirrored aspects', aspectsToAcAxis: 'Aspects to the AC–DC axis', aspectsToMcAxis: 'Aspects to the MC–IC axis',
  aspectsToNodes: 'Aspects to the nodes', aspectsToLilith: 'Aspects to Lilith', pointWeight: 'Nodes and Lilith weigh like', patternAngles: 'Patterns include angles', patternPoints: 'Patterns include nodes & Lilith', patternMinors: 'Minor-aspect patterns',
  stackOrb: 'Repeated contacts within', stackMin: 'Repeated contacts need', stackMinors: 'Repeated contacts count tight minor aspects', showDecans: 'Decans', showDegrees: 'Degree labels', decanSystem: 'Decan rulers',
  houseSystem: 'House system', detail: 'Wheel view', balance: 'Element balance',
};
const VALUE: Record<string, string> = {
  tight: 'Tight', standard: 'Standard', wide: 'Wide', social: 'Social', outer: 'Outer', weakest: 'Weakest', all: 'All', touches: 'Personal+', personal: 'Personal', show: 'Show', dim: 'Dim', hide: 'Hide',
  none: 'Off', weights: 'Weights', rarity: 'Rarity', both: 'Both', hideWeak: 'Drop the weakest third', strongest: 'Strongest quarter only',
  placidus: 'Placidus', whole: 'Whole sign', equal: 'Equal', porphyry: 'Porphyry', chaldean: 'Chaldean', triplicity: 'Triplicity',
  simple: 'Simple', aspects: 'Aspects', weighted: 'Weighted', basic: 'Basic',
};
const show = (k: keyof Settings, v: unknown) => {
  if (k === 'mirrors') return v ? 'both ends' : 'one line';
  if (k === 'stackOrb' || k === 'echoOrb') return `${v}°`;
  if (k === 'stackMin') return `${v} contacts`;
  if (typeof v === 'boolean') return v ? 'On' : 'Off';
  return VALUE[String(v)] ?? String(v);
};
const short = (id: string) => ({ ASC: 'AC', MC: 'MC', DC: 'DC', IC: 'IC' } as Record<string, string>)[id] ?? POINTS[id as keyof typeof POINTS]?.name ?? id;

/** Plain lines saying what would change: "Orbs: Standard → Tight", "Shows: DC, IC". Privacy mode never changes. */
export function presetChanges(from: Settings, to: Settings): string[] {
  const out: string[] = [];
  for (const k of Object.keys(LABEL) as (keyof Settings)[]) {
    if (JSON.stringify(from[k]) !== JSON.stringify(to[k])) out.push(`${LABEL[k]}: ${show(k, from[k])} \u2192 ${show(k, to[k])}`);
  }
  const on = (rec: Record<string, boolean>, other: Record<string, boolean>) => Object.keys(rec).filter((k) => rec[k] && !other[k]);
  const showP = on(to.planets, from.planets), hideP = on(from.planets, to.planets);
  if (showP.length) out.push(`Shows: ${showP.map(short).join(', ')}`);
  if (hideP.length) out.push(`Hides: ${hideP.map(short).join(', ')}`);
  const name = (k: string) => ASPECT_INFO[k as keyof typeof ASPECT_INFO].name.toLowerCase();
  const onA = on(to.aspects, from.aspects), offA = on(from.aspects, to.aspects);
  if (onA.length) out.push(`Turns on: ${onA.map(name).join(', ')}`);
  if (offA.length) out.push(`Turns off: ${offA.map(name).join(', ')}`);
  return out;
}
