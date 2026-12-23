import type { Aspect, AspectId, BodyId, ComputedChart, DecanSystem, Point } from './types';
import { cornersOfPattern, type Member, type Pattern, type Stack } from './patterns';
import { AXIS_OF, axisKey, mirrorKey, readAs } from './axes';
import { ASPECT_INFO, DIGNITY, ELEMENT_FEEL, ELEMENT_PATTERN, HOUSES, MODALITY_PATTERN, PATTERN_INFO, POINTS, SIGNS } from '../data/meanings';
import { decanOf, decanRuler } from './decans';
import { houseOf, norm } from './ephemeris';
import { isAngle } from './aspects';

/**
 * Composes explanations from the atoms in data/meanings.ts.
 * Nothing per-combination is stored: the relationships (dignity, rulership,
 * element/modality, house overlays) are computed here.
 *
 * Text can carry inline links as tokens: ⟦kind:arg|label⟧
 *   p:Moon:A  point (who = A or B)   s:3  sign index   h:7  house   a:<aspect id>
 * InfoCard turns them into clickable links.
 */

export type Selection =
  | { kind: 'point'; id: BodyId; who: 'A' | 'B' }
  | { kind: 'sign'; index: number }
  | { kind: 'house'; n: number }
  | { kind: 'aspect'; id: string }
  | { kind: 'pattern'; key: string };

export interface Section { label: string; tone?: 'planet' | 'sign' | 'house' | 'aspect'; text: string; chips?: string[]; /** shown as a bulleted list under the text */ items?: string[] }
export interface Explanation { title: string; glyph: string; subtitle: string; sections: Section[] }

export interface Ctx {
  A: ComputedChart; nameA: string;
  B?: ComputedChart; nameB?: string;
  aspects: Aspect[];
  decanSystem: DecanSystem;
  privacy?: boolean;
  /** chart A is not a person: the current sky, or a composite (the relationship) */
  subject?: 'sky' | 'relationship';
  /** chart B is today's sky moving over chart A */
  transit?: boolean;
  patterns?: Pattern[];
  /** synastry: planets hit by three or more of the other person's planets */
  stacks?: Stack[];
  /** how close a contact must be to count towards a main thread */
  stackOrb?: number;
  /** tight minor aspects count towards repeated contacts */
  stackMinors?: boolean;
}

export const ord = (n: number) => n + (['th', 'st', 'nd', 'rd'][(n % 100 > 10 && n % 100 < 14) ? 0 : n % 10] ?? 'th');
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const signOf = (lon: number) => Math.floor(norm(lon) / 30);
export const fmtDeg = (lon: number) => {
  const l = norm(lon); let d = Math.floor(l % 30), m = Math.round((l % 1) * 60);
  if (m === 60) { m = 0; d += 1; }
  return `${d}°${String(m).padStart(2, '0')}′ ${SIGNS[signOf(l)].name}`;
};

/* ---- link tokens ---- */
const lp = (id: BodyId, who: 'A' | 'B' = 'A', label = POINTS[id].name) => `⟦p:${id}:${who}|${label}⟧`;
const ls = (i: number, label = SIGNS[i].name) => `⟦s:${i}|${label}⟧`;
const lh = (n: number, label = `${ord(n)} house`) => `⟦h:${n}|${label}⟧`;
/** aspect link; the type rides along so the link can show the aspect's symbol */
const la = (id: string, label: string, type?: AspectId) => `⟦a:${id}${type ? `~${type}` : ''}|${label}⟧`;
const lx = (key: string, label: string) => `⟦x:${key}|${label}⟧`;
/** strip link tokens (for plain-text uses) */
export const plain = (t: string) => t.replace(/⟦[^|⟧]+\|([^⟧]+)⟧/g, '$1');

/** The sky on its own has no houses: they belong to a place, and the sky alone has none. */
const noHouses = (ctx: Ctx) => ctx.subject === 'sky' && !ctx.B;

/** "the Moon", "the North Node", but plain "Venus" */
const theName = (id: BodyId) => (['Sun', 'Moon', 'NorthNode', 'SouthNode', 'ASC', 'MC', 'DC', 'IC'].includes(id) ? 'the ' : '') + POINTS[id].name;

/* ---- ownership phrasing ---- */
// whose chart is it? "your" (natal), "Sam's" (synastry), "the" (the sky)
const whose = (ctx: Ctx, owner?: string) => (owner ? `${owner}'s` : ctx.subject === 'sky' ? 'the' : ctx.subject === 'relationship' ? "the relationship's" : 'your');
/** "your love nature" -> "Sam's love nature" / "the collective love nature" */
const poss = (noun: string, ctx: Ctx, owner?: string) =>
  owner ? noun.replace(/^your /, `${owner}'s `)
  : ctx.subject === 'sky' ? `the collective ${noun.replace(/\byour /g, '')}`
  : ctx.subject === 'relationship' ? noun.replace(/^your /, "the relationship's ")
  : noun;

function dignityLine(id: BodyId, sign: number): string | null {
  const d = DIGNITY[id]; if (!d) return null;
  const s = ls(sign), p = POINTS[id].name;
  if (d.domicile.includes(sign)) return `${p} rules ${s}, so it is at home here. It acts freely and in character.`;
  if (d.exalt === sign) return `${p} is exalted in ${s}. It is honoured here and tends to show its best side.`;
  if (d.detriment.includes(sign)) return `${p} is in detriment in ${s}, the sign opposite its home. It has to work in a style that does not come naturally, so it can be awkward and also unusually inventive.`;
  if (d.fall === sign) return `${p} is in fall in ${s}. It feels undervalued here and has to earn its confidence.`;
  return null;
}

/** Houses whose cusp sign this planet rules (traditional ruler or modern co-ruler). */
function housesRuled(id: BodyId, chart: ComputedChart): number[] {
  return chart.cusps.map((c, i) => ({ s: SIGNS[signOf(c)], n: i + 1 })).filter(({ s }) => s.ruler === id || s.coRuler === id).map((x) => x.n);
}

const pt = (c: ComputedChart, id: BodyId) => c.points.find((p) => p.id === id);

/** Position text with a linked sign; privacy mode drops the degrees. */
const posText = (lon: number, ctx: Ctx) => {
  const si = signOf(lon);
  if (ctx.privacy) return ls(si);
  const l = norm(lon); let d = Math.floor(l % 30), m = Math.round((l % 1) * 60);
  if (m === 60) { m = 0; d += 1; }
  return `${d}°${String(m).padStart(2, '0')}′ ${ls(si)}`;
};
/** Orbs are hidden in privacy mode for a single chart, kept for synastry/transits. */
const showOrb = (ctx: Ctx) => !ctx.privacy || !!ctx.B;

