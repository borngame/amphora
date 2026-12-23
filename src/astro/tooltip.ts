import type { BodyId } from './types';
import { ASPECT_INFO, HOUSES, POINTS, SIGNS } from '../data/meanings';
import { decanRuler } from './decans';
import { norm } from './ephemeris';
import { explain, fmtDeg, memberName, onEnd, ord, plain, type Ctx, type Selection } from './interpret';

/**
 * The short version of everything on the wheel, for hovering. It borrows its words from the info cards
 * and data/meanings.ts, so a tooltip and the card behind it can't disagree.
 */

/** what a piece of the wheel is about: anything with an info card, plus the parts that have none */
export type TipTarget = Selection | { kind: 'cusp'; n: number } | { kind: 'decan'; index: number } | { kind: 'bundle'; ids: string[] };

export interface Tip { glyph?: string; title: string; sub?: string; text?: string; items?: string[] }

/** longest list a combined line spells out before "and n more" */
const MAX_ITEMS = 6;
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
/** a zodiac position, without its degrees in privacy mode */
const position = (lon: number, ctx: Ctx) => (ctx.privacy ? SIGNS[Math.floor(norm(lon) / 30)].name : fmtDeg(lon));

/** "Moon trine Saturn", named as the wheel draws it, with both owners in synastry and transits */
function aspectTitle(id: string, ctx: Ctx): string | null {
  const a = ctx.aspects.find((x) => x.id === id); if (!a) return null;
  const name = (point: BodyId, who: 'A' | 'B') => plain(memberName({ id: point, who }, ctx));
  return cap(`${name(a.a, 'A')} ${ASPECT_INFO[a.type].name.toLowerCase()} ${name(a.b, ctx.B ? 'B' : 'A')}`);
}

export function describeTip(t: TipTarget, ctx: Ctx): Tip | null {
  switch (t.kind) {
    case 'cusp': {
      const lon = ctx.A.cusps[t.n - 1];
      // most house systems start the 1st, 4th, 7th and 10th houses on the angles; whole sign doesn't
      const angle = ([['ASC', ctx.A.asc], ['IC', ctx.A.mc + 180], ['DC', ctx.A.asc + 180], ['MC', ctx.A.mc]] as [BodyId, number][])
        .find(([, l]) => Math.abs(norm(l - lon + 180) - 180) < 0.01);
      return { title: `${ord(t.n)} house cusp`, sub: `${position(lon, ctx)}${angle ? ` · the ${POINTS[angle[0]].name}` : ''}`, text: cap(HOUSES[t.n - 1].keywords) };
    }
    case 'decan': {
      const ruler = decanRuler(t.index, ctx.decanSystem);
      return { glyph: POINTS[ruler].glyph, title: `${ord((t.index % 3) + 1)} decan of ${SIGNS[Math.floor(t.index / 3)].name}`, sub: `Sub-ruled by ${POINTS[ruler].name}`, text: cap(POINTS[ruler].keywords) };
    }
    case 'bundle': {
      const names = t.ids.flatMap((id) => { const a = ctx.aspects.find((x) => x.id === id); return a ? [`${aspectTitle(id, ctx)}${onEnd(a, ctx.aspects)}`] : []; });
      const more = names.length - MAX_ITEMS;
      return { title: `${names.length} aspects combined`, items: more > 0 ? [...names.slice(0, MAX_ITEMS), `and ${more} more`] : names, sub: 'Click to pick one' };
    }
  }
  const ex = explain(t, ctx); if (!ex) return null;
  const tip: Tip = { glyph: ex.glyph, title: ex.title, sub: cap(plain(ex.subtitle)) };
  switch (t.kind) {
    // the card's line opens with the name, which the title already says: "Moon at 2°03′ Gemini, in your 12th house"
    case 'point': return { ...tip, sub: cap(tip.sub!.slice(POINTS[t.id].name.length).replace(/^ (at|in) /, '')), text: cap(POINTS[t.id].keywords) };
    case 'sign': return { ...tip, text: cap(SIGNS[t.index].keywords) };
    case 'aspect': return { ...tip, title: aspectTitle(t.id, ctx) ?? ex.title };
    // the house's number is in its title already
    case 'house': return { ...tip, glyph: undefined };
    case 'pattern': return tip;
  }
}
