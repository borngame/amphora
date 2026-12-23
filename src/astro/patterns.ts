import type { Aspect, AspectId, BodyId, ComputedChart, OrbMode } from './types';
import { norm } from './ephemeris';
import { ORB_SCALE, aspectDef, isAngle } from './aspects';
import { axisKey } from './axes';
import { SIGNS, type Element, type Modality } from '../data/meanings';

/**
 * Multi-planet aspect patterns, found in the same points the wheel shows.
 * Patterns are built from the aspects that count, so lines that make a shape always name it. Only on Wide orbs
 * do they stop short of the aspect limits (PATTERN_ORB), so a chart isn't flooded with them,
 * and only the biggest shape is reported (a grand cross, not its four T-squares).
 */

export type PatternType = 'stellium' | 'tsquare' | 'grandtrine' | 'grandcross' | 'yod' | 'kite' | 'mysticrectangle' | 'thorshammer' | 'boomerang';
export interface Member { id: BodyId; who: 'A' | 'B'; lon: number; house: number }
export interface Pattern {
  key: string;
  type: PatternType;
  members: Member[];
  /** the focal planet: T-square and yod apex, kite tail */
  apex?: Member;
  /** T-square only: the empty point opposite the apex; `filled` when a shown point already sits on it */
  empty?: { lon: number; house: number; filled?: { id: BodyId; who: 'A' | 'B'; gap: number } };
  element?: Element;
  modality?: Modality;
  /** stellium: what it is crowded into */
  sign?: number;
  house?: number;
  /** synastry: the pattern only exists between the two charts */
  cross?: boolean;
  /**
   * The pattern's corners. Usually one point each; a corner holds two or more points when they are
   * conjunct within the pattern orb (a Sun–Mercury conjunction at the apex, say), and is named as a pair.
   * Stelliums have none.
   */
  corners?: Member[][];
}

/** Contacts stacking on one planet in synastry */
export interface Stack { target: Member; from: Member[]; /** the aspects counted, one per contact, tightest first */ via: Aspect[] }

const PLANETS: BodyId[] = ['Sun', 'Moon', 'Mercury', 'Venus', 'Mars', 'Jupiter', 'Saturn', 'Uranus', 'Neptune', 'Pluto'];
/** the widest a pattern's side may be, whatever the orb setting; `skip` already leaves out pairs with no aspect */
const PATTERN_ORB: Partial<Record<AspectId, number>> = { opposition: 6, square: 6, trine: 6, sextile: 4, quincunx: 2.5 };
/** two points this close count as one corner of a pattern, if they are also in orb for a conjunction */
const CONJ_ORB = 6;
/** the corner orb for an orb setting: 2.4° tight, 4° standard, 6° wide */
export const cornerOrb = (mode: OrbMode) => Math.min(CONJ_ORB, aspectDef('conjunction').orb * ORB_SCALE[mode]);
/** the minor aspects that minor-aspect patterns are built from, with their pattern orbs (the same as their aspect orbs) */
const MINOR_PATTERN_ORB: Partial<Record<AspectId, number>> = { sesquiquadrate: 2, semisextile: 2 };
const ANGLE: Partial<Record<AspectId, number>> = { opposition: 180, square: 90, trine: 120, sextile: 60, quincunx: 150, sesquiquadrate: 135, semisextile: 30 };

const signOf = (lon: number) => Math.floor(norm(lon) / 30);
const sep = (a: number, b: number) => Math.abs(norm(a - b + 180) - 180);

export interface PatternInput {
  A: ComputedChart;
  B?: ComputedChart;
  /** which points are shown and may take part */
  visible: (id: BodyId, who: 'A' | 'B') => boolean;
  /** which points may form patterns at all: the planets always; the angles, nodes and Lilith if this says so */
  include: (id: BodyId) => boolean;
  orbMode: OrbMode;
  enabled: Record<AspectId, boolean>;
  /** pairs to leave out of every pattern: those with no aspect that counts (out of orb, or filtered), and synastry echoes */
  skip?: (p: { id: BodyId; who: 'A' | 'B' }, q: { id: BodyId; who: 'A' | 'B' }) => boolean;
  /** pairs the contacts setting keeps. A stellium is a crowded sign or house, so it needs one of these, whatever the orbs. */
  keepPair?: (p: { a: BodyId; b: BodyId }) => boolean;
  /** stelliums by house need real houses */
  houses: boolean;
  /** also look for shapes built from minor aspects: Thor's Hammer and the Boomerang */
  minors?: boolean;
}