/* ---- transits and the sky: no person on the sky's side ---- */
/** roughly how long a transit by this planet stays in orb: the main thing that sets transits apart from synastry */
const TRANSIT_LENGTH: Partial<Record<BodyId, string>> = {
  Moon: 'a few hours', Sun: 'a few days', Mercury: 'a few days (longer if it turns retrograde over the spot)', Venus: 'a few days',
  Mars: 'about a week', Jupiter: 'a few weeks, sometimes in passes as it turns retrograde', Saturn: 'a few months, often in two or three passes',
  Uranus: 'many months, usually in two or three passes', Neptune: 'many months, usually in two or three passes', Pluto: 'many months, usually in two or three passes',
  NorthNode: 'a few months', SouthNode: 'a few months', Lilith: 'about two months',
};
/** what a moving planet brings, with no one to own it */
const transitTheme = (id: BodyId) => `Transiting ${POINTS[id].name} brings ${POINTS[id].keywords} to whatever it touches in your chart.`;
const transitLength = (id: BodyId) => TRANSIT_LENGTH[id] ? `A transit from ${theName(id)} lasts ${TRANSIT_LENGTH[id]}.` : '';
/** the sky's own planet, described without a "you" */
const skyDescription = (id: BodyId) => `${cap(theName(id))} stands for ${POINTS[id].keywords}. Its sign sets the tone for how that plays out for everyone right now.`;
/** a point's opening description: personal for a chart, neutral for the sky */
const describe = (id: BodyId, ctx: Ctx, who: 'A' | 'B') => (ctx.subject === 'sky' && !ctx.B) || (ctx.transit && who === 'B') ? (ctx.transit ? transitTheme(id) : skyDescription(id)) : POINTS[id].description;

/** "Moon at 2°03′ Gemini, in your 12th house". Houses link only for chart A (the wheel's houses). */
function placementLine(p: Point, ctx: Ctx, who: 'A' | 'B', owner?: string, linkName = false) {
  const name = linkName ? lp(p.id, who) : POINTS[p.id].name;
  const where = `${name} ${ctx.privacy ? 'in' : 'at'} ${posText(p.lon, ctx)}${p.retro ? ' (retrograde)' : ''}`;
  if (noHouses(ctx)) return where;
  const house = who === 'A' ? lh(p.house) : `${ord(p.house)} house`;
  return `${where}, in ${whose(ctx, owner)} ${house}`;
}

/** one bullet: aspect glyph first, then the aspect and the other point, both clickable */
function aspectItem(a: Aspect, ctx: Ctx, from: BodyId, fromWho: 'A' | 'B') {
  // named as the wheel draws it, except on the card of the end it sits on: the IC's card lists a conjunction
  const fromA = ctx.B ? fromWho === 'A' : axisKey(a.a) === axisKey(from);
  const alt = readAs(a, ctx.aspects), here = (fromA ? alt.a : alt.b) === from && (fromA ? a.a : a.b) !== from, r = here ? alt : a;
  const otherId = fromA ? r.b : r.a, ownEnd = fromA ? r.a : r.b;
  const otherWho: 'A' | 'B' = ctx.B ? (fromWho === 'A' ? 'B' : 'A') : 'A';
  const owner = ctx.transit ? (otherWho === 'B' ? 'transiting ' : 'your ') : ctx.B ? `${otherWho === 'A' ? ctx.nameA : ctx.nameB}'s ` : '';
  const info = ASPECT_INFO[r.type];
  // reached through the other end of an axis (an aspect drawn to the DC, on the Ascendant's card)
  const via = here ? ` · drawn to the ${shortPoint(fromA ? a.a : a.b)}` : (ownEnd !== from ? ` · to the ${shortPoint(ownEnd)}` : '') + onEnd(a, ctx.aspects);
  return `${la(a.id, info.name, r.type)} ${owner}${lp(otherId, otherWho)}${showOrb(ctx) ? ` · ${a.orb.toFixed(1)}°` : ''}${via}${a.echo ? ' · echo' : ''}`;
}
/** the lines that touch a point, including a conjunction to it that is drawn to the other end of its axis */
const touching = (id: BodyId, who: 'A' | 'B', ctx: Ctx) => ctx.aspects.filter((a) => [a, readAs(a, ctx.aspects)]
  .some((x) => (ctx.B ? (who === 'A' ? x.a : x.b) === id : x.a === id || x.b === id)));
const shortPoint = (id: BodyId) => ({ ASC: 'AC', MC: 'MC', DC: 'DC', IC: 'IC' } as Record<string, string>)[id] ?? POINTS[id].name;

/** " · conjunct IC", for a planet on the IC drawn as an opposition to the MC; empty otherwise. Follows the line's own name everywhere. */
export function onEnd(a: Aspect, list: Aspect[]): string {
  const r = readAs(a, list);
  return r === a ? '' : ` · conjunct ${shortPoint(r.a !== a.a ? r.a : r.b)}`;
}

/** why a synastry contact is only an echo of something one person already has */
function echoText(a: Aspect, ctx: Ctx) {
  const e = a.echo!, nA = ctx.nameA, nB = ctx.nameB ?? 'the other person';
  const via = POINTS[e.via].name, gap = `${e.gap.toFixed(1)}°`;
  if (e.owner === 'both')
    return `You were both born with ${lp(e.via, 'A', via)} in nearly the same place (${gap} apart). Everyone born around the same time shares that, so this describes your generation more than the two of you.`;
  const [owner, other] = e.owner === 'A' ? [nA, nB] : [nB, nA];
  const otherPt = e.via === a.a ? a.b : a.a, otherName = POINTS[otherPt].name;
  const repeats = e.natal
    ? `${owner}'s own ${otherName} ${ASPECT_INFO[e.natal.type].name.toLowerCase()} ${via} (${e.natal.orb.toFixed(1)}° in ${owner}'s chart)`
    : `a contact ${owner} nearly has already, between ${otherName} and ${via}`;
  return `${other}'s ${via} sits ${gap} from ${owner}'s own ${via}, so this contact repeats ${repeats}. Anyone born around the same time as ${other} would make it with ${owner}. It switches on ${owner}'s existing pattern rather than saying something about the two of you.`;
}

