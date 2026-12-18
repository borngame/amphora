import type { Aspect, BodyId, ComputedChart, SavedChart } from '../astro/types';
import { AXIS_NAME, axisKey, collapseMirrors, mirrorKey } from '../astro/axes';
import { ASPECT_INFO, HOUSES, POINTS, SIGNS, type Element, type Modality } from '../data/meanings';
import { fmtDeg } from '../astro/interpret';
import { houseOf, norm } from '../astro/ephemeris';
import { ASPECTS, ORB_SCALE, LUMINARY_BONUS, aspectDef, isAngle } from '../astro/aspects';
import type { OrbMode } from '../astro/types';

const signOf = (l: number) => Math.floor(norm(l) / 30);
const ord = (n: number) => n + (['th', 'st', 'nd', 'rd'][(n % 100 > 10 && n % 100 < 14) ? 0 : n % 10] ?? 'th');
const BALANCE: BodyId[] = ['Sun', 'Moon', 'Mercury', 'Venus', 'Mars', 'Jupiter', 'Saturn', 'Uranus', 'Neptune', 'Pluto', 'ASC'];
const HS_NAME = { placidus: 'Placidus', whole: 'Whole Sign', equal: 'Equal', porphyry: 'Porphyry' } as const;

export interface Summary {
  placements: { id: BodyId; name: string; pos: string; house: number; retro: boolean }[];
  elements: Record<Element, BodyId[]>;
  modalities: Record<Modality, BodyId[]>;
  /** coRuler: the modern ruler of Scorpio, Aquarius or Pisces, read alongside the traditional one */
  rulers: { house: number; cuspSign: string; ruler: string; rulerSign: string; rulerHouse: number; coRuler?: { name: string; sign: string; house: number } }[];
  chartRuler: string;
  /** the Ascendant sign's modern co-ruler, when it has one */
  chartCoRuler?: string;
  /** weighted scores: Sun, Moon, Ascendant 3; Mercury, Venus, Mars 2; Jupiter to Pluto 1 */
  elementScore: Record<Element, number>;
  modalityScore: Record<Modality, number>;
  /** one-line readings of a dominant or missing element / modality */
  balanceNotes: string[];
}

/** noAngles: leave the Ascendant out of the balance (the sky on its own has no Ascendant) */
/** `counts`: the points the user's settings keep; hidden ones leave the placements and the balance */
export function buildSummary(c: ComputedChart, noAngles = false, basic = false, counts: (id: BodyId) => boolean = () => true): Summary {
  const elements = { Fire: [], Earth: [], Air: [], Water: [] } as Record<Element, BodyId[]>;
  const modalities = { Cardinal: [], Fixed: [], Mutable: [] } as Record<Modality, BodyId[]>;
  for (const p of c.points.filter((x) => BALANCE.includes(x.id) && counts(x.id) && !(noAngles && x.id === 'ASC'))) {
    const s = SIGNS[signOf(p.lon)]; elements[s.element].push(p.id); modalities[s.modality].push(p.id);
  }
  const rulers = c.cusps.map((cusp, i) => {
    const s = SIGNS[signOf(cusp)], r = c.points.find((p) => p.id === s.ruler)!;
    // a house's ruler is a fact of the sign, so it is named even if hidden; a hidden modern co-ruler is left out
    const co = s.coRuler && counts(s.coRuler) && c.points.find((p) => p.id === s.coRuler);
    return {
      house: i + 1, cuspSign: s.name, ruler: POINTS[s.ruler].name, rulerSign: SIGNS[signOf(r.lon)].name, rulerHouse: r.house,
      ...(co ? { coRuler: { name: POINTS[co.id].name, sign: SIGNS[signOf(co.lon)].name, house: co.house } } : {}),
    };
  });
  return {
    placements: c.points.filter((p) => counts(p.id) && !(noAngles && isAngle(p.id)) && p.id !== 'DC' && p.id !== 'IC') /* DC and IC are just AC and MC turned around */.map((p) => ({ id: p.id, name: POINTS[p.id].name, pos: fmtDeg(p.lon), house: p.house, retro: p.retro })),
    elements, modalities, rulers, chartRuler: rulers[0].ruler, chartCoRuler: rulers[0].coRuler?.name,
    ...balance(elements, modalities, basic),
  };
}

/* ---- weighted balance ----
 * The Sun, Moon, Ascendant and personal planets say more about temperament than the
 * slow outer planets, which whole generations share. */
