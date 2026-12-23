/**
 * Intensity visualizer: a 0..1 strength for every point and aspect on the wheel.
 * Personal points, tight orbs and major aspects count most.
 */
import type { Aspect, AspectId, BodyId, OrbMode, Point } from '../astro/types';

import { ORB_SCALE, aspectDef } from '../astro/aspects';

export interface Intensity { point: (id: BodyId, who: 'A' | 'B') => number; aspect: (a: Aspect) => number }

/**
 * How much each point weighs, in tiers: the Sun, Moon and the AC–DC axis (the big three's tier) 3; the
 * personal planets and the MC–IC axis 2; the social planets (Jupiter, Saturn) 1.5; the outer planets 1; the
 * nodes and Lilith 0.5. There is no agreed set of numbers, but the order is common practice, and Astrolog's
 * defaults also give the nodes and Lilith half of what a planet gets.
 */
const WEIGHT: Partial<Record<BodyId, number>> = { Sun: 3, Moon: 3, ASC: 3, DC: 3, Mercury: 2, Venus: 2, Mars: 2, MC: 2, IC: 2, Jupiter: 1.5, Saturn: 1.5 };
const MINOR_POINTS = new Set<BodyId>(['NorthNode', 'SouthNode', 'Lilith']);
/** 0..1: the Sun 1, an outer planet 0.2, the nodes and Lilith 0 */
const weightOf = (id: BodyId) => ((MINOR_POINTS.has(id) ? 0.5 : WEIGHT[id] ?? 1) - 0.5) / 2.5;
/**
 * How much an aspect type weighs. Majors in full; minor aspects less, because their small orbs make almost any
 * of them "tight" against its own limit. Modern practice weighs a minor aspect mainly when it is near-exact and
 * joins personal points, and this keeps such a one in the upper half: below tight majors, above wide ones.
 * The quincunx is the minor aspect given most weight, so it sits between.
 */
export const TYPE_WEIGHT: Partial<Record<AspectId, number>> = { quincunx: 0.8 };
const typeWeight = (t: AspectId) => (aspectDef(t).major ? 1 : TYPE_WEIGHT[t] ?? 0.65);

interface Input {
  pointsA: Point[]; pointsB?: Point[];
  aspects: Aspect[];
  orbMode: OrbMode;
  /** orbs were scaled down (transits) */
  orbScale: number;
}

export function computeIntensity(inp: Input): Intensity {
  const key = (id: BodyId, who: 'A' | 'B') => who + id;

  const wAsp = new Map<string, number>(), wPt = new Map<string, number>();
  for (const a of inp.aspects) {
    const allowed = aspectDef(a.type).orb * ORB_SCALE[inp.orbMode] * inp.orbScale;
    const tight = Math.max(0, Math.min(1, 1 - a.orb / Math.max(0.1, allowed)));
    wAsp.set(a.id, typeWeight(a.type) * (0.55 * tight + 0.45 * (weightOf(a.a) + weightOf(a.b)) / 2));
  }
  inp.pointsA.forEach((p) => wPt.set(key(p.id, 'A'), weightOf(p.id)));
  inp.pointsB?.forEach((p) => wPt.set(key(p.id, 'B'), weightOf(p.id)));

  return { point: (id, who) => wPt.get(key(id, who)) ?? 0.5, aspect: (a) => wAsp.get(a.id) ?? 0.5 };
}
