import type { Aspect, AspectId, BodyId, Settings } from './types';

/**
 * The three axes: each pair of points sits exactly opposite, so an aspect to one end
 * is always matched by an aspect to the other (square ↔ square, trine ↔ sextile, conjunction ↔ opposition).
 * Listing both says the same thing twice.
 */
export const AXIS_OF: Partial<Record<BodyId, BodyId>> = { DC: 'ASC', IC: 'MC', SouthNode: 'NorthNode' };
/** the end that names the axis (Ascendant, Midheaven, North Node), or the point itself */
export const axisKey = (id: BodyId): BodyId => AXIS_OF[id] ?? id;
export const onAxis = (id: BodyId) => ['ASC', 'DC', 'MC', 'IC', 'NorthNode', 'SouthNode'].includes(id);
export const AXIS_NAME: Partial<Record<BodyId, string>> = { ASC: 'AC–DC axis', MC: 'MC–IC axis', NorthNode: 'nodal axis' };

/** what an aspect to one end of an axis looks like from the other end */
export const MIRROR_TYPE: Record<AspectId, AspectId> = {
  conjunction: 'opposition', opposition: 'conjunction', square: 'square', trine: 'sextile', sextile: 'trine',
  quincunx: 'semisextile', semisextile: 'quincunx', semisquare: 'sesquiquadrate', sesquiquadrate: 'semisquare', quintile: 'quintile',
};

/** Whether an axis is switched on for aspects (Aspects → Angles and Nodes). Everything else always is. */
export function axisOn(id: BodyId, s: Pick<Settings, 'aspectsToAcAxis' | 'aspectsToMcAxis' | 'aspectsToNodes'>): boolean {
  switch (axisKey(id)) {
    case 'ASC': return s.aspectsToAcAxis;
    case 'MC': return s.aspectsToMcAxis;
    case 'NorthNode': return s.aspectsToNodes;
    default: return true;
  }
}

/** Two aspects are mirrors of each other when they join the same points once each axis is read as one. */
export const mirrorKey = (a: Aspect, cross: boolean) => {
  const x = axisKey(a.a), y = axisKey(a.b);
  return cross || x <= y ? `${x}|${y}` : `${y}|${x}`;
};

/**
 * One line per contact. When both ends of an axis are in the list, keep the one that reads best:
 * a conjunction goes to the end it sits on; otherwise the Ascendant, Midheaven or North Node end;
 * a tie goes to the tighter orb. An aspect whose mirror is out of orb (or hidden) is kept as it is.
 */
export function collapseMirrors(list: Aspect[], cross: boolean, ends?: Settings['axisEnds']): Aspect[] {
  // an axis set to one end: lines go there whatever the aspect
  const fixed = (id: BodyId) => { const p = ends?.[axisKey(id) as keyof Settings['axisEnds']]; return p && p !== 'auto' ? p : undefined; };
  const prefers = (a: Aspect) => [a.a, a.b].filter((e) => onAxis(e) && fixed(e) === e).length;
  const auto = (a: Aspect) => [a.a, a.b].every((e) => !onAxis(e) || !fixed(e));
  const groups = new Map<string, Aspect[]>();
  for (const a of list) {
    const k = mirrorKey(a, cross);
    groups.set(k, [...(groups.get(k) ?? []), a]);
  }
  const keep = new Set<string>();
  for (const g of groups.values()) {
    const primaryEnds = (a: Aspect) => +!AXIS_OF[a.a] + +!AXIS_OF[a.b];
    const conj = (a: Aspect) => +(a.type === 'conjunction' && auto(a));
    const best = [...g].sort((x, y) => prefers(y) - prefers(x) || conj(y) - conj(x) || primaryEnds(y) - primaryEnds(x) || x.orb - y.orb)[0];
    keep.add(best.id);
  }
  return list.filter((a) => keep.has(a.id));
}
