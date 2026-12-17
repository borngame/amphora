import type { Aspect, AspectId, BodyId, ComputedChart, OrbMode } from './types';
import { norm } from './ephemeris';
import { isAngle, type AngleId } from './aspects';
import { SIGNS, type Element, type Modality } from '../data/meanings';

/**
 * Multi-planet aspect patterns, found in the same points the wheel shows.
 * Patterns use their own, tighter orbs so a chart isn't flooded with them,
 * and only the biggest shape is reported (a grand cross, not its four T-squares).
 */

export type PatternType = 'stellium' | 'tsquare' | 'grandtrine' | 'grandcross' | 'yod' | 'kite' | 'mysticrectangle';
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
}

/** Contacts stacking on one planet in synastry */
export interface Stack { target: Member; from: Member[] }

const PLANETS: BodyId[] = ['Sun', 'Moon', 'Mercury', 'Venus', 'Mars', 'Jupiter', 'Saturn', 'Uranus', 'Neptune', 'Pluto'];
const ORB_SCALE: Record<OrbMode, number> = { tight: 0.6, standard: 1, wide: 1.3 };
const PATTERN_ORB: Partial<Record<AspectId, number>> = { opposition: 6, square: 6, trine: 6, sextile: 4, quincunx: 2.5 };
const ANGLE: Partial<Record<AspectId, number>> = { opposition: 180, square: 90, trine: 120, sextile: 60, quincunx: 150 };

const signOf = (lon: number) => Math.floor(norm(lon) / 30);
const sep = (a: number, b: number) => Math.abs(norm(a - b + 180) - 180);

export interface PatternInput {
  A: ComputedChart;
  B?: ComputedChart;
  /** which points are shown and may take part */
  visible: (id: BodyId, who: 'A' | 'B') => boolean;
  /** which angles may join a pattern */
  angles: Record<AngleId, boolean>;
  orbMode: OrbMode;
  enabled: Record<AspectId, boolean>;
  /** pairs to leave out of every pattern: synastry echoes, or aspects the planet filter hides */
  skip?: (p: { id: BodyId; who: 'A' | 'B' }, q: { id: BodyId; who: 'A' | 'B' }) => boolean;
  /** stelliums by house need real houses */
  houses: boolean;
}