export function findPatterns(inp: PatternInput): Pattern[] {
  const eligible = (id: BodyId, who: 'A' | 'B') => (PLANETS.includes(id) || inp.include(id)) && inp.visible(id, who);
  const pts: Member[] = [];
  const take = (c: ComputedChart, who: 'A' | 'B') => c.points.filter((p) => eligible(p.id, who)).forEach((p) => pts.push({ id: p.id, who, lon: p.lon, house: p.house }));
  take(inp.A, 'A');
  if (inp.B) take(inp.B, 'B');
  const syn = !!inp.B;
  const corner = cornerOrb(inp.orbMode);

  // relation between every pair, with the pattern orbs (the minor ones only when minor-aspect patterns are on)
  const orbs = inp.minors ? { ...PATTERN_ORB, ...MINOR_PATTERN_ORB } : PATTERN_ORB;
  const n = pts.length;
  const rel: (AspectId | null)[][] = Array.from({ length: n }, () => Array(n).fill(null));
  for (let i = 0; i < n; i++)
    for (let j = i + 1; j < n; j++) {
      // points on the same chart's axes are fixed to each other (AC square MC, North opposite South Node)
      if (pts[i].who === pts[j].who && ((isAngle(pts[i].id) && isAngle(pts[j].id)) || axisKey(pts[i].id) === axisKey(pts[j].id))) continue;
      if (inp.skip && inp.skip(pts[i], pts[j])) continue;
      const s = sep(pts[i].lon, pts[j].lon);
      let best: AspectId | null = null, bestOrb = Infinity;
      for (const t of Object.keys(orbs) as AspectId[]) {
        if (!inp.enabled[t]) continue;
        const o = Math.abs(s - ANGLE[t]!);
        if (o <= orbs[t]! && o < bestOrb) { best = t; bestOrb = o; }
      }
      rel[i][j] = rel[j][i] = best;
    }
  const is = (i: number, j: number, t: AspectId) => rel[i][j] === t;

  const found = new Map<string, Pattern>();
  const add = (type: PatternType, idx: number[], extra: Partial<Pattern> = {}) => {
    const members = idx.map((i) => pts[i]);
    // in synastry, keep only patterns that need both charts
    if (syn && new Set(members.map((m) => m.who)).size < 2) return;
    const key = `${type}:${idx.map((i) => `${pts[i].who}${pts[i].id}`).sort().join(',')}`;
    if (!found.has(key)) found.set(key, { key, type, members, cross: syn, ...extra });
  };
  const sameModality = (idx: number[]) => {
    const m = idx.map((i) => SIGNS[signOf(pts[i].lon)].modality);
    const top = (['Cardinal', 'Fixed', 'Mutable'] as Modality[]).map((x) => [x, m.filter((y) => y === x).length] as const).sort((a, b) => b[1] - a[1])[0];
    return top[1] >= Math.ceil(idx.length / 2) + (idx.length === 3 ? 0 : 1) ? top[0] : undefined;
  };
  const sameElement = (idx: number[]) => {
    const e = idx.map((i) => SIGNS[signOf(pts[i].lon)].element);
    return e.every((x) => x === e[0]) ? e[0] : undefined;
  };

  // A T-square's "empty" point may not be empty: another shown point (an angle, say) can sit right on it
  // without squaring both ends closely enough to make a grand cross. Say so rather than calling it empty.
  const FILL = 5;
  const shown = [...inp.A.points.map((p) => ({ p, who: 'A' as const })), ...(inp.B ? inp.B.points.map((p) => ({ p, who: 'B' as const })) : [])]
    .filter(({ p, who }) => inp.visible(p.id, who) && (who === 'A' || !!inp.B));
  const filler = (lon: number, exclude?: Member) => {
    let best: { id: BodyId; who: 'A' | 'B'; gap: number } | undefined;
    for (const { p, who } of shown) {
      // an apex on an axis always has its own other end opposite it (the AC's DC): that's not a filler
      if (exclude && who === exclude.who && axisKey(p.id) === axisKey(exclude.id)) continue;
      const g = sep(p.lon, lon); if (g <= FILL && (!best || g < best.gap)) best = { id: p.id, who, gap: g };
    }
    return best;
  };

  for (let i = 0; i < n; i++)
    for (let j = i + 1; j < n; j++) {
      // T-square: opposition i–j, apex k square to both
      if (is(i, j, 'opposition'))
        for (let k = 0; k < n; k++) {
          if (k === i || k === j || !is(i, k, 'square') || !is(j, k, 'square')) continue;
          const emptyLon = norm(pts[k].lon + 180);
          add('tsquare', [i, j, k], { apex: pts[k], modality: sameModality([i, j, k]), empty: { lon: emptyLon, house: houseAt(emptyLon, inp.A), filled: filler(emptyLon, pts[k]) } });
        }
      // Yod: sextile i–j, apex k quincunx both
      if (is(i, j, 'sextile'))
        for (let k = 0; k < n; k++) {
          if (k === i || k === j || !is(i, k, 'quincunx') || !is(j, k, 'quincunx')) continue;
          add('yod', [i, j, k], { apex: pts[k] });
          // Boomerang: a point opposite the apex, semi-sextile both base points
          if (inp.minors) for (let d = 0; d < n; d++) {
            if ([i, j, k].includes(d) || !is(d, k, 'opposition') || !is(d, i, 'semisextile') || !is(d, j, 'semisextile')) continue;
            add('boomerang', [i, j, k, d], { apex: pts[k] });
          }
        }
      // Thor's Hammer: square i–j, apex k sesquiquadrate both
      if (inp.minors && is(i, j, 'square'))
        for (let k = 0; k < n; k++) {
          if (k === i || k === j || !is(i, k, 'sesquiquadrate') || !is(j, k, 'sesquiquadrate')) continue;
          add('thorshammer', [i, j, k], { apex: pts[k] });
        }
      // Grand trine
      if (is(i, j, 'trine'))
        for (let k = j + 1; k < n; k++) {
          if (!is(i, k, 'trine') || !is(j, k, 'trine')) continue;
          add('grandtrine', [i, j, k], { element: sameElement([i, j, k]) });
          // Kite: a fourth point opposite one corner, sextile the other two
          for (let d = 0; d < n; d++) {
            if ([i, j, k].includes(d)) continue;
            const corners = [i, j, k];
            for (const c of corners) {
              const others = corners.filter((x) => x !== c);
              if (is(d, c, 'opposition') && others.every((o) => is(d, o, 'sextile'))) add('kite', [i, j, k, d], { apex: pts[d], element: sameElement([i, j, k]) });
            }
          }
        }
    }

  // four-point shapes built from two oppositions
  const opps: [number, number][] = [];
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) if (is(i, j, 'opposition')) opps.push([i, j]);
  for (let x = 0; x < opps.length; x++)
    for (let y = x + 1; y < opps.length; y++) {
      const [a, c] = opps[x], [b, d] = opps[y];
      if (new Set([a, b, c, d]).size < 4) continue;
      if (is(a, b, 'square') && is(a, d, 'square') && is(c, b, 'square') && is(c, d, 'square')) add('grandcross', [a, b, c, d], { modality: sameModality([a, b, c, d]) });
      const rect = (p: number, q: number) => (is(a, p, 'sextile') && is(p, c, 'trine') && is(c, q, 'sextile') && is(q, a, 'trine'));
      if (rect(b, d) || rect(d, b)) add('mysticrectangle', [a, b, c, d]);
    }

  // Stelliums (one chart only): 3+ planets, Sun to Pluto, in one sign, or one house
  if (!syn) {
    const planets = pts.filter((p) => PLANETS.includes(p.id));
    const bySign = new Map<number, Member[]>(), byHouse = new Map<number, Member[]>();
    for (const p of planets) {
      bySign.set(signOf(p.lon), [...(bySign.get(signOf(p.lon)) ?? []), p]);
      if (inp.houses) byHouse.set(p.house, [...(byHouse.get(p.house) ?? []), p]);
    }
    // with the contacts setting on, a crowd counts only if it keeps at least one pair in it
    const allowed = (ms: Member[]) => !inp.keepPair || ms.some((m, i) => ms.some((n, j) => i < j && inp.keepPair!({ a: m.id, b: n.id })));
    const signSets = new Set<string>();
    for (const [s, ms] of bySign) if (ms.length >= 3 && allowed(ms)) {
      const k = ms.map((m) => m.id).sort().join(',');
      signSets.add(k);
      const h = new Set(ms.map((m) => m.house)).size === 1 && inp.houses ? ms[0].house : undefined;
      found.set(`stellium:sign${s}:${k}`, { key: `stellium:sign${s}:${k}`, type: 'stellium', members: ms, sign: s, house: h });
    }
    for (const [h, ms] of byHouse) if (ms.length >= 3 && allowed(ms)) {
      const k = ms.map((m) => m.id).sort().join(',');
      if (signSets.has(k)) continue; // same planets as a sign stellium: already reported
      found.set(`stellium:house${h}:${k}`, { key: `stellium:house${h}:${k}`, type: 'stellium', members: ms, house: h });
    }
  }

  // merge near-duplicates: same shape, all but one point shared, and the odd points conjunct
  // (e.g. two yods whose bases differ only by Mercury vs the Ascendant sitting together)
  const merged: Pattern[] = [];
  for (const p of found.values()) {
    const twin = p.type === 'stellium' ? undefined : merged.find((q) => q.type === p.type && canMerge(q, p, corner));
    if (!twin) { merged.push({ ...p, members: [...p.members] }); continue; }
    for (const m of p.members) if (!twin.members.some((x) => x.id === m.id && x.who === m.who)) twin.members.push(m);
    twin.key += '+' + p.key;
  }

  // the same shape seen through the other end of an axis (a T-square with the AC at its apex, and one with the DC) is one shape:
  // keep the copy with the most Ascendant / Midheaven / North Node ends
  const shapeKey = (p: Pattern) => `${p.type}:${p.members.map((m) => `${m.who}${axisKey(m.id)}`).sort().join(',')}`;
  const primary = (p: Pattern) => p.members.filter((m) => axisKey(m.id) === m.id).length;
  const byShape = new Map<string, Pattern>();
  for (const p of merged) { const k = shapeKey(p), had = byShape.get(k); if (!had || primary(p) > primary(had)) byShape.set(k, p); }

  // report the biggest shape only
  const all = [...byShape.values()];
  // compared through the axes: a T-square whose apex is the Midheaven sits inside a grand cross
  // that holds the IC instead, since the IC fills its empty point
  const ids = (p: Pattern) => new Set(p.members.map((m) => `${m.who}${axisKey(m.id)}`));
  // a point sharing a corner with a conjunct partner doesn't make a shape new either
  const inside = (small: Pattern, big: Pattern) => small.members.every((m) => ids(big).has(`${m.who}${axisKey(m.id)}`)
    || big.members.some((b) => sep(b.lon, m.lon) <= corner));
  return all.filter((p) => {
    if (p.type === 'tsquare') return !all.some((q) => q.type === 'grandcross' && inside(p, q));
    if (p.type === 'grandtrine') return !all.some((q) => q.type === 'kite' && inside(p, q));
    if (p.type === 'yod') return !all.some((q) => q.type === 'boomerang' && inside(p, q));
    return true;
  }).map((p) => (p.type === 'stellium' ? p : { ...p, corners: cornersOf(p, corner) }))
    .sort((a, b) => ORDER.indexOf(a.type) - ORDER.indexOf(b.type));
}