export const BALANCE_WEIGHT: Partial<Record<BodyId, number>> = { Sun: 3, Moon: 3, ASC: 3, Mercury: 2, Venus: 2, Mars: 2, Jupiter: 1, Saturn: 1, Uranus: 1, Neptune: 1, Pluto: 1 };
const ELEMENT_STRONG: Record<Element, string> = {
  Fire: 'Fire leads: spontaneous, confident and quick to act; the risks are burning out and running over quieter people.',
  Earth: 'Earth leads: practical, patient and focused on what is real and useful; the risks are narrowness and measuring self-worth by output.',
  Air: 'Air leads: thinking, talking and connecting, and a lot of life is lived in ideas; the risks are thinking instead of acting, and frayed nerves.',
  Water: 'Water leads: feeling comes first; intuitive and deeply affected by other people, and easily swamped without good boundaries.',
};
const ELEMENT_WEAK: Record<Element, string> = {
  Fire: 'Little Fire: confidence, enthusiasm and faith that things will work out may need to be kindled on purpose, and setbacks can linger. A strong Sun or Mars makes up for some of it.',
  Earth: 'Little Earth: practical limits, routine and the needs of the body are easy to ignore until they force themselves on you. A strong Saturn makes up for some of it.',
  Air: 'Little Air: stepping back to see yourself from outside is hard, and the gap is rarely noticed from the inside. A strong Mercury makes up for some of it.',
  Water: 'Little Water: feelings may be kept at arm\'s length or be hard to put a name to, while still steering things from underneath.',
};
const MODALITY_STRONG: Record<Modality, string> = {
  Cardinal: 'Mostly cardinal: a starter who likes to get things moving, and may leave others to finish them.',
  Fixed: 'Mostly fixed: a sustainer; loyal and persistent, and slow to change course.',
  Mutable: 'Mostly mutable: adaptable and flexible, and easily scattered.',
};
const MODALITY_WEAK: Record<Modality, string> = {
  Cardinal: 'Little cardinal: getting things started may be the hard part.',
  Fixed: 'Little fixed: sticking with one thing for the long haul may be hard.',
  Mutable: 'Little mutable: changing plans midstream may not come easily.',
};

/** basic: every placement counts 1 */
function balance(elements: Record<Element, BodyId[]>, modalities: Record<Modality, BodyId[]>, basic: boolean) {
  const score = (ids: BodyId[]) => ids.reduce((n, id) => n + (basic ? 1 : BALANCE_WEIGHT[id] ?? 0), 0);
  const elementScore = Object.fromEntries(Object.entries(elements).map(([k, v]) => [k, score(v)])) as Record<Element, number>;
  const modalityScore = Object.fromEntries(Object.entries(modalities).map(([k, v]) => [k, score(v)])) as Record<Modality, number>;
  const total = Object.values(elementScore).reduce((a, b) => a + b, 0) || 1;
  const notes: string[] = [];
  // strong: 40% or more of the weight; weak: 10% or less
  for (const [k, v] of Object.entries(elementScore) as [Element, number][]) if (v / total >= 0.4) notes.push(ELEMENT_STRONG[k]);
  for (const [k, v] of Object.entries(elementScore) as [Element, number][]) if (v / total <= 0.1) notes.push(ELEMENT_WEAK[k]);
  for (const [k, v] of Object.entries(modalityScore) as [Modality, number][]) if (v / total >= 0.5) notes.push(MODALITY_STRONG[k]);
  for (const [k, v] of Object.entries(modalityScore) as [Modality, number][]) if (v / total <= 0.1) notes.push(MODALITY_WEAK[k]);
  return { elementScore, modalityScore, balanceNotes: notes };
}

/* ---- aspect profile: which major aspect types dominate, and which are missing ---- */
const MAJOR: Aspect['type'][] = ['conjunction', 'sextile', 'square', 'trine', 'opposition'];
const ASPECT_STRONG: Partial<Record<Aspect['type'], string>> = {
  conjunction: 'Many conjunctions: energies fuse into strong focus, which can be hard to see from the outside.',
  sextile: 'Many sextiles: lively and easily stimulated by new people and ideas; enthusiasm can flare and fade unless something anchors it.',
  square: 'Many squares: driven by friction; restless and determined, and shaped by obstacles.',
  trine: 'Many trines: a lot comes naturally, so the risk is coasting.',
  opposition: 'Many oppositions: life is worked out through other people; sees both sides, and can waver.',
};
const ASPECT_MISSING: Partial<Record<Aspect['type'], string>> = {
  conjunction: 'No conjunctions: the energies stay separate, so focus is spread rather than single-minded.',
  sextile: 'No sextiles: fewer easy openings; opportunities tend to be made, not found.',
  square: 'No squares: little inner friction, which can mean less push; challenge has to come from outside.',
  trine: 'No trines: little feels effortless; strength comes from working at things.',
  opposition: 'No oppositions: fewer inner tugs of war acted out through other people, and less built-in pressure to see yourself through their eyes.',
};

export interface AspectProfile { counts: Partial<Record<Aspect['type'], number>>; notes: string[] }

export function aspectProfile(aspects: Aspect[]): AspectProfile {
  const counts: Partial<Record<Aspect['type'], number>> = {};
  // an aspect to one end of an axis (AC–DC, MC–IC, the nodes) and its mirror at the other end are one contact,
  // counted once, the same way the wheel draws them
  for (const a of collapseMirrors(aspects, aspects.some((x) => x.cross))) counts[a.type] = (counts[a.type] ?? 0) + 1;
  const majors = MAJOR.reduce((n, t) => n + (counts[t] ?? 0), 0);
  const notes: string[] = [];
  if (majors >= 5) {
    const [top, next] = [...MAJOR].sort((x, y) => (counts[y] ?? 0) - (counts[x] ?? 0));
    // a tie for first place says nothing about which kind dominates
    if ((counts[top] ?? 0) / majors >= 0.3 && (counts[top] ?? 0) > (counts[next] ?? 0)) notes.push(ASPECT_STRONG[top]!);
    for (const t of MAJOR) if (!counts[t]) notes.push(ASPECT_MISSING[t]!);
  }
  return { counts, notes };
}