/** What this placement means for its owner: sign, house, dignity, retrograde, rulership and decan in a few sentences. */
function fitsTogether(p: Point, chart: ComputedChart, who: 'A' | 'B', owner: string | undefined, ctx: Ctx): string {
  const info = POINTS[p.id], si = signOf(p.lon), sign = SIGNS[si], house = HOUSES[p.house - 1];
  const hLink = (label?: string) => (who === 'A' ? lh(p.house, label) : (label ?? `${ord(p.house)} house`));
  const sel = { id: p.id, who };
  // house wording is written for "you"; with a named owner it becomes theirs
  const arena = owner ? house.arena.replace(/\byour\b/g, `${owner}'s`) : house.arena;
  const together: string[] = [];
  if (p.id === 'ASC' && ctx.subject === 'relationship') together.push(`Together you come across ${sign.style}. When people see the two of you as a pair, ${ls(si)} is what they meet first.`);
  else if (p.id === 'MC' && ctx.subject === 'relationship') together.push(`What the relationship builds and shows to the world has a ${ls(si)} flavour (${sign.keywords}), reached through the ${hLink()}: ${house.keywords}.`);
  else if (p.id === 'ASC') together.push(ctx.subject === 'sky'
    ? `Right now ${ls(si)} is rising, so whatever begins at this moment takes on its manner: ${sign.style}.`
    : `${owner ?? 'You'} come${owner ? 's' : ''} across ${sign.style}. People meet ${ls(si)} first, before anything else in the chart.`);
  else if (p.id === 'MC') together.push(ctx.subject === 'sky'
    ? `The Midheaven is in ${ls(si)} right now, giving public events and headlines a ${sign.name} flavour (${sign.keywords}).`
    : `The public role ${owner ?? 'you'} grow${owner ? 's' : ''} into has a ${ls(si)} flavour (${sign.keywords}), and it is reached through the ${hLink()}: ${house.keywords}.`);
  else if (noHouses(ctx)) together.push(`Right now ${theName(p.id)} expresses ${poss(info.noun, ctx, owner)} ${sign.style}.`);
  else together.push(`${cap(theName(p.id))} expresses ${poss(info.noun, ctx, owner)} ${sign.style}, and it plays out ${arena}.`);
  const dig = dignityLine(p.id, si); if (dig) together.push(dig);
  if (p.retro) together.push(`${info.name} is retrograde, which turns it inward: more reflective and second-guessing, slower to show itself.`);
  const ruled = noHouses(ctx) ? [] : housesRuled(p.id, chart);
  if (ruled.length) together.push(`${cap(theName(p.id))} also rules ${whose(ctx, owner)} ${ruled.map((n) => (sel.who === 'A' ? lh(n) : `${ord(n)} house`)).join(' and ')} (${ruled.map((n) => HOUSES[n - 1].keywords).join('; ')}), so how it is doing here feeds directly into ${ruled.length > 1 ? 'those areas' : 'that area'}.`);
  const dIdx = decanOf(p.lon), dRuler = decanRuler(dIdx, ctx.decanSystem);
  // decan ordinal narrows the degree to a 10° band, so privacy mode leaves it out
  if (!ctx.privacy) together.push(`It sits in the ${ord((dIdx % 3) + 1)} decan of ${ls(si)}, sub-ruled by ${lp(dRuler, sel.who)}, which adds a note of ${POINTS[dRuler].keywords}.`);
  return together.join(' ');
}

export function explainPoint(sel: { id: BodyId; who: 'A' | 'B' }, ctx: Ctx): Explanation {
  if (ctx.transit && sel.who === 'B') return explainTransiting(sel.id, ctx);
  const chart = sel.who === 'B' && ctx.B ? ctx.B : ctx.A;
  // transits: your natal chart is "your"; only synastry has two named people
  const owner = ctx.B && !ctx.transit ? (sel.who === 'B' ? ctx.nameB : ctx.nameA) : undefined;
  const p = pt(chart, sel.id)!;
  const info = POINTS[p.id], si = signOf(p.lon), sign = SIGNS[si], house = HOUSES[p.house - 1];
  const hLink = (label?: string) => (sel.who === 'A' ? lh(p.house, label) : (label ?? `${ord(p.house)} house`));
  const sections: Section[] = [];
  sections.push({ label: info.name, tone: 'planet', text: describe(p.id, ctx, sel.who) });
  sections.push({ label: `In ${ls(si)}`, tone: 'sign', text: `${sign.description} Here, ${theName(p.id)} expresses ${poss(info.noun, ctx, owner)} ${sign.style}.` });
  if (p.id !== 'ASC' && !noHouses(ctx)) sections.push({ label: `In the ${hLink()}`, tone: 'house', text: house.description });

  sections.push({ label: 'How it fits together', text: fitsTogether(p, chart, sel.who, owner, ctx) });

  // Synastry: overlay into the other person's houses (transits have no second set of houses to read)
  if (ctx.B && !ctx.transit) {
    const other = sel.who === 'A' ? ctx.B : ctx.A, otherName = sel.who === 'A' ? ctx.nameB : ctx.nameA;
    const h = houseOf(p.lon, other.cusps);
    const hl = sel.who === 'B' ? lh(h) : `${ord(h)} house`;
    sections.push({ label: `In ${otherName}'s chart`, tone: 'house', text: `${owner}'s ${info.name} falls in ${otherName}'s ${hl}. ${otherName} feels ${owner}'s ${info.keywords} ${HOUSES[h - 1].arena}.` });
  }

  const inPatterns = (ctx.patterns ?? []).filter((pt) => pt.members.some((m) => m.id === p.id && m.who === sel.who));
  if (inPatterns.length) sections.push({ label: 'Part of a pattern', tone: 'aspect', text: '', items: inPatterns.map((pt) => {
    const cs = cornersOfPattern(pt), me = (m: Member) => m.id === p.id && m.who === sel.who;
    const mine = cs.find((c) => c.some(me))!, partners = mine.filter((m) => !me(m));
    const others = cs.filter((c) => c !== mine).map((c) => cornerName(c, ctx));
    const role = pt.apex && mine.includes(pt.apex) ? `, as its ${FOCAL[pt.type]}` : '';
    const shared = partners.length ? `, sharing a corner with ${listJoin(partners.map((m) => memberName(m, ctx)))}` : '';
    return `${lx(pt.key, `${aOrAn(PATTERN_INFO[pt.type].name)} ${PATTERN_INFO[pt.type].name}`)} with ${listJoin(others)}${role}${shared}.`;
  }) });
  // Contacts in three groups: the ones a main thread counts, the other real ones, and echoes last.
  const stack = (ctx.stacks ?? []).find((s) => s.target.who === sel.who && axisKey(s.target.id) === axisKey(p.id));
  const otherName = sel.who === 'A' ? ctx.nameB : ctx.nameA;
  const mine = touching(p.id, sel.who, ctx);
  const counted = stack?.via ?? [];
  const isCounted = (a: Aspect) => counted.some((c) => c.id === a.id);
  const rest = mine.filter((a) => !isCounted(a) && !a.echo), echoes = mine.filter((a) => a.echo);
  const item = (a: Aspect) => aspectItem(a, ctx, p.id, sel.who);
  if (stack) {
    const orbText = `${ctx.stackOrb ?? 4}°`;
    sections.push({ label: 'A main thread', tone: 'aspect', text: `${stack.via.length} of ${otherName}'s points reach this ${info.name} closely (a conjunction, opposition, square, trine or sextile within ${orbText}${ctx.stackMinors ? ', or a minor aspect within 1°' : ''}). That makes it one of the threads the relationship keeps coming back to: ${poss(info.noun, ctx, owner)} keeps getting switched on.`, items: counted.map(item) });
  }
  if (rest.length) sections.push({ label: stack ? 'Other contacts' : ctx.transit ? 'Transits it is receiving' : ctx.B ? 'Contacts with the other chart' : 'Aspects', tone: 'aspect', text: stack ? (ctx.stackMinors ? 'Wider aspects, or minor ones over 1°: real, but not part of the thread.' : 'Wider, or minor aspects: real, but not part of the thread.') : '', items: rest.map(item) });
  if (echoes.length) sections.push({ label: 'Echoes', tone: 'aspect', text: 'These only repeat an aspect one of you was born with, because you share a planet position. Background, not the pair.', items: echoes.map((a) => item(a).replace(/ · echo$/, '')) });
  // the DC, IC and South Node: most of their axis's aspects are drawn to the other end, and listed on its card
  const main = AXIS_OF[p.id];
  if (main && touching(main, sel.who, ctx).some((a) => !mine.some((m) => mirrorKey(m, !!ctx.B) === mirrorKey(a, !!ctx.B)))) sections.push({ label: mine.length ? 'Other aspects to this axis' : 'Aspects to this axis', tone: 'aspect', text: `${mine.length ? 'The rest are' : 'They are'} drawn to ${theName(main).replace(POINTS[main].name, lp(main, sel.who))}, the other end of this axis, and listed on its card.` });

  return { title: owner ? `${owner}'s ${info.name}` : ctx.transit ? `Your natal ${info.name}` : info.name, glyph: info.glyph, subtitle: placementLine(p, ctx, sel.who, owner), sections };
}

