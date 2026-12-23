/**
 * What counts. One set of aspects, decided once from the user's settings, that every view reads:
 * the wheel, the aspect list and grid, info cards, patterns, repeated contacts, summaries and exports.
 * Nothing a setting leaves out comes back anywhere else. The only trace of it is the count of what
 * was left out (the aspect list) and the description of the model (summary and export).
 */
import type { Aspect, BodyId, ComputedChart, Point, Settings } from '../astro/types';
import { isAngle, natalAspects, synastryAspects } from '../astro/aspects';
import { type AxisEnds, MAIN_ENDS, axisOn, collapseMirrors, mainEndContacts, mirrorKey, onAxis } from '../astro/axes';
import { findPatterns, findStacks, type Pattern, type Stack } from '../astro/patterns';
import { computeIntensity } from './intensity';
import { findEcho, isEchoPair } from './echo';
import { POINTS } from '../data/meanings';

export type Mode = 'natal' | 'synastry' | 'transits' | 'sky' | 'composite';

/** the personal points, for the "Which contacts count" setting */
export const INNER = new Set<BodyId>(['Sun', 'Moon', 'Mercury', 'Venus', 'Mars', 'ASC', 'MC', 'DC', 'IC']);
const OTHER_END: Partial<Record<BodyId, BodyId>> = { ASC: 'DC', DC: 'ASC', MC: 'IC', IC: 'MC', NorthNode: 'SouthNode', SouthNode: 'NorthNode' };

export const contactFilter = (s: Pick<Settings, 'aspectPlanets'>) => (a: { a: BodyId; b: BodyId }) => s.aspectPlanets === 'all'
  || (s.aspectPlanets === 'touches' ? INNER.has(a.a) || INNER.has(a.b) : INNER.has(a.a) && INNER.has(a.b));

/** the share of contacts the strength setting keeps (at least three) */
const KEEP = { all: 1, hideWeak: 2 / 3, strongest: 0.25 } as const;

export interface CountInput { A: ComputedChart; B?: ComputedChart; mode: Mode; s: Settings }

export interface Counted {
  /** points drawn as glyphs and listed in placements */
  shownA: Point[]; shownB?: Point[];
  /** points that take part in aspects: the shown ones, plus an axis's hidden end while its other end is shown */
  aspA: Point[]; aspB?: Point[];
  /** the main list (the chart's own aspects, or the cross-aspects), both ends of each axis */
  raw: Aspect[];
  /** one line per contact unless mirrored aspects are on: the wheel, the aspect list, the grid, the cards */
  lines: Aspect[];
  /** one line per contact whatever mirrored aspects says: what gets counted. Drawing both ends never counts a contact twice. */
  contacts: Aspect[];
  /** each chart's own aspects, both ends of each axis (in a single chart, the same as raw) */
  natalA: Aspect[]; natalB?: Aspect[];
  patterns: Pattern[]; stacks: Stack[];
  /** every contact the chart makes with the orbs and aspect types, and how many each setting left out */
  total: number; hidden: [string, number][];
  /** a filter that depends on the rest of the chart (contacts, strength) is on: "many / no X" notes would describe it, not the chart */
  relative: boolean;
  /** what the settings leave out, in words (summary and export) */
  leftOut: string[];
  /** which end of each axis lines are drawn to */
  ends: AxisEnds;
}

