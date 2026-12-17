/**
 * "How common is this?" Odds are measured, not guessed: scripts/rarity-table.ts samples
 * the sky every 4 hours for births 1925–2025 and stores how often each body sits in each
 * sign and how far apart each pair of bodies is. Angles (ASC, MC) depend on the birthplace,
 * so their sign odds are worked out from the chart's latitude.
 */
import type { Aspect, AspectId, BodyId } from '../astro/types';
import { angles, norm } from '../astro/ephemeris';

export interface RarityData {
  window: [number, number];
  samples: number;
  bodies: BodyId[];
  signStay: Record<string, number>;
  sign: Record<string, number[]>;
  lon: Record<string, number[]>;
  pair: Record<string, number[]>;
}

let data: RarityData | null = null;
let loading: Promise<RarityData> | null = null;
/** The table is ~75 KB, so it loads in its own chunk on first use. */
export function loadRarity(): Promise<RarityData> {
  if (data) return Promise.resolve(data);
  return (loading ??= import('../data/rarity.json').then((m) => (data = m.default as unknown as RarityData)));
}

export interface Odds {
  /** probability, 0..1 */
  p: number;
  /** what was counted, e.g. "Moon conjunct Lilith within 0.3°, out of sign" */
  what: string;
  /** years a body stays in a sign, when everyone born around then shares it */
  cohortYears?: number;
  generational?: boolean;
  /** synastry: odds for two people picked at random */
  pair?: boolean;
}

const ANGLES = new Set<BodyId>(['ASC', 'MC', 'DC', 'IC']);
const SIGN_NAMES = ['Aries', 'Taurus', 'Gemini', 'Cancer', 'Leo', 'Virgo', 'Libra', 'Scorpio', 'Sagittarius', 'Capricorn', 'Aquarius', 'Pisces'];
const ASPECT_ANGLE: Record<AspectId, number> = { conjunction: 0, opposition: 180, trine: 120, square: 90, sextile: 60, quincunx: 150, semisextile: 30, semisquare: 45, sesquiquadrate: 135, quintile: 72 };
const NAME: Partial<Record<BodyId, string>> = { NorthNode: 'North Node', SouthNode: 'South Node', ASC: 'Ascendant', MC: 'Midheaven', DC: 'Descendant', IC: 'IC' };
const nm = (id: BodyId) => NAME[id] ?? id;
const VERB: Record<AspectId, string> = { conjunction: 'conjunct', opposition: 'opposite', trine: 'trine', square: 'square', sextile: 'sextile', quincunx: 'quincunx', semisextile: 'semi-sextile', semisquare: 'semi-square', sesquiquadrate: 'sesquiquadrate', quintile: 'quintile' };

/* ---- angles: sign odds from latitude ---- */
const angleCache = new Map<string, number[]>();
function angleSigns(id: 'ASC' | 'MC', lat: number) {
  const key = `${id}:${Math.round(lat)}`;
  let h = angleCache.get(key);
  if (!h) {
    h = new Array(12).fill(0);
    // the sky turns at an even rate, so an even sweep of sidereal time = an even spread of birth times
    for (let r = 0; r < 360; r += 0.25) { const a = angles(r, Math.round(lat), 23.44); h[Math.floor(norm(id === 'ASC' ? a.asc : a.mc) / 30)]++; }
    const tot = h.reduce((s, x) => s + x, 0); h = h.map((x) => x / tot);
    angleCache.set(key, h);
  }
  return h;
}

/** Odds of a body (or angle) in a sign. lat is needed for the Ascendant. */
export function placementOdds(d: RarityData, id: BodyId, signIdx: number, lat?: number): Odds | null {
  const what = `${nm(id)} in ${SIGN_NAMES[signIdx]}`;
  if (ANGLES.has(id)) {
    // the Descendant and IC are the opposite signs of the Ascendant and Midheaven
    const base = id === 'ASC' || id === 'DC' ? 'ASC' : 'MC';
    if (base === 'ASC' && lat === undefined) return null;
    const s = id === 'DC' || id === 'IC' ? (signIdx + 6) % 12 : signIdx;
    return { p: angleSigns(base, lat ?? 0)[s], what };
  }
  const src = id === 'SouthNode' ? 'NorthNode' : id;
  const s = src === id ? signIdx : (signIdx + 6) % 12;
  const h = d.sign[src]; if (!h) return null;
  const stay = d.signStay[src];
  return { p: h[s] / d.samples, what, cohortYears: stay >= 0.7 ? stay : undefined, generational: stay >= 2 };
}

/* ---- pair separations ---- */
const synCache = new Map<string, number[]>();
/** separation histogram (180 one-degree bins) for one body from each of two people picked at random */
function crossHist(d: RarityData, x: BodyId, y: BodyId) {
  const key = x < y ? `${x}|${y}` : `${y}|${x}`;
  let h = synCache.get(key);
  if (!h) {
    const hx = d.lon[x], hy = d.lon[y];
    h = new Array(180).fill(0);
    for (let i = 0; i < 360; i++) if (hx[i]) for (let j = 0; j < 360; j++) {
      let s = Math.abs(i - j); if (s > 180) s = 360 - s;
      h[Math.min(179, s)] += hx[i] * hy[j];
    }
    synCache.set(key, h);
  }
  return h;
}

