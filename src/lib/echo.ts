/**
 * Synastry "echoes": contacts that only exist because the two people share a planet position.
 *
 * Take a cross-aspect between A's X and B's Y. If B's Y sits within a few degrees of A's own Y,
 * then B's Y is effectively A's Y, and the contact just repeats A's natal X–Y relationship.
 * (Likewise the other way round.) People born close together share their slow planets, so they
 * produce lots of these; people born years apart don't, and their outer-planet contacts stay real.
 *
 * The angles are never used as the shared point: they depend on the minute of birth, not the era.
 */
import type { Aspect, AspectId, BodyId, ComputedChart } from '../astro/types';
import { isAngle } from '../astro/aspects';
import { norm } from '../astro/ephemeris';

export interface Echo {
  /** whose own chart the contact repeats; 'both' when it's the same planet in both charts */
  owner: 'A' | 'B' | 'both';
  /** the planet the two charts share */
  via: BodyId;
  /** degrees between the two copies of that planet */
  gap: number;
  /** the natal aspect it repeats, if the owner's chart has it within orb */
  natal?: { type: AspectId; orb: number };
}

const sep = (x: number, y: number) => { const d = Math.abs(norm(x - y)); return d > 180 ? 360 - d : d; };
const lonOf = (c: ComputedChart, id: BodyId) => c.points.find((p) => p.id === id)?.lon;
const natalBetween = (natal: Aspect[], x: BodyId, y: BodyId) => natal.find((n) => (n.a === x && n.b === y) || (n.a === y && n.b === x));

/** a is a cross-aspect: a.a belongs to A, a.b to B */
export function findEcho(a: Aspect, A: ComputedChart, B: ComputedChart, maxGap: number, natalA: Aspect[], natalB: Aspect[]): Echo | undefined {
  const options: Echo[] = [];
  // B's planet sits on A's own copy of it: repeats A's chart
  if (!isAngle(a.b)) {
    const la = lonOf(A, a.b), lb = lonOf(B, a.b);
    if (la !== undefined && lb !== undefined) {
      const gap = sep(la, lb);
      if (gap <= maxGap) {
        if (a.a === a.b) options.push({ owner: 'both', via: a.b, gap });
        else { const n = natalBetween(natalA, a.a, a.b); options.push({ owner: 'A', via: a.b, gap, natal: n && { type: n.type, orb: n.orb } }); }
      }
    }
  }
  // A's planet sits on B's own copy of it: repeats B's chart
  if (!isAngle(a.a) && a.a !== a.b) {
    const la = lonOf(A, a.a), lb = lonOf(B, a.a);
    if (la !== undefined && lb !== undefined) {
      const gap = sep(la, lb);
      if (gap <= maxGap) { const n = natalBetween(natalB, a.a, a.b); options.push({ owner: 'B', via: a.a, gap, natal: n && { type: n.type, orb: n.orb } }); }
    }
  }
  // the tightest overlap is the best explanation
  return options.sort((x, y) => x.gap - y.gap)[0];
}

/** the same test, by point ids alone: is a contact between A's x and B's y an echo? (used by pattern finding) */
export function isEchoPair(x: BodyId, y: BodyId, A: ComputedChart, B: ComputedChart, maxGap: number) {
  const near = (id: BodyId) => { if (isAngle(id)) return false; const la = lonOf(A, id), lb = lonOf(B, id); return la !== undefined && lb !== undefined && sep(la, lb) <= maxGap; };
  return near(y) || near(x);
}