/** "Mercury at 17°21′ Sagittarius, passing through your 2nd house" (transits read in your natal houses) */
function transitPlace(p: Point, ctx: Ctx) {
  const h = houseOf(p.lon, ctx.A.cusps);
  return { h, line: `${POINTS[p.id].name} ${ctx.privacy ? 'in' : 'at'} ${posText(p.lon, ctx)}${p.retro ? ' (retrograde)' : ''}, passing through your ${lh(h)}` };
}

/** A planet in the sky right now, read against your natal chart. It has no houses or rulerships of its own. */
function explainTransiting(id: BodyId, ctx: Ctx): Explanation {
  const p = pt(ctx.B!, id)!, info = POINTS[id], si = signOf(p.lon), sign = SIGNS[si];
  const { h, line } = transitPlace(p, ctx);
  const sections: Section[] = [
    { label: `Transiting ${info.name}`, tone: 'planet', text: `${transitTheme(id)} ${transitLength(id)}`.trim() },
    { label: `In ${ls(si)}`, tone: 'sign', text: `${sign.description} Passing through it, ${theName(id)} brings its ${info.keywords} ${sign.style}.` },
    { label: `Through your ${lh(h)}`, tone: 'house', text: `${HOUSES[h - 1].description} While it's here, ${theName(id)} stirs ${HOUSES[h - 1].keywords}.` },
  ];
  const dig = dignityLine(id, si); if (dig) sections.push({ label: 'In this sign', text: dig });
  if (p.retro) sections.push({ label: 'Retrograde', text: `${info.name} is retrograde right now: a time to revisit, review and finish, rather than push forward.` });
  const inPatterns = (ctx.patterns ?? []).filter((pt) => pt.members.some((m) => m.id === id && m.who === 'B'));
  if (inPatterns.length) sections.push({ label: 'Part of a pattern', tone: 'aspect', text: '', items: inPatterns.map((pt) => {
    const cs = cornersOfPattern(pt), me = (m: Member) => m.id === id && m.who === 'B';
    const mine = cs.find((c) => c.some(me))!, partners = mine.filter((m) => !me(m));
    const shared = partners.length ? `, sharing a corner with ${listJoin(partners.map((m) => memberName(m, ctx)))}` : '';
    return `${lx(pt.key, `${aOrAn(PATTERN_INFO[pt.type].name)} ${PATTERN_INFO[pt.type].name}`)} with ${listJoin(cs.filter((c) => c !== mine).map((c) => cornerName(c, ctx)))}${shared}.`;
  }) });
  const mine = touching(id, 'B', ctx);
  if (mine.length) sections.push({ label: 'Transits to your chart', tone: 'aspect', text: '', items: mine.map((a) => aspectItem(a, ctx, id, 'B')) });
  return { title: `Transiting ${info.name}`, glyph: info.glyph, subtitle: line, sections };
}

export function aspectLabel(a: Aspect, ctx: Ctx) {
  const n1 = ctx.B ? `${ctx.nameA}'s ${POINTS[a.a].name}` : POINTS[a.a].name;
  const n2 = ctx.B ? `${ctx.nameB}'s ${POINTS[a.b].name}` : POINTS[a.b].name;
  return `${n1} ${ASPECT_INFO[a.type].glyph} ${n2}${showOrb(ctx) ? ` · ${a.orb.toFixed(1)}°` : ''}`;
}