/** A pattern's corners, one point each unless conjunct points share one. */
export const cornersOfPattern = (p: Pattern): Member[][] => p.corners ?? p.members.map((m) => [m]);

/** Group a pattern's points into corners: points within the corner orb of each other share one. */
function cornersOf(p: Pattern, orb: number): Member[][] {
  const out: Member[][] = [];
  for (const m of p.members) {
    const c = out.find((g) => g.some((x) => sep(x.lon, m.lon) <= orb));
    if (c) c.push(m); else out.push([m]);
  }
  // the apex's corner first, then around the zodiac
  return out.sort((x, y) => +y.includes(p.apex!) - +x.includes(p.apex!) || x[0].lon - y[0].lon);
}

function canMerge(a: Pattern, b: Pattern, orb: number) {
  const tag = (m: Member) => `${m.who}${m.id}`;
  const onlyA = a.members.filter((m) => !b.members.some((x) => tag(x) === tag(m)));
  const onlyB = b.members.filter((m) => !a.members.some((x) => tag(x) === tag(m)));
  return onlyB.length === 1 && onlyA.length >= 1 && onlyA.some((m) => sep(m.lon, onlyB[0].lon) <= orb);
}

const ORDER: PatternType[] = ['grandcross', 'tsquare', 'kite', 'grandtrine', 'mysticrectangle', 'boomerang', 'yod', 'thorshammer', 'stellium'];