export function computeCounted({ A, B, mode, s }: CountInput): Counted {
  const single = !B;
  // the sky's own angles belong to a place: never in Sky view, nor on the transiting side
  const dropA = (id: BodyId) => mode === 'sky' && isAngle(id);
  const dropB = (id: BodyId) => mode === 'transits' && isAngle(id);
  const shownOf = (c: ComputedChart, drop: (id: BodyId) => boolean) => c.points.filter((p) => !!s.planets[p.id] && !drop(p.id));
  // an axis takes part while it's switched on and either end is shown: hiding the DC hides its glyph, not the AC–DC axis
  const axisShown = (id: BodyId) => !!s.planets[id] || !!s.planets[OTHER_END[id]!];
  const aspects = (id: BodyId) => (onAxis(id) ? axisOn(id, s) && axisShown(id) : !!s.planets[id] && (id !== 'Lilith' || s.aspectsToLilith));
  const aspOf = (c: ComputedChart, drop: (id: BodyId) => boolean) => c.points.filter((p) => !drop(p.id) && aspects(p.id));
  const shownA = shownOf(A, dropA), shownB = B ? shownOf(B, dropB) : undefined;
  const aspA = aspOf(A, dropA), aspB = B ? aspOf(B, dropB) : undefined;

  // lines go to the AC, MC and North Node, or to the other end while that one is hidden
  const ends: AxisEnds = { ...MAIN_ENDS };
  for (const k of ['ASC', 'MC', 'NorthNode'] as const) {
    const on = [k, OTHER_END[k]!].filter((id) => s.planets[id]);
    if (on.length === 1) (ends as Record<string, string>)[k] = on[0];
  }

  const scale = mode === 'transits' ? 0.4 : 1, cross = !single;
  const natalFull = (c: ComputedChart) => natalAspects(c.points, s.orbMode, s.aspects);
  const echoesOn = mode === 'synastry' && !!B;
  const nA = echoesOn ? natalFull(A) : [], nB = echoesOn ? natalFull(B!) : [];
  const withEcho = (list: Aspect[]) => (echoesOn ? list.map((a) => ({ ...a, echo: findEcho(a, A, B!, s.echoOrb, nA, nB) })) : list);
  const mainOf = (pa: Point[], pb?: Point[]) => withEcho(mainEndContacts(B && pb ? synastryAspects(pa, pb, s.orbMode, s.aspects, scale, mode === 'transits') : natalAspects(pa, s.orbMode, s.aspects), cross));

  const keepContact = contactFilter(s);
  const hideEcho = echoesOn && s.echoes === 'hide';
  /** the strength setting: rank the list's contacts by weight and keep the strongest share */
  const cut = (list: Aspect[], isCross: boolean, pa: Point[], pb?: Point[]) => {
    if (s.strengthCut === 'all' || list.length < 4) return list;
    // weighed at the main ends, so where lines are drawn to never changes what counts
    const one = collapseMirrors(list, isCross, MAIN_ENDS);
    if (one.length < 4) return list;
    const w = computeIntensity({ pointsA: pa, pointsB: pb, aspects: one, orbMode: s.orbMode, orbScale: scale });
    const keep = Math.max(3, Math.ceil(one.length * KEEP[s.strengthCut]));
    const kept = new Set([...one].sort((x, y) => w.aspect(y) - w.aspect(x)).slice(0, keep).map((a) => mirrorKey(a, isCross)));
    return list.filter((a) => kept.has(mirrorKey(a, isCross)));
  };

  const raw = cut(mainOf(aspA, aspB).filter((a) => keepContact(a) && !(hideEcho && a.echo)), cross, aspA, aspB);
  const contacts = collapseMirrors(raw, cross, ends);
  const lines = s.mirrors ? raw : contacts;
  const ownOf = (pts: Point[]) => cut(mainEndContacts(natalAspects(pts, s.orbMode, s.aspects), false).filter(keepContact), false, pts);
  const natalA = single ? raw : ownOf(aspA);
  const natalB = B ? ownOf(aspB!) : undefined;

  // patterns: only from contacts that count. Same-chart pairs in a comparison need that chart's own aspect.
  const key = (p: { id: BodyId; who: 'A' | 'B' }, q: { id: BodyId; who: 'A' | 'B' }) => [`${p.who}${p.id}`, `${q.who}${q.id}`].sort().join('|');
  const pairs = new Set<string>();
  const addPairs = (list: Aspect[], wa: 'A' | 'B', wb: 'A' | 'B') => list.forEach((a) => pairs.add(key({ id: a.a, who: wa }, { id: a.b, who: wb })));
  if (single) addPairs(raw, 'A', 'A');
  else { addPairs(raw.filter((a) => !a.echo), 'A', 'B'); addPairs(natalA, 'A', 'A'); addPairs(natalB!, 'B', 'B'); }
  const inA = new Set(aspA.map((p) => p.id)), inB = new Set((aspB ?? []).map((p) => p.id));
  const patterns = findPatterns({
    A, B,
    visible: (id, who) => (who === 'A' ? inA : inB).has(id),
    include: (id) => (isAngle(id) ? s.patternAngles : ['NorthNode', 'SouthNode', 'Lilith'].includes(id) ? s.patternPoints : true),
    orbMode: s.orbMode, enabled: s.aspects, houses: mode !== 'sky', minors: s.patternMinors, keepPair: keepContact,
    // a pair's own echoes never make its shapes
    skip: (p, q) => !pairs.has(key(p, q)) || (echoesOn && p.who !== q.who && isEchoPair((p.who === 'A' ? p : q).id, (p.who === 'A' ? q : p).id, A, B!, s.echoOrb)),
  });
  const stacks = mode === 'synastry' && B ? findStacks(raw.filter((a) => !a.echo), A, B, s.stackOrb, s.stackMin, s.stackMinors) : [];

  // The count. The total is every contact the chart makes with the orbs and aspect types switched on,
  // every point and axis included. Each contact left out is put down to the first setting that removes it.
  const all = (c: ComputedChart, drop: (id: BodyId) => boolean) => c.points.filter((p) => !drop(p.id));
  const universe = mainOf(all(A, dropA), B ? all(B, dropB) : undefined);
  // a contact to an axis is one contact, drawn to one end or both: mirrored aspects changes the lines, never the count
  const unit = (a: Aspect) => mirrorKey(a, cross);
  const shown = new Set(contacts.map(unit));
  const keptRaw = new Set(raw.map((a) => a.id));
  const why = ['by points you have hidden', 'by "Count aspects to"', 'by the contacts setting', 'as hidden echoes', 'by the strength setting'];
  const pointOut = (id: BodyId) => (onAxis(id) ? !axisShown(id) : !s.planets[id]);
  const countOff = (id: BodyId) => !axisOn(id, s) || (id === 'Lilith' && !s.aspectsToLilith);
  const stage = (a: Aspect) => pointOut(a.a) || pointOut(a.b) ? 0 : countOff(a.a) || countOff(a.b) ? 1
    : !keepContact(a) ? 2 : hideEcho && a.echo ? 3 : keptRaw.has(a.id) ? 5 : 4;
  const groups = new Map<string, Aspect[]>();
  for (const a of universe) groups.set(unit(a), [...(groups.get(unit(a)) ?? []), a]);
  const out = new Map<string, number>();
  for (const [k, g] of groups) {
    if (shown.has(k)) continue;
    // the copy that got furthest decides why (an aspect to a hidden AC whose DC copy was filtered: the filter)
    const r = why[Math.min(4, Math.max(...g.map(stage)))];
    out.set(r, (out.get(r) ?? 0) + 1);
  }
  const hidden = why.filter((r) => out.has(r)).map((r) => [r, out.get(r)!] as [string, number]);

  return {
    shownA, shownB, aspA, aspB, raw, lines, contacts, natalA, natalB, patterns, stacks,
    total: groups.size, hidden, relative: s.aspectPlanets !== 'all' || s.strengthCut !== 'all',
    leftOut: leftOut(s, mode), ends,
  };
}