function elementRelation(s1: number, s2: number, type: Aspect['type']): string {
  const a = SIGNS[s1], b = SIGNS[s2];
  const dist = Math.min(norm((s2 - s1) * 30), norm((s1 - s2) * 30)) / 30; // sign distance 0..6
  const expected: Partial<Record<Aspect['type'], number>> = { conjunction: 0, opposition: 6, trine: 4, square: 3, sextile: 2, quincunx: 5, semisextile: 1 };
  const parts: string[] = [];
  if (a.element === b.element) parts.push(`${s1 === s2 ? `Both sit in ${ls(s1)}` : `${ls(s1)} and ${ls(s2)} are both`} ${ELEMENT_FEEL[a.element]}, so they speak the same language.`);
  else if ((['Fire', 'Air'].includes(a.element) && ['Fire', 'Air'].includes(b.element)) || (['Earth', 'Water'].includes(a.element) && ['Earth', 'Water'].includes(b.element)))
    parts.push(`${ls(s1)} (${a.element.toLowerCase()}) and ${ls(s2)} (${b.element.toLowerCase()}) feed each other.`);
  else parts.push(`${ls(s1)} (${a.element.toLowerCase()}) and ${ls(s2)} (${b.element.toLowerCase()}) work in very different ways, which is where the friction or the learning comes from.`);
  if (a.modality === b.modality && a !== b) parts.push(`Both signs are ${a.modality.toLowerCase()}, so neither backs down easily.`);
  if (dist === 6) parts.push(`They are opposite signs: two halves of one axis.`);
  const exp = expected[type];
  if (exp !== undefined && exp !== dist) parts.push(`This is an out-of-sign aspect: the degrees line up but the signs do not, so it is subtler and harder to spot.`);
  return parts.join(' ');
}

/* ---- direction ---- */

/** How each aspect type carries the action from one planet to the other */
const MANNER: Record<Aspect['type'], string> = {
  conjunction: 'directly: the two act as one',
  trine: 'easily, almost without effort',
  sextile: 'helpfully, once it is put to use',
  square: 'under pressure, pushing for action',
  opposition: 'through a push and pull, often played out with other people',
  quincunx: 'awkwardly, needing constant small adjustments',
  semisextile: 'subtly',
  semisquare: 'with a low, nagging friction',
  sesquiquadrate: 'with a restless friction',
  quintile: 'creatively',
};
const EASY = new Set<Aspect['type']>(['trine', 'sextile', 'semisextile', 'quintile']);
const HARD = new Set<Aspect['type']>(['square', 'opposition', 'quincunx', 'semisquare', 'sesquiquadrate']);

/** "your Moon", "Sam's Moon", "the Moon" (sky), "transiting Saturn" — with the planet linked */
function sideName(id: BodyId, side: 'A' | 'B', ctx: Ctx) {
  const link = lp(id, side);
  if (ctx.transit) return side === 'B' ? `transiting ${link}` : `your natal ${link}`;
  if (ctx.B) return `${side === 'A' ? ctx.nameA : ctx.nameB}'s ${link}`;
  if (ctx.subject === 'sky') return `${theName(id).startsWith('the ') ? 'the ' : ''}${link}`; // "Venus", "the Moon"
  return `${whose(ctx)} ${link}`;
}

function directionText(a: Aspect, ctx: Ctx): string {
  const sideB: 'A' | 'B' = ctx.B ? 'B' : 'A';
  const parts: string[] = [];
  if (a.acts == null) {
    parts.push(`Both people bring ${theName(a.a)} here, so it runs both ways: each mirrors the other's ${POINTS[a.a].keywords}.`);
  } else {
    const [actId, actSide, recId, recSide] = a.acts === 'a' ? [a.a, 'A' as const, a.b, sideB] : [a.b, sideB, a.a, 'A' as const];
    // the slower planet (or the moving sky) acts on the faster one
    const actor = ctx.B || ctx.transit ? sideName(actId, actSide, ctx) : lp(actId, actSide, cap(theName(actId)));
    const receiver = sideName(recId, recSide, ctx);
    parts.push(`${cap(actor)} ${POINTS[actId].acts.replace('{x}', receiver)}. It works ${MANNER[a.type]}.`);
  }
  if (a.applying != null) {
    if (ctx.transit) parts.push(a.applying ? 'The transit is applying: still building toward exact, so its effect is on the way.' : 'The transit is separating: past exact, so its effect is easing off.');
    else if (ctx.subject === 'sky') parts.push(a.applying ? 'It is applying: building toward exact over the coming days.' : 'It is separating: already past exact and fading.');
    else parts.push(a.applying ? 'This aspect is applying (the faster planet was still moving toward exact), so its theme tends to keep building over a lifetime.' : 'This aspect is separating (already past exact), so it tends to feel settled, a long-familiar part of the personality.');
  }
  return parts.join(' ');
}

/** Synastry only: a line from each person's side */
function rolesText(a: Aspect, ctx: Ctx): string | null {
  if (!ctx.B || ctx.transit || a.acts == null) return null;
  const [actId, actName, recName] = a.acts === 'a' ? [a.a, ctx.nameA, ctx.nameB] : [a.b, ctx.nameB, ctx.nameA];
  const tone = EASY.has(a.type) ? 'This one usually feels good to both.' : HARD.has(a.type) ? 'It can chafe as much as it helps.' : 'It is strong and hard to ignore.';
  return `${recName} may feel ${POINTS[actId].felt}. ${actName} may end up as ${POINTS[actId].role}. ${tone}`;
}

const SLOW = new Set<BodyId>(['Uranus', 'Neptune', 'Pluto']);
/** Natal only: an aspect between two of the slow outer planets lasts for years, so a whole generation is born with it */
function generationalNote(a: Aspect, ctx: Ctx): string {
  if (ctx.B || ctx.transit || ctx.subject || !SLOW.has(a.a) || !SLOW.has(a.b)) return '';
  return ` ${cap(theName(a.a))} and ${theName(a.b)} move so slowly that this aspect lasts for years, and everyone born around the same time has it. It describes your generation more than you. It becomes personal through the houses these planets sit in and their contacts with your Sun, Moon, Ascendant and inner planets.`;
}

