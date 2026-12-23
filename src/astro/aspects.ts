import type { Aspect, AspectId, BodyId, OrbMode, Point } from './types';
import { norm } from './ephemeris';

/** `orb` is the Wide limit; the other orb settings scale it (ORB_SCALE) */
export interface AspectDef { id: AspectId; angle: number; orb: number; major: boolean; color: string; dash?: string }

// Colours per spec: conj bright green, trine green, sextile dark green, square red, quincunx muted rose, opposition orange.
export const ASPECTS: AspectDef[] = [
  { id: 'conjunction', angle: 0, orb: 8, major: true, color: '#4dff7a' },
  { id: 'opposition', angle: 180, orb: 8, major: true, color: '#ff9b2f' },
  { id: 'trine', angle: 120, orb: 7, major: true, color: '#35c35a' },
  { id: 'square', angle: 90, orb: 7, major: true, color: '#ff3b3b' },
  { id: 'sextile', angle: 60, orb: 5, major: true, color: '#1d7f3a' },
  { id: 'quincunx', angle: 150, orb: 3, major: false, color: '#c98a8a' },
  { id: 'semisextile', angle: 30, orb: 2, major: false, color: '#6fa08a', dash: '4 4' },
  { id: 'semisquare', angle: 45, orb: 2, major: false, color: '#c96a6a', dash: '4 4' },
  { id: 'sesquiquadrate', angle: 135, orb: 2, major: false, color: '#c96a6a', dash: '2 5' },
  { id: 'quintile', angle: 72, orb: 1.5, major: false, color: '#8fa8d8', dash: '4 4' },
];
export const aspectDef = (id: AspectId) => ASPECTS.find((a) => a.id === id)!;

/** Standard keeps majors to about 4°, Tight to about 2.4°. Patterns are built from the aspects these allow. */
export const ORB_SCALE: Record<OrbMode, number> = { tight: 0.3, standard: 0.5, wide: 1 };
export const LUMINARY_BONUS = 1; // +1° (before scaling) when Sun or Moon is involved (major aspects only)

/** the widest this aspect may be between these two points */
export function allowedOrb(type: AspectId, a: BodyId, b: BodyId, mode: OrbMode): number {
  const def = aspectDef(type), lum = def.major && [a, b].some((x) => x === 'Sun' || x === 'Moon') ? LUMINARY_BONUS : 0;
  return (def.orb + lum) * ORB_SCALE[mode];
}

/** Pairs that are always exactly opposite / trivially linked are skipped. */
const SKIP = new Set(['NorthNode|SouthNode', 'SouthNode|NorthNode', 'ASC|MC', 'MC|ASC']);

function match(p: Point, q: Point, mode: OrbMode, enabled: Record<AspectId, boolean>, scale = 1) {
  const sep = Math.abs(norm(p.lon - q.lon + 180) - 180); // 0..180
  let best: { def: AspectDef; orb: number } | null = null;
  for (const def of ASPECTS) {
    if (!enabled[def.id]) continue;
    const allowed = allowedOrb(def.id, p.id, q.id, mode) * scale;
    const orb = Math.abs(sep - def.angle);
    if (orb <= allowed && (!best || orb < best.orb)) best = { def, orb };
  }
  return best;
}

export function natalAspects(points: Point[], mode: OrbMode, enabled: Record<AspectId, boolean>): Aspect[] {
  const out: Aspect[] = [];
  for (let i = 0; i < points.length; i++)
    for (let j = i + 1; j < points.length; j++) {
      const p = points[i], q = points[j];
      if (SKIP.has(`${p.id}|${q.id}`)) continue;
      if (isAngle(p.id) && isAngle(q.id)) continue; // the angles are fixed to each other: AC opposite DC, square MC
      const m = match(p, q, mode, enabled);
      if (m) out.push({ id: `${p.id}-${q.id}`, type: m.def.id, a: p.id, b: q.id, orb: m.orb, acts: whoActs(p.id, q.id), applying: applyingOf(p, q, m.def.angle) });
    }
  return out.sort((x, y) => x.orb - y.orb);
}

/** scale: 1 for synastry; transits conventionally use much tighter orbs (~0.4).
 *  bMoves: transits, where chart B (the sky) moves and the natal chart stands still.
 *  Two natal charts are frozen, so synastry aspects are neither applying nor separating. */
export function synastryAspects(a: Point[], b: Point[], mode: OrbMode, enabled: Record<AspectId, boolean>, scale = 1, bMoves = false): Aspect[] {
  const out: Aspect[] = [];
  for (const p of a)
    for (const q of b) {
      const m = match(p, q, mode, enabled, scale);
      if (m) out.push({ id: `A${p.id}-B${q.id}`, type: m.def.id, a: p.id, b: q.id, orb: m.orb, cross: true, acts: bMoves ? 'b' : whoActs(p.id, q.id), /* in transits the moving sky always acts on the natal chart */ applying: bMoves ? applyingOf(p, q, m.def.angle, false, true) : null });
    }
  return out.sort((x, y) => x.orb - y.orb);
}

/** the four angles: Ascendant, Descendant, Midheaven, Imum Coeli */
export const ANGLE_IDS = ['ASC', 'DC', 'MC', 'IC'] as const;
export type AngleId = typeof ANGLE_IDS[number];
export const isAngle = (id: BodyId): id is AngleId => (ANGLE_IDS as readonly string[]).includes(id);

/**
 * Direction. The slower planet acts on the faster one (the usual modern reading:
 * "Saturn restricts the Sun"). Typical speed, fastest first. Angles always receive.
 * Nodes and Lilith are slow points.
 */
export const SPEED_RANK: Record<BodyId, number> = {
  ASC: -1, MC: -1, DC: -1, IC: -1, Moon: 0, Mercury: 1, Venus: 2, Sun: 3, Mars: 4, Lilith: 4.5,
  Jupiter: 5, NorthNode: 5.5, SouthNode: 5.5, Saturn: 6, Uranus: 7, Neptune: 8, Pluto: 9,
};
export const whoActs = (a: BodyId, b: BodyId): 'a' | 'b' | null =>
  SPEED_RANK[a] === SPEED_RANK[b] ? null : SPEED_RANK[a] > SPEED_RANK[b] ? 'a' : 'b';

/** Distance from exact, for an aspect of the given angle, between two longitudes */
const orbOf = (l1: number, l2: number, angle: number) => Math.abs(Math.abs(norm(l1 - l2 + 180) - 180) - angle);

/**
 * Applying or separating: step both points forward a little in time by their daily motion
 * and see whether the orb shrinks. Null when neither point moves (or an angle is involved).
 */
export function applyingOf(p: Point, q: Point, angle: number, pMoves = true, qMoves = true): boolean | null {
  if (isAngle(p.id) || isAngle(q.id)) return null;
  const sp = pMoves ? p.speed ?? 0 : 0, sq = qMoves ? q.speed ?? 0 : 0;
  if (Math.abs(sp - sq) < 1e-6) return null;
  const dt = 0.01;
  const now = orbOf(p.lon, q.lon, angle), next = orbOf(p.lon + sp * dt, q.lon + sq * dt, angle);
  if (Math.abs(next - now) < 1e-9) return null;
  return next < now;
}