const shortName = (id: BodyId) => (isAngle(id) ? ({ ASC: 'AC', MC: 'MC', DC: 'DC', IC: 'IC' } as Record<string, string>)[id] : POINTS[id].name);

/** What the settings leave out, in plain words. Aspect types and orbs are described by the orb legend. */
export function leftOut(s: Settings, mode: Mode): string[] {
  const out: string[] = [];
  const axes = [['ASC', 'AC–DC'], ['MC', 'MC–IC'], ['NorthNode', 'nodal']] as const;
  // points hidden: an axis end only counts as hidden when its whole axis is
  const hiddenPts = (Object.keys(s.planets) as BodyId[]).filter((id) => !s.planets[id] && !(onAxis(id))
    && !(mode === 'sky' && isAngle(id)));
  if (hiddenPts.length) out.push(`Hidden points, with all their aspects: ${hiddenPts.map(shortName).join(', ')}.`);
  for (const [k, name] of axes) {
    if (mode === 'sky' && k !== 'NorthNode') continue;
    if (!axisOn(k, s)) out.push(`Aspects to the ${name} axis: switched off.`);
    else if (!s.planets[k] && !s.planets[OTHER_END[k]!]) out.push(`The ${name} axis: both ends hidden, so no aspects to it.`);
  }
  if (s.planets.Lilith && !s.aspectsToLilith) out.push('Aspects to Black Moon Lilith: switched off (it is still placed by sign and house).');
  if (s.aspectPlanets === 'touches') out.push('Only contacts touching a personal point (Sun to Mars, or an angle); contacts between slower planets alone are left out.');
  if (s.aspectPlanets === 'personal') out.push('Only contacts between personal points (Sun to Mars, and the angles).');
  if (mode === 'synastry' && s.echoes === 'hide') out.push('Echoes (contacts that only repeat an aspect one person was born with) are left out.');
  if (s.strengthCut !== 'all') out.push(s.strengthCut === 'strongest'
    ? 'Only the strongest quarter of the aspects (at least three), ranked by weight: aspect type, orb and how personal the points are.'
    : 'The weakest third of the aspects is left out, ranked by weight: aspect type, orb and how personal the points are.');
  return out;
}

/** axis-end points that are hidden only as glyphs: the wheel still draws lines to them */
export const lineOnly = (asp: Point[], shown: Point[]) => asp.filter((p) => !shown.some((q) => q.id === p.id));