export function explainAspect(id: string, ctx: Ctx): Explanation | null {
  const line = ctx.aspects.find((x) => x.id === id); if (!line) return null;
  // a planet drawn opposite the Midheaven sits on the IC: the card is named for the line, and read at the IC
  const a = readAs(line, ctx.aspects);
  const cA = ctx.A, cB = ctx.B ?? ctx.A;
  const whoB: 'A' | 'B' = ctx.B ? 'B' : 'A';
  const p = pt(cA, a.a)!, q = pt(cB, a.b)!;
  const info = ASPECT_INFO[a.type];
  const ownA = ctx.B && !ctx.transit ? ctx.nameA : undefined, ownB = ctx.B && !ctx.transit ? ctx.nameB : undefined;
  const sky = ctx.subject === 'sky' && !ctx.B;
  const strength = ctx.transit
    ? (a.orb < 1 ? 'Almost exact: the transit is at its strongest now.' : a.orb < 2 ? 'A close orb: clearly felt.' : 'Near the edge of its orb: a background influence.')
    : sky ? (a.orb < 1 ? 'Almost exact: one of the strongest notes in the sky right now.' : a.orb < 3 ? 'A close orb: clearly part of the moment.' : 'A wider orb: a quieter background note.')
    : a.orb < 1 ? 'Almost exact: a strong, automatic pattern, often more obvious to others than to the person.' : a.orb < 3 ? 'A close orb: clearly felt.' : 'A wider orb: weaker, but often easier to notice and work with on purpose.';
  const flipped = a !== line, flipA = a.a !== line.a;
  const end = flipA ? a.a : a.b, drawnTo = flipA ? line.a : line.b;
  const sitter = sideName(flipA ? a.b : a.a, flipA ? whoB : 'A', ctx);
  const sections: Section[] = [
    flipped
      ? { label: `On ${theName(end)}`, tone: 'aspect', text: `${cap(sitter)} is opposite ${theName(drawnTo)} because it sits on ${sideName(end, flipA ? 'A' : whoB, ctx)}, the other end of the same axis. That is one contact, and it means the most where it sits, so it is read here as a conjunction. ${info.description} ${strength}` }
      : { label: info.name, tone: 'aspect', text: `${info.description} ${strength}` },
    ...(a.echo ? [{ label: 'An echo', tone: 'aspect' as const, text: echoText(a, ctx) }] : []),
    // Synastry: what each point is, once, then what it means for each person in their own chart.
    // Elsewhere (one chart, transits): each end with its placement and description.
    ...(ctx.B && !ctx.transit
      ? [
        ...[...new Set([a.a, a.b])].map((id) => ({ label: POINTS[id].name, tone: 'planet' as const, text: POINTS[id].description })),
        { label: lp(a.a, 'A', `${ownA}'s ${POINTS[a.a].name}`), tone: 'planet' as const, text: `${placementLine(p, ctx, 'A', ownA)}. ${fitsTogether(p, cA, 'A', ownA, ctx)}` },
        { label: lp(a.b, whoB, `${ownB}'s ${POINTS[a.b].name}`), tone: 'planet' as const, text: `${placementLine(q, ctx, whoB, ownB)}. ${fitsTogether(q, cB, whoB, ownB, ctx)}` },
      ]
      : ctx.transit ? [
        { label: lp(a.a, 'A', `Your natal ${POINTS[a.a].name}`), tone: 'planet' as const, text: `${placementLine(p, ctx, 'A')}. ${POINTS[a.a].description}` },
        { label: lp(a.b, 'B', `Transiting ${POINTS[a.b].name}`), tone: 'planet' as const, text: `${transitPlace(q, ctx).line}. ${transitTheme(a.b)} ${transitLength(a.b)}`.trim() },
      ] : [
        { label: lp(a.a, 'A', POINTS[a.a].name), tone: 'planet' as const, text: `${placementLine(p, ctx, 'A')}. ${describe(a.a, ctx, 'A')}` },
        { label: lp(a.b, whoB, POINTS[a.b].name), tone: 'planet' as const, text: `${placementLine(q, ctx, whoB)}. ${describe(a.b, ctx, whoB)}` },
      ]),
    { label: 'How it fits together', text: `${ctx.transit
      ? `${cap(POINTS[a.a].noun)} and transiting ${POINTS[a.b].name} ${info.connector}.`
      : `${cap(poss(POINTS[a.a].noun, ctx, ownA))} and ${poss(POINTS[a.b].noun, ctx, ownB)} ${info.connector}.`} ${elementRelation(signOf(p.lon), signOf(q.lon), a.type)}${generationalNote(a, ctx)}` },
    { label: 'Which way it runs', tone: 'aspect', text: directionText(a, ctx) },
  ];
  const roles = rolesText(a, ctx);
  if (roles) sections.push({ label: 'How each of you may feel it', text: roles });
  if (ctx.transit) {
    const h = houseOf(q.lon, ctx.A.cusps);
    sections.push({ label: 'Where you feel it', tone: 'house', text: '', items: [
      `Transiting ${lp(a.b, 'B')}, passing through your ${lh(h)}: ${HOUSES[h - 1].keywords}`,
      `Your ${lp(a.a, 'A')}, in your ${lh(p.house)}: ${HOUSES[p.house - 1].keywords}`,
    ] });
  } else if (ctx.B) {
    const hBinA = houseOf(q.lon, ctx.A.cusps), hAinB = houseOf(p.lon, ctx.B.cusps);
    sections.push({ label: 'House overlays', tone: 'house', text: 'Where this contact is felt.', items: [
      `${ctx.nameB}'s ${lp(a.b, 'B')} in ${ctx.nameA}'s ${lh(hBinA)}: ${HOUSES[hBinA - 1].keywords}`,
      `${ctx.nameA}'s ${lp(a.a, 'A')} in ${ctx.nameB}'s ${ord(hAinB)} house: ${HOUSES[hAinB - 1].keywords}`,
    ] });
  }
  return {
    title: `${POINTS[line.a].name} ${ASPECT_INFO[line.type].name.toLowerCase()} ${POINTS[line.b].name}`,
    glyph: ASPECT_INFO[line.type].glyph,
    subtitle: `${flipped ? `conjunct ${theName(end)}` : info.nature}${showOrb(ctx) ? ` · orb ${a.orb.toFixed(2)}°` : ''}${a.applying === true ? ' · applying' : a.applying === false ? ' · separating' : ''}${ctx.transit ? ' · transit' : ctx.B ? ' · between charts' : ''}${a.echo ? ' · echo' : ''}`,
    sections,
  };
}

/** one line for a point sitting in a sign or house: "Sun: identity, will, vitality, purpose" */
const keywordItem = (id: BodyId, who: 'A' | 'B' = 'A') => `${lp(id, who)}: ${POINTS[id].keywords}`;