function houseAt(lon: number, c: ComputedChart): number {
  for (let i = 0; i < 12; i++) {
    const a = c.cusps[i], b = c.cusps[(i + 1) % 12];
    if (norm(lon - a) < norm(b - a)) return i + 1;
  }
  return 1;
}

/** Contacts stacking on one point in synastry: the aspects that count, and whose they are. */
/** minor aspects count towards repeated contacts only this close, and only when switched on */
export const STACK_MINOR_ORB = 1;

export function findStacks(aspects: Aspect[], A: ComputedChart, B: ComputedChart, orb = 4, min = 3, minors = false): Stack[] {
  // only close major aspects count, or every Sun would qualify; near-exact minor ones too, if asked
  const isMajor = (a: Aspect) => ['conjunction', 'opposition', 'square', 'trine', 'sextile'].includes(a.type);
  const major = aspects.filter((a) => (isMajor(a) ? a.orb <= orb : minors && a.orb <= Math.min(orb, STACK_MINOR_ORB)));
  const m = (c: ComputedChart, id: BodyId, who: 'A' | 'B'): Member => { const p = c.points.find((x) => x.id === id)!; return { id, who, lon: p.lon, house: p.house }; };
  const out: Stack[] = [];
  for (const who of ['A', 'B'] as const) {
    // an axis (AC–DC, MC–IC, the nodes) is one target and one source: each pair is counted once, by its tightest aspect
    const groups = new Map<BodyId, Map<BodyId, Aspect>>();
    for (const a of major) {
      const target = who === 'A' ? a.a : a.b, src = who === 'A' ? a.b : a.a;
      const g = groups.get(axisKey(target)) ?? new Map<BodyId, Aspect>();
      const had = g.get(axisKey(src));
      // tightest wins; a tie (an axis's two ends) goes to the Ascendant / Midheaven / North Node end
      const ends = (x: Aspect) => +(axisKey(x.a) === x.a) + +(axisKey(x.b) === x.b);
      if (!had || a.orb < had.orb - 1e-6 || (Math.abs(a.orb - had.orb) <= 1e-6 && ends(a) > ends(had))) g.set(axisKey(src), a);
      groups.set(axisKey(target), g);
    }
    for (const [t, g] of groups) {
      if (g.size < min) continue;
      const via = [...g.values()].sort((x, y) => x.orb - y.orb);
      // name the target by the end the counted aspects reach most
      const ends = via.map((a) => (who === 'A' ? a.a : a.b));
      const end = ends.filter((e) => e === t).length >= ends.length / 2 ? t : ends.find((e) => e !== t)!;
      out.push({ target: m(who === 'A' ? A : B, end, who), from: via.map((a) => m(who === 'A' ? B : A, who === 'A' ? a.b : a.a, who === 'A' ? 'B' : 'A')), via });
    }
  }
  return out.sort((x, y) => y.from.length - x.from.length);
}