type Line = { a: Aspect; axisA: boolean; axisB: boolean };
/**
 * One line per contact, the same way the wheel draws them: an aspect to one end of an axis (AC–DC, MC–IC,
 * the nodes) and its mirror at the other end share one line. The line is the one collapseMirrors keeps on Auto:
 * a conjunction to the end it sits on, otherwise the Ascendant, Midheaven or North Node end, then the tighter orb.
 * Exports always use Auto: "Draw to" is a choice about the wheel, and a conjunction reads best as a conjunction.
 * `unordered` for one chart's own aspects, where the two ends can come in either order.
 */
function collapseAxes(list: Aspect[], unordered = false): Line[] {
  const cross = !unordered, groups = new Map<string, Aspect[]>();
  for (const a of list) { const k = mirrorKey(a, cross); groups.set(k, [...(groups.get(k) ?? []), a]); }
  const out: Line[] = [];
  for (const g of groups.values()) {
    const rep = collapseMirrors(g, cross)[0];
    // which ends of this point's axis the group reaches; both means the line stands for the axis
    const ends = (id: BodyId, side: 'a' | 'b') => new Set(g.flatMap((x) => (unordered ? [x.a, x.b] : [x[side]])).filter((e) => axisKey(e) === axisKey(id)));
    const many = (id: BodyId, side: 'a' | 'b') => !!AXIS_NAME[axisKey(id)] && ends(id, side).size > 1;
    out.push({ a: rep, axisA: many(rep.a, 'a'), axisB: many(rep.b, 'b') });
  }
  // keep the list's own order (tightest first)
  return out.sort((x, y) => list.indexOf(x.a) - list.indexOf(y.a));
}

const aspLine = (a: Aspect, nameA?: string, nameB?: string, axis?: { axisA: boolean; axisB: boolean }) => {
  const n1 = `${nameA ? nameA + "'s " : ''}${POINTS[a.a].name}`, n2 = `${nameB ? nameB + "'s " : ''}${POINTS[a.b].name}`;
  const notes = [`orb ${a.orb.toFixed(1)}°`];
  const xa = axis?.axisA ? AXIS_NAME[axisKey(a.a)] : undefined, xb = axis?.axisB ? AXIS_NAME[axisKey(a.b)] : undefined;
  // two nodal axes (or two MC–IC axes) in synastry: say whose is whose
  if (xa && xb && xa === xb && nameA && nameB) notes.push(`stands for ${nameA}'s whole ${xa} and ${nameB}'s whole ${xb}`);
  else { const axes = [xa, xb].filter(Boolean); if (axes.length) notes.push(`stands for the whole ${axes.join(' and the ')}`); }
  if (a.applying != null) notes.push(a.applying ? 'applying' : 'separating');
  if (a.acts) notes.push(`${a.acts === 'a' ? n1 : n2} acts on ${a.acts === 'a' ? n2 : n1}`);
  return `- ${n1} ${ASPECT_INFO[a.type].name.toLowerCase()} ${n2} (${notes.join('; ')})`;
};

/** "repeats Alex's own Venus square Neptune (1.0°); the two Neptunes are 0.7° apart" */
function echoNote(a: Aspect, nameA: string, nameB: string) {
  const e = a.echo!, via = POINTS[e.via].name;
  if (e.owner === 'both') return `both were born with ${via} ${e.gap.toFixed(1)}° apart`;
  const owner = e.owner === 'A' ? nameA : nameB, other = POINTS[e.via === a.a ? a.b : a.a].name;
  return `${e.natal ? `repeats ${owner}'s own ${other} ${ASPECT_INFO[e.natal.type].name.toLowerCase()} ${via} (${e.natal.orb.toFixed(1)}°)` : `close to ${owner}'s own ${other}–${via} contact`}; the two ${via}s are ${e.gap.toFixed(1)}° apart`;
}

/** opts set => not a birth chart (the sky, a composite): custom heading, no birth line */
/** profileAsp: the full aspect list, for the "Many trines / No sextiles" notes, which describe the chart, not the current filter */
/**
 * What a small error in the birth time would change: the angles always, the Moon or an angle near a sign line,
 * and planets sitting on a house cusp. Rates are averages (the Moon ~0.55°/hour, the angles ~1° per 4 minutes).
 */