export function explainSign(index: number, ctx: Ctx): Explanation {
  const s = SIGNS[index], c = ctx.A;
  const sections: Section[] = [
    { label: s.symbol, tone: 'sign', text: s.metaphor },
    { label: s.name, tone: 'sign', text: `${s.description} What drives it: ${s.drive}.`, chips: s.keywords.split(', ') },
    { label: 'Two sides', tone: 'sign', text: '', items: [`At its best: ${s.best}`, `At its worst: ${s.worst}`] },
  ];
  // Which houses does this sign colour?
  const houses = c.cusps.map((_, i) => i + 1).filter((n) => {
    const a = c.cusps[n - 1], b = c.cusps[n % 12];
    return norm(index * 30 - a) < norm(b - a) || signOf(a) === index;
  });
  if (houses.length && !noHouses(ctx)) sections.push({ label: 'Where it falls', tone: 'house', text: `${s.name} handles things here ${s.style}.`, items: houses.map((n) => `${lh(n)}: ${HOUSES[n - 1].keywords}`) });
  const rulers = [s.ruler, s.coRuler].filter(Boolean) as BodyId[];
  const sky = noHouses(ctx);
  sections.push({ label: rulers.length > 1 ? 'Its rulers' : 'Its ruler', tone: 'planet',
    text: sky ? `${s.name} matters take on the style of the ${rulers.length > 1 ? 'signs its rulers are' : 'sign its ruler is'} in.` : `Anything ${s.name} touches in this chart is steered from where its ${rulers.length > 1 ? 'rulers sit' : 'ruler sits'}.`,
    items: rulers.map((r) => { const rp = pt(c, r)!, rs = signOf(rp.lon); return sky
      ? `${lp(r)} in ${ls(rs)}: ${SIGNS[rs].keywords}`
      : `${lp(r)} in ${ls(rs)}, ${lh(rp.house)}: ${HOUSES[rp.house - 1].keywords}`; }) });
  const inside = c.points.filter((p) => signOf(p.lon) === index && !(sky && isAngle(p.id)));
  if (inside.length) sections.push({ label: `In ${s.name}`, tone: 'planet', text: '', items: inside.map((p) => keywordItem(p.id)) });
  return { title: s.name, glyph: s.glyph, subtitle: `${s.element} · ${s.modality} · ruled by ${rulers.map((r) => lp(r)).join(' & ')}`, sections };
}

export function explainHouse(n: number, ctx: Ctx): Explanation {
  const h = HOUSES[n - 1], c = ctx.A, own = ctx.B && !ctx.transit ? ctx.nameA : undefined;
  const ci = signOf(c.cusps[n - 1]), cuspSign = SIGNS[ci];
  const approach = ctx.subject === 'sky' && !own
    ? `${cap(h.keywords)} are approached ${cuspSign.style} right now.`
    : ctx.subject === 'relationship'
    ? `As a pair, you approach ${h.keywords} ${cuspSign.style}.`
    : `${own ?? 'You'} approach${own ? 'es' : ''} ${h.keywords} ${cuspSign.style}.`;
  const sections: Section[] = [
    { label: h.name, tone: 'house', text: h.description },
    { label: `${ls(ci)} on the cusp`, tone: 'sign', text: `The house opens ${ctx.privacy ? 'in' : 'at'} ${posText(c.cusps[n - 1], ctx)}. ${approach}` },
  ];
  const r = pt(c, cuspSign.ruler)!;
  sections.push({ label: 'Its ruler', tone: 'planet', text: `${lp(r.id)} rules ${ls(ci)}, so it is the ruler of this house. It sits in ${ls(signOf(r.lon))} in the ${lh(r.house)}${r.house === n ? ' (its own house), which keeps this area self-contained and strong' : `, which links ${h.keywords} to ${HOUSES[r.house - 1].keywords}`}.` });
  const inside = c.points.filter((p) => p.house === n && !isAngle(p.id));
  sections.push(inside.length
    ? { label: 'In this house', tone: 'planet', text: '', items: inside.map((p) => keywordItem(p.id)) }
    : { label: 'Empty house', tone: 'planet', text: 'No planets here. An empty house is not a dead one. It runs through its ruler and the sign on its cusp, and tends to be less of a preoccupation.' });
  if (ctx.B) {
    const guests = ctx.B.points.filter((p) => houseOf(p.lon, c.cusps) === n);
    if (guests.length) sections.push(ctx.transit
      ? { label: 'Passing through now', tone: 'planet', text: '', items: guests.map((p) => keywordItem(p.id, 'B')) }
      : { label: `From ${ctx.nameB}'s chart`, tone: 'planet', text: `${ctx.nameB} activates ${ctx.nameA}'s ${h.keywords}.`, items: guests.map((p) => keywordItem(p.id, 'B')) });
  }
  return { title: `${ord(n)} house`, glyph: String(n), subtitle: h.keywords, sections };
}

const FOCAL: Partial<Record<Pattern['type'], string>> = { tsquare: 'apex', yod: 'apex', kite: 'tail', thorshammer: 'apex', boomerang: 'apex' };
const aOrAn = (w: string) => (/^[aeiou]/i.test(w) ? 'An' : 'A');
const listJoin = (xs: string[]) => (xs.length < 3 ? xs.join(' and ') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);
/** a pattern member as a link, with its owner in synastry */
/** a pattern corner: one point, or conjunct points named together ("Sam's Sun + Mercury") */
function cornerName(c: Member[], ctx: Ctx) {
  const same = c.every((m) => m.who === c[0].who);
  return c.map((m, i) => (same && i > 0 ? lp(m.id, m.who) : memberName(m, ctx))).join(' + ');
}

export function memberName(m: { id: BodyId; who: 'A' | 'B' }, ctx: Ctx) {
  return ctx.transit ? `${m.who === 'B' ? 'transiting' : 'your'} ${lp(m.id, m.who)}` : ctx.B ? `${m.who === 'A' ? ctx.nameA : ctx.nameB}'s ${lp(m.id, m.who)}` : lp(m.id, m.who);
}

