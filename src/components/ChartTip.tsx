import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import type { Ctx } from '../astro/interpret';
import { describeTip, type TipTarget } from '../astro/tooltip';

/** Marks a piece of the wheel as having a tooltip: `<g {...tipFor({ kind: 'sign', index: 0 })}>` */
export const tipFor = (t: TipTarget) => ({ 'data-tip': JSON.stringify(t) });

/** a short rest before the first tooltip, so crossing the chart doesn't set off a trail of them; moving on to a neighbour is instant */
const DELAY = 120;
const GAP = 14, EDGE = 8;

/**
 * The wheel's tooltip. It listens on the drawing itself and keeps its own state, because the wheel is
 * expensive to redraw and would otherwise do so on every mouse move.
 */
export default function ChartTip({ svgRef, ctx, off }: { svgRef: RefObject<SVGSVGElement | null>; ctx: Ctx; off?: boolean }) {
  const [key, setKey] = useState<string | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const at = useRef({ x: 0, y: 0 });

  /** beside the pointer, flipping to its other side rather than leaving the window */
  const place = () => {
    const el = box.current; if (!el) return;
    const { x, y } = at.current, w = el.offsetWidth, h = el.offsetHeight;
    const left = x + GAP + w + EDGE > window.innerWidth ? x - GAP - w : x + GAP;
    const top = y + GAP + h + EDGE > window.innerHeight ? y - GAP - h : y + GAP;
    el.style.left = `${Math.max(EDGE, left)}px`; el.style.top = `${Math.max(EDGE, top)}px`;
  };
  useLayoutEffect(place);

  useEffect(() => {
    const svg = svgRef.current; if (!svg) return;
    let shown: string | null = null, waiting: string | null = null, timer = 0;
    const show = (k: string | null) => { clearTimeout(timer); waiting = null; shown = k; setKey(k); };
    const hide = () => show(null);
    const move = (e: PointerEvent) => {
      // touch has no hover, and a pressed button is a drag
      if (e.pointerType === 'touch' || e.buttons) return hide();
      at.current = { x: e.clientX, y: e.clientY };
      const k = (e.target as Element).closest('[data-tip]')?.getAttribute('data-tip') ?? null;
      if (k === shown) { if (k) place(); else hide(); return; }
      if (!k || shown) return show(k);
      if (k === waiting) return;
      clearTimeout(timer); waiting = k;
      timer = window.setTimeout(() => show(k), DELAY);
    };
    svg.addEventListener('pointermove', move);
    svg.addEventListener('pointerleave', hide);
    svg.addEventListener('pointerdown', hide);
    return () => {
      clearTimeout(timer);
      svg.removeEventListener('pointermove', move);
      svg.removeEventListener('pointerleave', hide);
      svg.removeEventListener('pointerdown', hide);
    };
  }, [svgRef]);

  const tip = key && !off ? describeTip(JSON.parse(key) as TipTarget, ctx) : null;
  if (!tip) return null;
  // drawn on the page itself: inside the wheel it would sit behind the header and the bottom bar
  return createPortal(
    <div ref={box} className="chart-tip" role="tooltip">
      <p className="ct-t">{tip.glyph && <span className="g">{tip.glyph + '︎'}</span>}{tip.title}</p>
      {tip.items && <ul>{tip.items.map((x) => <li key={x}>{x}</li>)}</ul>}
      {tip.sub && <p className="ct-s">{tip.sub}</p>}
      {tip.text && <p>{tip.text}</p>}
    </div>,
    document.body,
  );
}