function timeSensitivity(c: ComputedChart): string[] {
  const out = ['The Ascendant, Midheaven, Descendant and IC move about 1° for every 4 minutes of birth time, so contacts to them, and the house placements, are only as reliable as the birth time.'];
  const edge = (lon: number) => { const d = norm(lon) % 30; return d < 15 ? { gap: d, toward: 'earlier', next: SIGNS[(Math.floor(norm(lon) / 30) + 11) % 12].name } : { gap: 30 - d, toward: 'later', next: SIGNS[(Math.floor(norm(lon) / 30) + 1) % 12].name }; };
  const mins = (n: number) => (n < 90 ? `about ${Math.max(1, Math.round(n))} minutes` : `about ${Math.round(n / 60)} hours`);
  const moon = c.points.find((p) => p.id === 'Moon');
  if (moon) { const e = edge(moon.lon); if (e.gap < 1.5) out.push(`The Moon is ${e.gap.toFixed(2)}° from a sign line: a birth ${mins((e.gap / 0.55) * 60)} ${e.toward} would make it a ${e.next} Moon.`); }
  for (const id of ['ASC', 'MC'] as const) {
    const p = c.points.find((x) => x.id === id); if (!p) continue;
    const e = edge(p.lon); if (e.gap < 2) out.push(`The ${POINTS[id].name} is ${e.gap.toFixed(1)}° from a sign line: a birth ${mins(e.gap * 4)} ${e.toward} would put it in ${e.next}.`);
  }
  const near = c.points.filter((p) => !isAngle(p.id)).flatMap((p) => {
    const i = c.cusps.findIndex((cu) => Math.abs(((norm(p.lon - cu) + 180) % 360) - 180) < 1);
    return i < 0 ? [] : [`${POINTS[p.id].name} (${Math.abs(((norm(p.lon - c.cusps[i]) + 180) % 360) - 180).toFixed(1)}° from the ${ord(i + 1)} house cusp)`];
  });
  if (near.length) out.push(`Within 1° of a house cusp, so a few minutes either way could move them to the neighbouring house: ${near.join(', ')}.`);
  return out;
}

/**
 * Planets within 6° of an angle, either side (Arroyo, Handbook ch. 7: a planet that close to the Ascendant
 * on the 12th-house side acts as a 1st-house planet; Forrest and the Gauquelin data agree that angular
 * planets dominate). Planets only: the angles and nodes are left out.
 */
const ANGULAR_ORB = 6;
const PLANETS: BodyId[] = ['Sun', 'Moon', 'Mercury', 'Venus', 'Mars', 'Jupiter', 'Saturn', 'Uranus', 'Neptune', 'Pluto'];
function angularPlanets(c: ComputedChart, counts: (id: BodyId) => boolean = () => true): string[] {
  const asc = c.points.find((p) => p.id === 'ASC'), mc = c.points.find((p) => p.id === 'MC');
  if (!asc || !mc) return [];
  // each angle, and the house a planet just before it sits in
  const angles = [
    { name: 'Ascendant', lon: asc.lon, before: 12, after: 1 },
    { name: 'Descendant', lon: asc.lon + 180, before: 6, after: 7 },
    { name: 'Midheaven', lon: mc.lon, before: 9, after: 10 },
    { name: 'IC', lon: mc.lon + 180, before: 3, after: 4 },
  ];
  const out: string[] = [];
  for (const p of c.points.filter((x) => PLANETS.includes(x.id) && counts(x.id))) {
    for (const an of angles) {
      const d = ((norm(p.lon - an.lon) + 180) % 360) - 180; // signed: negative = before the angle in the zodiac
      if (Math.abs(d) > ANGULAR_ORB) continue;
      const sideHouse = d < 0 ? an.before : an.after;
      // only where the angle is the house cusp (not the MC in Equal or Whole Sign houses) does the angle decide the house
      const onCusp = Math.abs(((norm(c.cusps[an.after - 1] - an.lon) + 180) % 360) - 180) < 0.01;
      const side = onCusp
        ? `${Math.abs(d).toFixed(1)}° on the ${ord(sideHouse)}-house side of the ${an.name}, in the ${ord(p.house)} house` + (p.house !== an.after && d < 0 ? `, but acting like a ${ord(an.after)}-house planet` : '')
        : `${Math.abs(d).toFixed(1)}° from the ${an.name}, in the ${ord(p.house)} house`;
      out.push(`${POINTS[p.id].name}, ${side}`);
    }
  }
  return out;
}

/**
 * The orb limits behind every list, so a reader can tell a tight contact from one at the edge.
 * Only the aspect types switched on are given limits; the others are named as off, so their absence isn't read as a gap.
 */
/**
 * The top of every export: the model the user's settings describe. Everything after it follows them, and the
 * reader is told that what they leave out was left out on purpose, so it isn't read as missing from the chart.
 */
export function modelNote(lines: string[], legend: string): string {
  return '> **The model these lists follow.** Everything below follows the user\'s settings. What they leave out was left out on purpose, not missing from the chart: if a question turns on something left out, say it isn\'t covered here rather than calling it absent.\n'
    + (lines.length ? '>\n' + lines.map((l) => `> - ${l}`).join('\n') + '\n' : '') + '>\n' + legend;
}

export function orbLegend(mode: OrbMode, transit = false, enabled?: Partial<Record<string, boolean>>): string {
  const k = ORB_SCALE[mode] * (transit ? 0.4 : 1);
  const on = ASPECTS.filter((a) => !enabled || enabled[a.id]), off = ASPECTS.filter((a) => enabled && !enabled[a.id]);
  const name = (id: string) => ASPECT_INFO[id as keyof typeof ASPECT_INFO].name.toLowerCase();
  const limits = on.map((a) => `${name(a.id)} ${+(aspectDef(a.id).orb * k).toFixed(1)}°`).join(', ');
  return `> Orb limits: ${limits || 'none'}; ${+(LUMINARY_BONUS * k).toFixed(1)}° more for major aspects to the Sun or Moon.${transit ? ' (Transits use 40% of the natal orbs.)' : ''} An aspect near its limit is real but faint.${off.length ? ` Switched off in the app, so never listed: ${off.map((a) => name(a.id)).join(', ')}.` : ''}\n\n`;
}