export function explainPattern(key: string, ctx: Ctx): Explanation | null {
  const pt = (ctx.patterns ?? []).find((x) => x.key === key); if (!pt) return null;
  const info = PATTERN_INFO[pt.type];
  const houses = !noHouses(ctx);
  const where = (m: { id: BodyId; who: 'A' | 'B'; lon: number; house: number }) => {
    const h = m.who === 'B' && ctx.B ? houseOf(m.lon, ctx.A.cusps) : m.house; // houses are always read in chart A
    const si = signOf(m.lon);
    const focal = pt.apex && pt.apex.id === m.id && pt.apex.who === m.who && FOCAL[pt.type] ? ` · ${FOCAL[pt.type]}` : '';
    return `${memberName(m, ctx)} ${ls(si)}${houses && m.id !== 'ASC' ? ` (${lh(h, String(h))})` : ''}${focal}`;
  };
  const sections: Section[] = [{ label: info.name, tone: 'aspect', text: info.description }];
  const cs = cornersOfPattern(pt);
  const paired = pt.type !== 'stellium' && cs.some((c) => c.length > 1);
  sections.push({ label: 'Who is in it', tone: 'planet', text: paired ? 'Points joined with + are conjunct, so they share one corner and act together there.' : '', items: pt.type === 'stellium' ? pt.members.map(where) : cs.map((c) => c.map(where).join(' + ')) });
  if (pt.type === 'stellium') {
    const s = pt.sign != null ? SIGNS[pt.sign] : undefined;
    const parts: string[] = [];
    if (s) parts.push(`Everything here is done ${s.style}.`);
    if (pt.house && houses) parts.push(`${s ? 'They all sit in' : 'All in'} the ${lh(pt.house)}, so ${HOUSES[pt.house - 1].keywords} take up a lot of ${whose(ctx)} attention.`);
    parts.push(`They blend: ${listJoin(pt.members.map((m) => POINTS[m.id].keywords.split(',')[0]))} all run together here.`);
    sections.push({ label: 'How it fits together', text: parts.join(' ') });
  }
  if (pt.apex) {
    const a = pt.apex, apexCorner = cs.find((c) => c.includes(a)) ?? [a], others = cs.filter((c) => c !== apexCorner).flat();
    const h = a.who === 'B' && ctx.B ? houseOf(a.lon, ctx.A.cusps) : a.house;
    const arena = houses && a.id !== 'ASC' ? ` It plays out ${HOUSES[h - 1].arena}.` : '';
    sections.push({ label: `The ${FOCAL[pt.type]}: ${lp(a.id, a.who)}`, tone: 'planet', text: `${cap(cornerName(apexCorner, ctx))} ${apexCorner.length > 1 ? 'are' : 'is'} ${info.focal}. What ${listJoin(others.map((m) => memberName(m, ctx)))} stir up gets channelled through ${theName(a.id)} (${POINTS[a.id].keywords}).${arena}` });
  }
  if (pt.empty?.filled) {
    const f = pt.empty.filled;
    sections.push({ label: 'Opposite the apex', tone: 'sign', text: `The point opposite the apex, in ${ls(signOf(pt.empty.lon))}, isn't empty: ${memberName({ id: f.id, who: f.who } as Member, ctx)} sits ${f.gap.toFixed(1)}° from it. It doesn't square both ends closely enough to make a grand cross, but the balancing energy a T-square usually lacks is already there in the chart.` });
  } else if (pt.empty) {
    sections.push({ label: 'The empty point', tone: 'sign', text: `Opposite the apex, ${ls(signOf(pt.empty.lon))}${houses ? ` in the ${lh(pt.empty.house)}` : ''} is empty. Building that sign's qualities (${SIGNS[signOf(pt.empty.lon)].keywords})${houses ? ` in that area of life (${HOUSES[pt.empty.house - 1].keywords})` : ''} is the classic way to balance a T-square.` });
  }
  const notes: string[] = [];
  if (pt.modality && (pt.type === 'tsquare' || pt.type === 'grandcross')) notes.push(MODALITY_PATTERN[pt.modality]);
  if (pt.type === 'grandtrine' || pt.type === 'kite') notes.push(pt.element ? ELEMENT_PATTERN[pt.element] : 'Its corners are not all in one element, so the ease is real but less obvious.');
  if (pt.cross) {
    const who = (w: 'A' | 'B') => pt.members.filter((m) => m.who === w).map((m) => lp(m.id, m.who));
    notes.push(ctx.transit
      ? 'This pattern exists only while the sky is in this position: it switches on for a while, then passes.'
      : `It only exists between the two charts, so it switches on when you are together. ${ctx.nameA} brings ${listJoin(who('A'))}; ${ctx.nameB} brings ${listJoin(who('B'))}.`);
  }
  if (notes.length) sections.push({ label: 'Notes', text: notes.join(' ') });
  return {
    title: info.name, glyph: info.symbol,
    subtitle: `${paired ? `${cs.length} corners, ` : ''}${pt.members.length} ${pt.type === 'stellium' && pt.sign != null ? `points in ${ls(pt.sign)}` : pt.type === 'stellium' ? `points in the ${ord(pt.house!)} house` : 'points'}${pt.modality && (pt.type === 'tsquare' || pt.type === 'grandcross') ? ` · ${pt.modality.toLowerCase()}` : ''}${pt.element && (pt.type === 'grandtrine' || pt.type === 'kite') ? ` · ${pt.element.toLowerCase()}` : ''}${pt.cross ? ' · between charts' : ''}`,
    sections,
  };
}

export function explain(sel: Selection, ctx: Ctx): Explanation | null {
  const ex = (() => {
    switch (sel.kind) {
      case 'pattern': return explainPattern(sel.key, ctx);
      case 'point': return explainPoint(sel, ctx);
      case 'aspect': return explainAspect(sel.id, ctx);
      case 'sign': return explainSign(sel.index, ctx);
      case 'house': return explainHouse(sel.n, ctx);
    }
  })();
  // the sky on its own is nobody's chart: the library's "you" becomes people in general
  if (!ex || sel.kind === 'sign' || !(ctx.subject === 'sky' && !ctx.B)) return ex;
  return { ...ex, sections: ex.sections.map((x) => ({ ...x, text: impersonal(x.text), items: x.items?.map(impersonal) })) };
}

/** "you" -> "people", "your" -> "their", outside link tokens */
function impersonal(t: string): string {
  return t.split(/(⟦[^⟧]*⟧)/).map((part) => (part.startsWith('⟦') ? part : part
    .replace(/\byourselves\b/g, 'themselves').replace(/\byourself\b/g, 'themselves')
    .replace(/\bYour\b/g, 'Their').replace(/\byour\b/g, 'their')
    .replace(/\bYou\b/g, 'People').replace(/\byou\b/g, 'people'))).join('');
}
