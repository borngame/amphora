/**
 * Intensity visualizer: a 0..1 strength for every point and aspect on the wheel.
 * Weights: personal points, tight orbs and major aspects count most. Rarity: how unusual it is among real births.
 * Both: the average of the two.
 */
import type { Aspect, AspectId, BodyId, OrbMode, Point, Settings } from '../astro/types';

type PointWeight = Settings['pointWeight'];
import { ORB_SCALE, aspectDef } from '../astro/aspects';
import { aspectOdds, placementOdds, rarityLevel, type RarityData } from './rarity';

export interface Intensity { point: (id: BodyId, who: 'A' | 'B') => number; aspect: (a: Aspect) => number }

/**
 * How much each point weighs, in tiers: the Sun, Moon and the AC–DC axis (the big three's tier) 3; the
 * personal planets and the MC–IC axis 2; the social planets (Jupiter, Saturn) 1.5; the outer planets 1. The nodes and Lilith take the
 * tier the person chooses (Settings → Nodes, angles and Lilith), or 0.5, below every planet.
 */
const WEIGHT: Partial<Record<BodyId, number>> = { Sun: 3, Moon: 3, ASC: 3, DC: 3, Mercury: 2, Venus: 2, Mars: 2, MC: 2, IC: 2, Jupiter: 1.5, Saturn: 1.5 };
export const POINT_TIER: Record<PointWeight, number> = { personal: 2, social: 1.5, outer: 1, weakest: 0.5 };
const MINOR_POINTS = new Set<BodyId>(['NorthNode', 'SouthNode', 'Lilith']);
/** 0..1: the Sun 1, an outer planet 0.2, the weakest 0 */
const weightOf = (id: BodyId, tier: PointWeight) => ((MINOR_POINTS.has(id) ? POINT_TIER[tier] : WEIGHT[id] ?? 1) - 0.5) / 2.5;
/**
 * How much an aspect type weighs. Majors in full; minor aspects less, because their small orbs make almost any
 * of them "tight" against its own limit. Modern practice weighs a minor aspect mainly when it is near-exact and
 * joins personal points, and this keeps such a one in the upper half: below tight majors, above wide ones.
 * The quincunx is the minor aspect given most weight, so it sits between.
 */
export const TYPE_WEIGHT: Partial<Record<AspectId, number>> = { quincunx: 0.8 };
const typeWeight = (t: AspectId) => (aspectDef(t).major ? 1 : TYPE_WEIGHT[t] ?? 0.65);

interface Input {
  kind: 'weights' | 'rarity' | 'both';
  pointsA: Point[]; pointsB?: Point[];
  aspects: Aspect[];
  orbMode: OrbMode;
  /** orbs were scaled down (transits) */
  orbScale: number;
  /** two people (synastry) rather than one chart */
  synastry: boolean;
  rarity?: RarityData;
  latA?: number; latB?: number;
  /** the nodes' and Lilith's tier (default: the outer planets') */
  pointWeight?: PointWeight;
}

export function computeIntensity(inp: Input): Intensity {
  const w = (id: BodyId) => weightOf(id, inp.pointWeight ?? 'outer');
  const lonOf = (id: BodyId, who: 'A' | 'B') => ((who === 'B' ? inp.pointsB : inp.pointsA) ?? []).find((p) => p.id === id)?.lon;
  const bWho: 'A' | 'B' = inp.pointsB ? 'B' : 'A';
  const key = (id: BodyId, who: 'A' | 'B') => who + id;

  // Weights: personal points count most, tight orbs count most
  const wAsp = new Map<string, number>(), wPt = new Map<string, number>();
  for (const a of inp.aspects) {
    const allowed = aspectDef(a.type).orb * ORB_SCALE[inp.orbMode] * inp.orbScale;
    const tight = Math.max(0, Math.min(1, 1 - a.orb / Math.max(0.1, allowed)));
    wAsp.set(a.id, typeWeight(a.type) * (0.55 * tight + 0.45 * (w(a.a) + w(a.b)) / 2));
  }
  inp.pointsA.forEach((p) => wPt.set(key(p.id, 'A'), w(p.id)));
  inp.pointsB?.forEach((p) => wPt.set(key(p.id, 'B'), w(p.id)));

  // Rarity: how unusual among real births (only when the tables are loaded and the chart is a person's)
  const useRarity = (inp.kind === 'rarity' || inp.kind === 'both') && !!inp.rarity;
  const rAsp = new Map<string, number>(), rPt = new Map<string, number>();
  if (useRarity) {
    const d = inp.rarity!;
    for (const a of inp.aspects) {
      const la = lonOf(a.a, 'A'), lb = lonOf(a.b, bWho);
      if (la === undefined || lb === undefined) continue;
      rAsp.set(a.id, rarityLevel(aspectOdds(d, a, la, lb, inp.synastry), 'aspect'));
    }
    const place = (p: Point, who: 'A' | 'B') => {
      let v = rarityLevel(placementOdds(d, p.id, Math.floor(p.lon / 30), who === 'B' ? inp.latB : inp.latA), 'point');
      // a point is as striking as the rarest contact it makes
      for (const a of inp.aspects) if ((a.a === p.id && who === 'A') || (a.b === p.id && who === bWho)) v = Math.max(v, 0.85 * (rAsp.get(a.id) ?? 0));
      rPt.set(key(p.id, who), v);
    };
    inp.pointsA.forEach((p) => place(p, 'A'));
    inp.pointsB?.forEach((p) => place(p, 'B'));
  }

  // Both: an even blend of the two scores
  const pick = (wm: Map<string, number>, rm: Map<string, number>, k: string) => {
    const wv = wm.get(k) ?? 0.5;
    if (!useRarity) return wv;
    const rv = rm.get(k) ?? 0;
    return inp.kind === 'both' ? (wv + rv) / 2 : rv;
  };
  return { point: (id, who) => pick(wPt, rPt, key(id, who)), aspect: (a) => pick(wAsp, rAsp, a.id) };
}