export function findPatterns(inp: PatternInput): Pattern[] {
  const eligible = (id: BodyId, who: 'A' | 'B') => (PLANETS.includes(id) || (isAngle(id) && inp.angles[id])) && inp.visible(id, who);
  const pts: Member[] = [];
  const take = (c: ComputedChart, who: 'A' | 'B') => c.points.filter((p) => eligible(p.id, who)).forEach((p) => pts.push({ id: p.id, who, lon: p.lon, house: p.house }));
  take(inp.A, 'A');
  if (inp.B) take(inp.B, 'B');
  const syn = !!inp.B;
  const scale = ORB_SCALE[inp.orbMode];

  // relation between every pair, with the pattern orbs
  const n = pts.length;
  const rel: (AspectId | null)[][] = Array.from({ length: n }, () => Array(n).fill(null));
  for (let i = 0; i < n; i++)
    for (let j = i + 1; j < n; j++) {
      if (isAngle(pts[i].id) && isAngle(pts[j].id) && pts[i].who === pts[j].who) continue; // angles are fixed to each other
      if (inp.skip && inp.skip(pts[i], pts[j])) continue;
      const s = sep(pts[i].lon, pts[j].lon);
      let best: AspectId | null = null, bestOrb = Infinity;
      for (const t of Object.keys(PATTERN_ORB) as AspectId[]) {
        if (!inp.enabled[t]) continue;
        const o = Math.abs(s - ANGLE[t]!);
        if (o <= PATTERN_ORB[t]! * scale && o < bestOrb) { best = t; bestOrb = o; }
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
  const filler = (lon: number) => {
    let best: { id: BodyId; who: 'A' | 'B'; gap: number } | undefined;
    for (const { p, who } of shown) { const g = sep(p.lon, lon); if (g <= FILL && (!best || g < best.gap)) best = { id: p.id, who, gap: g }; }
    return best;
  };

  for (let i = 0; i < n; i++)
    for (let j = i + 1; j < n; j++) {
      // T-square: opposition i–j, apex k square to both
      if (is(i, j, 'opposition'))
        for (let k = 0; k < n; k++) {
          if (k === i || k === j || !is(i, k, 'square') || !is(j, k, 'square')) continue;
          const emptyLon = norm(pts[k].lon + 180);
          add('tsquare', [i, j, k], { apex: pts[k], modality: sameModality([i, j, k]), empty: { lon: emptyLon, house: houseAt(emptyLon, inp.A), filled: filler(emptyLon) } });
        }
      // Yod: sextile i–j, apex k quincunx both
      if (is(i, j, 'sextile'))
        for (let k = 0; k < n; k++) {
          if (k === i || k === j || !is(i, k, 'quincunx') || !is(j, k, 'quincunx')) continue;
          add('yod', [i, j, k], { apex: pts[k] });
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
    // with a filter on, a crowd counts only if at least one pair in it would still be shown
    const allowed = (ms: Member[]) => !inp.skip || ms.some((m, i) => ms.some((n, j) => i < j && !inp.skip!(m, n)));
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
    const twin = p.type === 'stellium' ? undefined : merged.find((q) => q.type === p.type && canMerge(q, p));
    if (!twin) { merged.push({ ...p, members: [...p.members] }); continue; }
    for (const m of p.members) if (!twin.members.some((x) => x.id === m.id && x.who === m.who)) twin.members.push(m);
    twin.key += '+' + p.key;
  }

  // report the biggest shape only
  const all = merged;
  // compared through the axes: a T-square whose apex is the Midheaven sits inside a grand cross
  // that holds the IC instead, since the IC fills its empty point
  const AX: Partial<Record<BodyId, BodyId>> = { DC: 'ASC', IC: 'MC', SouthNode: 'NorthNode' };
  const ids = (p: Pattern) => new Set(p.members.map((m) => `${m.who}${AX[m.id] ?? m.id}`));
  // a point riding along with a conjunct partner (merged in above) doesn't make a shape new either
  const inside = (small: Pattern, big: Pattern) => small.members.every((m) => ids(big).has(`${m.who}${AX[m.id] ?? m.id}`)
    || big.members.some((b) => b.who === m.who && sep(b.lon, m.lon) <= 8));
  return all.filter((p) => {
    if (p.type === 'tsquare') return !all.some((q) => q.type === 'grandcross' && inside(p, q));
    if (p.type === 'grandtrine') return !all.some((q) => q.type === 'kite' && inside(p, q));
    return true;
  }).sort((a, b) => ORDER.indexOf(a.type) - ORDER.indexOf(b.type));
}

function canMerge(a: Pattern, b: Pattern) {
  const tag = (m: Member) => `${m.who}${m.id}`;
  const onlyA = a.members.filter((m) => !b.members.some((x) => tag(x) === tag(m)));
  const onlyB = b.members.filter((m) => !a.members.some((x) => tag(x) === tag(m)));
  return onlyB.length === 1 && onlyA.length >= 1 && onlyA.some((m) => sep(m.lon, onlyB[0].lon) <= 8);
}

const ORDER: PatternType[] = ['grandcross', 'tsquare', 'kite', 'grandtrine', 'mysticrectangle', 'yod', 'stellium'];

function houseAt(lon: number, c: ComputedChart): number {
  for (let i = 0; i < 12; i++) {
    const a = c.cusps[i], b = c.cusps[(i + 1) % 12];
    if (norm(lon - a) < norm(b - a)) return i + 1;
  }
  return 1;
}

/** Synastry: a planet aspected by three or more of the other person's planets.
 *  Only close major aspects count (orb 4° or less), or every Sun would qualify. */
export function findStacks(aspects: Aspect[], A: ComputedChart, B: ComputedChart): Stack[] {
  const major = aspects.filter((a) => ['conjunction', 'opposition', 'square', 'trine', 'sextile'].includes(a.type) && a.orb <= 4);
  const m = (c: ComputedChart, id: BodyId, who: 'A' | 'B'): Member => { const p = c.points.find((x) => x.id === id)!; return { id, who, lon: p.lon, house: p.house }; };
  const out: Stack[] = [];
  for (const who of ['A', 'B'] as const) {
    // an angle and its opposite angle are one axis: count it once, whether it gives or receives
    const AX: Partial<Record<BodyId, BodyId>> = { DC: 'ASC', IC: 'MC', SouthNode: 'NorthNode' };
    const groups = new Map<BodyId, BodyId[]>();
    for (const a of major) {
      const target = who === 'A' ? a.a : a.b, src = who === 'A' ? a.b : a.a;
      const t = AX[target] ?? target, s = AX[src] ?? src;
      const have = groups.get(t) ?? [];
      const i = have.findIndex((x) => (AX[x] ?? x) === s);
      if (i < 0) groups.set(t, [...have, src]);
      else { if (!AX[src]) have[i] = src; groups.set(t, have); } // name the axis by its Ascendant/Midheaven end
    }
    for (const [t, srcs] of groups) if (srcs.length >= 3)
      out.push({ target: m(who === 'A' ? A : B, t, who), from: srcs.map((s) => m(who === 'A' ? B : A, s, who === 'A' ? 'B' : 'A')) });
  }
  return out.sort((x, y) => y.from.length - x.from.length);
}