/** the slow planets in the weighting note: "Jupiter to Pluto", or just the ones that count */
const SLOW_PLANETS: BodyId[] = ['Jupiter', 'Saturn', 'Uranus', 'Neptune', 'Pluto'];
function slowList(counts: (id: BodyId) => boolean) {
  const on = SLOW_PLANETS.filter(counts);
  if (on.length === SLOW_PLANETS.length) return 'Jupiter to Pluto';
  const names = on.map((id) => POINTS[id].name);
  return names.length < 2 ? names[0] ?? 'the slower planets' : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

/**
 * One chart's export. `natalAsp`: its counted aspects, both ends of each axis. `counts`: the points that count.
 * `profile` false leaves out the "Many / No …" notes (a contacts or strength setting is on, so they'd describe it).
 */
export function chartMarkdown(chart: SavedChart, c: ComputedChart, natalAsp: Aspect[], opts?: { title: string; intro: string[]; noHouses?: boolean }, basic = false, extra: { counts?: (id: BodyId) => boolean; profile?: boolean; exactTime?: boolean } = {}): string {
  const counts = extra.counts ?? (() => true);
  const s = buildSummary(c, !!opts?.noHouses, basic, counts), i = chart.input;
  const L: string[] = [];
  const means = [counts('NorthNode') || counts('SouthNode') ? 'mean nodes' : '', counts('Lilith') ? 'mean Lilith' : ''].filter(Boolean).join(' and ');
  const zodiac = `Tropical zodiac, ${HS_NAME[c.houseSystem]} houses${means ? `, ${means}` : ''}.`;
  if (opts) L.push(`# ${opts.title}`, '', ...opts.intro, zodiac, '');
  else L.push(`# Natal chart: ${chart.name}`, '', `Born ${i.date} at ${i.time} local time (${i.tz}), ${i.place} (${i.lat.toFixed(3)}, ${i.lon.toFixed(3)}).${extra.exactTime ? ' The birth time is exact (from a birth record).' : ''}`, zodiac, '');
  const nh = !!opts?.noHouses;
  const placements = s.placements.filter((p) => !nh || !isAngle(p.id));
  L.push('## Placements', '', nh ? '| Point | Position |' : '| Point | Position | House |', nh ? '|---|---|' : '|---|---|---|');
  placements.forEach((p) => L.push(nh ? `| ${p.name} | ${p.pos}${p.retro ? ' (R)' : ''} |` : `| ${p.name} | ${p.pos}${p.retro ? ' (R)' : ''} | ${p.id === 'ASC' ? '-' : p.house} |`));
  if (!nh) {
    L.push('', '## House cusps', ''); c.cusps.forEach((cu, n) => L.push(`- ${ord(n + 1)}: ${fmtDeg(cu)}`));
    // signs with no cusp of their own sit wholly inside a house
    const cuspSigns = new Set(c.cusps.map((cu) => Math.floor(norm(cu) / 30)));
    const inter = SIGNS.filter((_, i) => !cuspSigns.has(i));
    if (inter.length) L.push('', `Intercepted signs (no house cusp of their own): ${inter.map((x) => x.name).join(' and ')}.`);
  }
  if (!opts && !extra.exactTime) { const t = timeSensitivity(c); if (t.length) L.push('', '## Birth-time sensitivity', '', ...t.map((x) => `- ${x}`)); }
  if (!nh) { const a = angularPlanets(c, counts); if (a.length) L.push('', '## Planets on the angles', '', `Within 6° of the Ascendant, Descendant, Midheaven or IC, on either side of the line: among the loudest planets in the chart${extra.exactTime ? '' : ', and only as reliable as the birth time'}.`, '', ...a.map((x) => `- ${x}`)); }
  L.push('', '## Element and modality balance', '', basic ? 'Basic count: every placement counts 1.' : `Weighted: Sun, Moon and Ascendant count 3; Mercury, Venus and Mars 2; ${slowList(counts)} 1.`, '');
  (Object.keys(s.elements) as Element[]).forEach((e) => L.push(`- ${e}: ${s.elementScore[e]} (${s.elements[e].map((id) => POINTS[id].name).join(', ') || 'none'})`));
  (Object.keys(s.modalities) as Modality[]).forEach((m) => L.push(`- ${m}: ${s.modalityScore[m]} (${s.modalities[m].map((id) => POINTS[id].name).join(', ') || 'none'})`));
  if (s.balanceNotes.length) L.push('', ...s.balanceNotes.map((n) => `- ${n}`));
  if (!nh) L.push('', '## Rulership', '', `Chart ruler: ${s.chartRuler} (rules the Ascendant sign).${s.chartCoRuler ? ` ${s.chartCoRuler} is the modern co-ruler: read its house too, but ${s.chartRuler}'s sign weighs more.` : ''}`, '');
  if (!nh) s.rulers.forEach((r) => L.push(`- ${ord(r.house)} house (${r.cuspSign}) is ruled by ${r.ruler}, in ${r.rulerSign} in the ${ord(r.rulerHouse)} house${r.coRuler ? `; co-ruler ${r.coRuler.name} in ${r.coRuler.sign} in the ${ord(r.coRuler.house)} house` : ''}`));
  L.push('', '## Aspects', '');
  const prof = extra.profile === false ? { notes: [] } : aspectProfile(natalAsp);
  if (prof.notes.length) L.push(...prof.notes.map((n) => `- ${n}`), '');
  collapseAxes(natalAsp, true).forEach((l) => L.push(aspLine(l.a, undefined, undefined, l)));
  return L.join('\n');
}

export function comparisonMarkdown(kind: 'synastry' | 'transits', A: SavedChart, cA: ComputedChart, nameB: string, cB: ComputedChart, cross: Aspect[], whenB?: string, countsA: (id: BodyId) => boolean = () => true, countsB: (id: BodyId) => boolean = () => true): string {
  const L: string[] = [];
  L.push(kind === 'transits' ? `# Transits to ${A.name}'s chart` : `# Synastry: ${A.name} and ${nameB}`, '');
  if (whenB) L.push(`Sky computed for ${whenB}.`, '');
  L.push(`## ${nameB} placements and where they land in ${A.name}'s houses`, '');
  cB.points.filter((p) => countsB(p.id) && (!isAngle(p.id) || kind === 'synastry')).forEach((p) => L.push(`- ${POINTS[p.id].name} ${fmtDeg(p.lon)}${p.retro ? ' (R)' : ''}, in ${A.name}'s ${ord(houseOf(p.lon, cA.cusps))} house (${HOUSES[houseOf(p.lon, cA.cusps) - 1].keywords})`));
  if (kind === 'synastry') {
    // the other direction too: where A lands in B's chart
    L.push('', `## ${A.name} placements and where they land in ${nameB}'s houses`, '');
    cA.points.filter((p) => countsA(p.id)).forEach((p) => L.push(`- ${POINTS[p.id].name} ${fmtDeg(p.lon)}${p.retro ? ' (R)' : ''}, in ${nameB}'s ${ord(houseOf(p.lon, cB.cusps))} house (${HOUSES[houseOf(p.lon, cB.cusps) - 1].keywords})`));
  }
  const real = cross.filter((a) => !a.echo), echoes = cross.filter((a) => a.echo);
  L.push('', '## Cross-aspects', '');
  collapseAxes(real).forEach((l) => L.push(aspLine(l.a, A.name, nameB, l)));
  if (echoes.length) {
    L.push('', '## Echoes (shared positions, not specific to this pair)', '',
      `These contacts exist only because ${A.name} and ${nameB} have a planet in nearly the same place (usually because they were born close together), so each one repeats an aspect one of them already has in their own chart. Anyone born around the same time would make them too.`, '');
    collapseAxes(echoes).forEach((l) => L.push(`${aspLine(l.a, A.name, nameB, l)} — ${echoNote(l.a, A.name, nameB)}`));
  }
  return L.join('\n');
}

/** How the chatbot should read: the nodes' and Lilith's weight from Settings, and the exact birth times saved with the charts. */
export interface ReadOptions {
  /** the nodes and Lilith, by name, where their aspects count in this reading */
  points?: string[];
  /** their tier, from Settings (default: the outer planets') */
  pointWeight?: 'personal' | 'social' | 'outer' | 'weakest';
  /** each chart in the reading, with whether its birth time is exact */
  times?: { name: string; exact: boolean }[];
}

const listOf = (xs: string[]) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);
const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
/** How much the nodes and Lilith weigh: the tier chosen in Settings, so the reading matches the app's Weight. */
function pointRules(o: ReadOptions): string {
  const pts = o.points ?? ['the nodes', 'Black Moon Lilith'];
  if (!pts.length) return '';
  const who = cap(listOf(pts)), many = pts.length > 1 || pts[0] === 'the nodes';
  const they = many ? 'they' : 'it', their = many ? 'their' : 'its';
  return {
    personal: `- ${who} weigh${many ? '' : 's'} like the personal planets (Mercury, Venus, Mars): give ${their} tight aspects and conjunctions that weight, and bring ${many ? 'them' : 'it'} into the main themes where ${they} ${many ? 'are' : 'is'} strong.`,
    social: `- ${who} weigh${many ? '' : 's'} like Jupiter and Saturn: notable, but behind the Sun, Moon, Ascendant and personal planets.`,
    outer: `- ${who} weigh${many ? '' : 's'} like the outer planets (Uranus, Neptune, Pluto): real, but behind the Sun, Moon, Ascendant, and the personal and social planets.`,
    weakest: `- ${who} ${many ? 'are minor points' : 'is a minor point'}: mention ${many ? 'them' : 'it'}, but let every planet outweigh ${many ? 'them' : 'it'}.`,
  }[o.pointWeight ?? 'outer'];
}

/** How to read the lists, shared by every prompt: these are the mistakes readers made with earlier exports. */
const readingRules = (o: ReadOptions) => `How to read the lists:
- Weigh contacts by orb, using the orb limits at the top of the export. Within about 1° is strong; near the limit is faint but still real.
- Before saying two points have no contact, check the whole list, wide orbs included. If the only contacts are wide, say "some, but loose" rather than "none".
- Axes: the Ascendant and Descendant, the Midheaven and IC, and the North and South Nodes are each one axis. When a point aspects both ends, the export lists it once, marked as standing for the whole axis; count it once. A conjunction is listed under the end it sits on (a conjunction to the Descendant is also an opposition to the Ascendant). An aspect whose mirror would be out of orb is listed alone, under its own name.${pointRules(o) ? `\n${pointRules(o)}` : ''}
- Uranus, Neptune and Pluto stay in one sign for years, so their signs (and their aspects to each other) describe a generation. Read them through their houses and their contacts with the Sun, Moon, Ascendant and personal planets.
- The 4th and 10th houses (and the IC and MC) describe the parents as the person experienced them, not as they were. The 10th usually fits the parent who shaped them and prepared them for the world, the 4th the one who was harder to see or know. Do not assign mother or father by default; if the person says which fits, go with that.
- Planets listed under "Planets on the angles" are among the loudest in the chart, whichever house they fall in.
- Describe needs, tendencies and choices, not fixed fate or predicted events. Hard aspects are pressure that drives growth; easy ones are talents that can sit unused.`;

const TIME_NOTE = 'The "Birth-time sensitivity" notes say what a small error in a birth time would change (angles, a Moon or Ascendant near a sign line, planets on a house cusp). If something you lean on is listed there, say so.';
const EXACT_NOTE = 'read the angles, houses and house rulers with full confidence, and don\'t soften anything to allow for an uncertain birth time';
/** What to say about birth times: hedge only for the charts whose time isn't known exactly. */
function timeRule(o: ReadOptions): string {
  const t = o.times ?? [];
  if (!t.length || t.every((x) => !x.exact)) return TIME_NOTE + (t.length > 1 ? ' Both charts can have these notes.' : '');
  if (t.every((x) => x.exact)) return `${t.length > 1 ? 'Both birth times are' : 'The birth time is'} exact (from a birth record): ${EXACT_NOTE}.`;
  const sure = t.filter((x) => x.exact).map((x) => x.name), unsure = t.filter((x) => !x.exact).map((x) => x.name);
  return `${sure.join(' and ')}'s birth time is exact (from a birth record): for that chart, ${EXACT_NOTE}. ${unsure.join(' and ')}'s isn't known as exactly. ${TIME_NOTE}`;
}

export const readPrompt = (o: ReadOptions = {}) => `You are an experienced, plain-spoken astrologer. Below is a birth chart export (tropical zodiac). Read it for me:

1. Start with the big three (Sun, Moon, Ascendant) and the chart ruler, and how they work together.
2. Describe the element and modality balance and what it says about temperament, including how the Sun's and Moon's elements get on. An element that is missing or barely there often matters as much as the strongest one.
3. Go through the planets one at a time. For each, give the main takeaway in plain language: what it says about the person, in two or three sentences. Name an aspect only when it is the reason for what you're saying, and don't list a planet's aspects or orbs.
4. Point out the 3 to 5 strongest themes or tensions in the chart and how they connect.
5. Finish with a short summary.

Write for someone who isn't an astrologer: lead with what it means, and keep the technical detail (degrees, orbs, aspect names) to the few places that back up a claim. Be specific to this chart. Avoid generic horoscope filler, and say so when something is ambiguous.

${readingRules(o)}

${timeRule(o)}

---

`;

export const compositePrompt = (o: ReadOptions = {}) => `You are an experienced, plain-spoken astrologer. Below is a composite chart for two people (tropical zodiac). Read it as the chart of the relationship itself, not of either person: what the relationship is for, how it behaves (big three and chart ruler), its strongest aspects and themes, where it is likely to get stuck, and where it is strongest. Be specific and practical. Write for someone who isn't an astrologer: lead with what each contact means, and name the aspect behind it without listing them all or reciting orbs.

${readingRules(o)}

${(o.times ?? []).length && (o.times ?? []).every((x) => x.exact) ? 'Both birth times are exact (from a birth record), so the composite\'s angles and houses can be read with confidence.' : 'The composite\'s angles and houses depend on both birth times, so treat them as approximate.'}

---

`;

export const skyPrompt = (o: ReadOptions = {}) => `You are an experienced, plain-spoken astrologer. Below is the current sky (tropical zodiac). Describe the general astrological weather right now: the sign emphasis and element balance, the tightest aspects between the planets, any retrogrades, and what kind of energy that suggests for anyone over the next few days. This is not a personal reading. Write for someone who isn't an astrologer: lead with what each contact means, and name the aspect behind it without listing them all or reciting orbs.

${readingRules(o)}

---

`;

export const transitPrompt = (o: ReadOptions = {}) => `You are an experienced, plain-spoken astrologer. Below are today's transits to my birth chart (tropical zodiac). Give me a reading for right now: which transits are most important (tightest orbs, slow outer planets, hits to the Sun, Moon, Ascendant or chart ruler), which houses are being activated, and what that suggests for the coming days. Keep it specific and practical. Write for someone who isn't an astrologer: lead with what each contact means, and name the aspect behind it without listing them all or reciting orbs.

${readingRules(o)}

${timeRule(o)}

---

`;

/** The synastry prompt has to describe the export it sits on: echoes listed separately, or left out. */
export const synastryPrompt = (echoesListed: boolean, stackOrb = 4, stackMin = 3, stackMinors = false, o: ReadOptions = {}) => `You are an experienced, plain-spoken astrologer. Below is a synastry comparison between two birth charts (tropical zodiac). Explain the relationship dynamics: the strongest connections and tensions (tightest orbs first), the house overlays (where each person lands in the other's chart), and what this pairing is good at and where it needs work. Write for someone who isn't an astrologer: lead with what each contact means, and name the aspect behind it without listing them all or reciting orbs.

${echoesListed
    ? 'The export lists "echoes" separately: contacts that only exist because both people have a planet in nearly the same place, so they repeat an aspect one person already has in their own chart. Treat them as background, not as connections specific to this pair, and don\'t rank them alongside the real cross-aspects. The aspect patterns and repeated contacts already leave echoes out.'
    : 'Echoes have been left out of this export: contacts that only exist because both people have a planet in nearly the same place, so they repeat an aspect one person already has in their own chart.'}

Some real contacts are still shared with anyone born near either person: slow planets meeting their own kind (Saturn with Saturn, Jupiter with Jupiter, the nodes) and the outer planets' house overlays. Mention them as background, not as signs of this particular pair.

${readingRules(o)}

"Points receiving repeated contacts" counts close major aspects (conjunction, opposition, square, trine, sextile within ${stackOrb}°)${stackMinors ? ' and near-exact minor aspects (within 1°)' : ' only'} and lists a point once ${stackMin === 3 ? 'three' : 'four'} or more of the other person's points reach it. Each axis (AC–DC, MC–IC, the nodes) counts once. Points joined with "+" in a pattern are conjunct and share one corner.

${timeRule(o)}

---

`;

/* ---- patterns for the chatbot export ---- */
import { cornersOfPattern, type Member, type Pattern, type Stack } from '../astro/patterns';
import { PATTERN_INFO } from '../data/meanings';
import type { Ctx } from '../astro/interpret';

export function patternsMarkdown(patterns: Pattern[], stacks: Stack[], ctx: Ctx | null): string {
  if (!patterns.length && !stacks.length) return '';
  const name = (m: { id: BodyId; who: 'A' | 'B' }) =>
    ctx?.transit ? (m.who === 'B' ? `transiting ${POINTS[m.id].name}` : `natal ${POINTS[m.id].name}`)
    : ctx?.B ? `${m.who === 'A' ? ctx.nameA : ctx.nameB}'s ${POINTS[m.id].name}` : POINTS[m.id].name;
  // a corner shared by conjunct points is one entry: "Sam's Sun + Mercury (Cancer)"
  const corner = (c: Member[]) => {
    const same = c.every((m) => m.who === c[0].who);
    const names = c.map((m, i) => (same && i > 0 ? name(m).replace(/^.*?'s /, '').replace(/^(transiting|natal) /, '') : name(m)));
    const signs = [...new Set(c.map((m) => SIGNS[signOf(m.lon)].name))];
    return `${names.join(' + ')} (${signs.join('/')})`;
  };
  const L: string[] = ['', '## Aspect patterns', ''];
  if (patterns.some((p) => (p.corners ?? []).some((c) => c.length > 1))) L.push('Points joined with "+" are conjunct and share one corner of the pattern.', '');
  for (const p of patterns) {
    const cs = cornersOfPattern(p);
    const bits = [p.type === 'stellium' ? p.members.map((m) => `${name(m)} (${SIGNS[signOf(m.lon)].name})`).join(', ') : cs.map(corner).join(', ')];
    if (p.apex) bits.push(`${p.type === 'kite' ? 'tail' : 'apex'}: ${corner(cs.find((c) => c.includes(p.apex!)) ?? [p.apex]).replace(/ \([^)]*\)$/, '')}`);
    if (p.empty) bits.push(p.empty.filled
      ? `opposite the apex: ${SIGNS[signOf(p.empty.lon)].name}, not empty (${name(p.empty.filled)} within ${p.empty.filled.gap.toFixed(1)}°)`
      : `empty point: ${SIGNS[signOf(p.empty.lon)].name}`);
    if (p.modality && (p.type === 'tsquare' || p.type === 'grandcross')) bits.push(p.modality.toLowerCase());
    if (p.element && (p.type === 'grandtrine' || p.type === 'kite')) bits.push(p.element.toLowerCase());
    if (p.type === 'stellium') bits.push(p.sign != null ? `in ${SIGNS[p.sign].name}` : `in the ${ord(p.house!)} house`);
    L.push(`- ${PATTERN_INFO[p.type].name}: ${bits.join('; ')}`);
  }
  if (stacks.length) {
    L.push('', '## Points receiving repeated contacts', '');
    for (const s of stacks) L.push(`- ${name(s.target)} is reached by ${s.from.length} of the other person's points: ${s.via.map((a, i) => `${name(s.from[i])} (${a.type}, ${a.orb.toFixed(1)}°)`).join(', ')}`);
  }
  return L.join('\n');
}