/** P(separation <= x) from a 180-bin histogram, linear inside each bin */
function cdf(h: number[], tot: number, x: number) {
  if (x <= 0) return 0; if (x >= 180) return 1;
  const i = Math.floor(x); let s = 0;
  for (let k = 0; k < i; k++) s += h[k];
  return (s + h[i] * (x - i)) / tot;
}

/** probability the separation is within `orb` of `angle` */
function withinOrb(h: number[] | null, tot: number, angle: number, orb: number) {
  if (!h) { // nothing correlates the two ends: every separation is equally likely
    const width = angle === 0 || angle === 180 ? orb : 2 * orb;
    return Math.min(1, width / 180);
  }
  if (angle === 0) return cdf(h, tot, orb);
  if (angle === 180) return 1 - cdf(h, tot, 180 - orb);
  return cdf(h, tot, angle + orb) - cdf(h, tot, angle - orb);
}

const SIGN_STEPS: Partial<Record<AspectId, number>> = { conjunction: 0, semisextile: 1, sextile: 2, square: 3, trine: 4, quincunx: 5, opposition: 6 };
/** true when the degrees make the aspect but the signs don't (e.g. 29° Leo conjunct 1° Virgo) */
export function isDissociate(type: AspectId, lonA: number, lonB: number) {
  const exp = SIGN_STEPS[type]; if (exp === undefined) return false;
  const s1 = Math.floor(norm(lonA) / 30), s2 = Math.floor(norm(lonB) / 30);
  let dist = Math.abs(s1 - s2); if (dist > 6) dist = 12 - dist;
  return dist !== exp;
}

/**
 * Odds of an aspect at least this tight (and out of sign, if it is).
 * synastry=true treats the two ends as belonging to two people picked at random.
 */
export function aspectOdds(d: RarityData, a: Aspect, lonA: number, lonB: number, synastry: boolean): Odds | null {
  let x = a.a, y = a.b, angle = ASPECT_ANGLE[a.type];
  if (x === y && !synastry) return null;
  // the South Node is always opposite the North Node: mirror it
  if (x === 'SouthNode') { x = 'NorthNode'; angle = 180 - angle; }
  if (y === 'SouthNode') { y = 'NorthNode'; angle = 180 - angle; }
  if (!synastry && x === y) return null;
  const orb = Math.max(0.05, a.orb); // below this the bins can't resolve anything
  let h: number[] | null = null, tot = d.samples;
  if (!ANGLES.has(x) && !ANGLES.has(y)) {
    if (synastry) { h = crossHist(d, x, y); tot = d.samples * d.samples; }
    else { h = d.pair[`${x}|${y}`] ?? d.pair[`${y}|${x}`] ?? null; }
  }
  let p = withinOrb(h, tot, angle, orb);
  const dis = isDissociate(a.type, lonA, lonB);
  // out of sign: with the aspect u° from exact, the two ends straddle a sign line about u/30 of the time;
  // averaged over 0..orb that is orb/60
  if (dis) p *= orb / 60;
  const what = `${nm(a.a)} ${VERB[a.type]} ${nm(a.b)} within ${a.orb < 0.05 ? '0.1' : (Math.ceil(a.orb * 10) / 10).toFixed(1)}°${dis ? ', out of sign' : ''}`;
  const slow = (id: BodyId) => !ANGLES.has(id) && (d.signStay[id === 'SouthNode' ? 'NorthNode' : id] ?? 0) >= 2;
  return { p: Math.max(p, 1e-9), what, generational: !synastry && slow(a.a) && slow(a.b), pair: synastry };
}

/** "about 1 in 120,000" */
export function oneIn(p: number) {
  if (p >= 0.25) return `about ${Math.round(p * 100)}%`;
  const n = 1 / p;
  const r = n < 20 ? Math.round(n) : n < 100 ? Math.round(n / 5) * 5 : Number(n.toPrecision(2));
  return `about 1 in ${r.toLocaleString('en-US')}`;
}

/** 0 = ordinary, 1 = very rare. Used to brighten the wheel. */
export function rarityLevel(o: Odds | null, kind: 'point' | 'aspect') {
  if (!o) return 0;
  const r = -Math.log10(o.p);
  const [lo, hi] = kind === 'point' ? [1.05, 2.2] : [1.0, 3.6];
  let v = Math.min(1, Math.max(0, (r - lo) / (hi - lo)));
  if (o.generational) v *= 0.5; // rare in the population, but shared by a whole age group
  return v;
}

export function oddsSentence(o: Odds, window: [number, number]) {
  if (o.p < 1e-8) return `${o.what}: not seen once in births ${window[0]}–${window[1]}.`;
  const unit = o.pair ? (o.p >= 0.25 ? 'of pairs of people' : 'pairs of people') : (o.p >= 0.25 ? 'of charts' : 'charts');
  let s = `${o.what}: ${oneIn(o.p)} ${unit}.`;
  if (o.cohortYears && o.cohortYears >= 0.7) {
    const span = o.cohortYears >= 2 ? `about ${Math.round(o.cohortYears)} years` : o.cohortYears >= 1.2 ? `about ${o.cohortYears.toFixed(1)} years` : 'about a year';
    s += o.generational
      ? ` It is generational: it stays in one sign for ${span}, so everyone born around the same time shares it. It says more about your age group than about you.`
      : ` It stays in one sign for ${span}, so people born close to you often share it.`;
  } else if (o.generational) s += ' Both planets move slowly, so this aspect is shared by people born around the same time.';
  return s + ` Based on births ${window[0]}–${window[1]}.`;
}
