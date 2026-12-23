import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { Aspect, BodyId, ComputedChart, Point, Settings } from '../astro/types';
import { ASPECT_INFO, POINTS, SIGNS } from '../data/meanings';
import { aspectDef } from '../astro/aspects';
import { axisKey, readAs } from '../astro/axes';
import { decanRuler } from '../astro/decans';
import { houseOf, norm } from '../astro/ephemeris';
import { onEnd, type Ctx, type Selection } from '../astro/interpret';
import type { Pattern } from '../astro/patterns';
import type { Intensity } from '../lib/intensity';
import ChartTip, { tipFor } from './ChartTip';

interface Props {
  /** names and context for the tooltips, the same the info cards read */
  ctx: Ctx;
  A: ComputedChart;
  B?: ComputedChart;
  pointsA: Point[];
  pointsB?: Point[];
  /** axis ends hidden as glyphs whose axis still counts: lines may end there, no glyph is drawn */
  lineEndsA?: Point[];
  lineEndsB?: Point[];
  aspects: Aspect[];
  settings: Settings;
  sel: Selection | null;
  onSelect: (s: Selection | null) => void;
  centerLabel?: string;
  /** which chart is open: when it changes, the chart draws itself in */
  openKey: string;
  /** The current sky: houses and angles belong to a place, so none are drawn; 0° Aries sits on the left. */
  noHouses?: boolean;
  patterns?: Pattern[];
  /** Intensity visualizer: brighter = stronger or rarer */
  intensity?: Intensity | null;
  /** an info card is open: on a phone, where it covers the lower half, the whole wheel moves into the space above it */
  cardOpen?: boolean;
}

/** the personal points: the luminaries, the inner planets and the angles */
const PERSONAL = new Set<BodyId>(['Sun', 'Moon', 'Mercury', 'Venus', 'Mars', 'ASC', 'DC', 'MC', 'IC']);
/** within this of exact, a minor aspect between two personal points is worth seeing */
export const NOTABLE_MINOR_ORB = 1;
const notableMinor = (a: Aspect) => a.orb <= NOTABLE_MINOR_ORB && PERSONAL.has(a.a) && PERSONAL.has(a.b);

const C = 500, R0 = 492, RS_SIMPLE = 434, RS_ASPECTS = 450;
const MAX_ZOOM = 10;
/** invisible click strip along each aspect line, in wheel units (~4px at 1x): narrow so tightly packed lines stay separately clickable */
const HIT_W = 6;
/** aspect lines whose ends are both this close (wheel units, at 1x) are drawn as one combined line */
const BUNDLE_DIST = 13;
type View = { k: number; x: number; y: number }; // zoom factor and the centre of what's shown, in wheel units (0..1000)
/** keep the zoom between 1x and 10x, and never let the chart slide out of the frame */
const clampView = (v: View): View => {
  const k = Math.min(MAX_ZOOM, Math.max(1, v.k)), half = C / k;
  return { k, x: Math.min(1000 - half, Math.max(half, v.x)), y: Math.min(1000 - half, Math.max(half, v.y)) };
};
const ELEMENT_COL: Record<string, string> = { Fire: '#ff9e7a', Earth: '#c9d68f', Air: '#9fd3f0', Water: '#a7a8f5' };
const INK = '#ecebe4', B_COL = '#ffcf9e', HOUSE = '#f2a7bd', LINE = '#2b4152', DIM = '#7f93a3';

/**
 * Spread glyphs (or line ends) so no two sit closer than minSep degrees.
 * Crowded points form a cluster, laid out evenly around the average of their true positions;
 * clusters that then touch are merged and laid out again, until nothing overlaps.
 * The circle is cut at its widest empty gap, so a crowd across 0° Aries is handled like any other.
 */
function spread(points: Point[], minSep: number): Map<string, number> {
  const n = points.length;
  if (n < 2) return new Map(points.map((p) => [p.id, p.lon]));
  // if the crowd can't fit at all, shrink the spacing to what fits
  const sep = Math.min(minSep, 360 / n);
  const sorted = points.map((p) => ({ id: p.id, lon: norm(p.lon) })).sort((a, b) => a.lon - b.lon);
  // start just after the widest gap, and unwrap so positions only increase
  let cut = 0, widest = -1;
  for (let i = 0; i < n; i++) { const g = norm(sorted[(i + 1) % n].lon - sorted[i].lon) || 360; if (g > widest) { widest = g; cut = (i + 1) % n; } }
  const seq = [...sorted.slice(cut), ...sorted.slice(0, cut)];
  const base = seq[0].lon;
  const xs = seq.map((p) => base + norm(p.lon - base));
  type Cl = { from: number; to: number; pos: number }; // items from..to, first item placed at pos
  const place = (from: number, to: number): Cl => {
    let mean = 0; for (let i = from; i <= to; i++) mean += xs[i];
    mean /= to - from + 1;
    return { from, to, pos: mean - ((to - from) * sep) / 2 };
  };
  let cl: Cl[] = xs.map((_, i) => place(i, i));
  for (let changed = true; changed;) {
    changed = false;
    const next: Cl[] = [];
    for (const c of cl) {
      const last = next[next.length - 1];
      if (last && c.pos - (last.pos + (last.to - last.from) * sep) < sep - 1e-9) { next[next.length - 1] = place(last.from, c.to); changed = true; }
      else next.push(c);
    }
    cl = next;
  }
  const out = new Map<string, number>();
  for (const c of cl) for (let i = c.from; i <= c.to; i++) out.set(seq[i].id, c.pos + (i - c.from) * sep);
  return out;
}

const glyph = (id: string) => POINTS[id as keyof typeof POINTS].glyph;

/**
 * The Sun's ☉ is drawn as shapes, not text: fonts place its dot differently
 * (Windows' fallback font puts it off-centre), and shapes centre exactly everywhere.
 */
function SunMark({ x, y, size, color }: { x: number; y: number; size: number; color: string }) {
  const r = size * 0.36;
  return (
    <g aria-hidden="true">
      <circle cx={x} cy={y} r={r} fill="none" stroke={color} strokeWidth={size * 0.075} />
      <circle cx={x} cy={y} r={size * 0.085} fill={color} />
    </g>
  );
}
const isText = (id: string) => id === 'ASC' || id === 'MC' || id === 'DC' || id === 'IC';

/** how far everything steps back while a card is open: glyphs, sign and house labels, aspect lines */
const DIMMED_GLYPH = 0.28, DIMMED_LABEL = 0.3, DIMMED_LINE = 0.08;

/** solid lines trace themselves in when a chart opens; dashed ones need their dashes, so they fade in */
const traced = (dash?: string) => (dash ? {} : { pathLength: 1, className: 'solid' });

export default function Wheel({ ctx, A, B, pointsA, pointsB, lineEndsA = [], lineEndsB = [], aspects, settings, sel, onSelect, centerLabel, openKey, noHouses, patterns, intensity, cardOpen }: Props) {
  /* ---- zoom & pan: scroll or pinch to zoom around the pointer, drag to move ---- */
  const svgRef = useRef<SVGSVGElement>(null);
  // The square in the page layout is only an anchor: it says where the wheel sits at 1x.
  // The drawing itself covers the whole window, so a zoomed-in wheel isn't cut off at the square.
  const anchorRef = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ cx: 0, cy: 0, size: 0, vw: 0, vh: 0 });
  const boxRef = useRef(box);
  useLayoutEffect(() => {
    const measure = () => {
      const r = anchorRef.current?.getBoundingClientRect(); if (!r) return;
      const b = { cx: r.left + r.width / 2, cy: r.top + r.height / 2, size: Math.min(r.width, r.height), vw: window.innerWidth, vh: window.innerHeight };
      boxRef.current = b; setBox(b);
    };
    measure();
    // The box can move without changing size (a header row appears above it, the page scrolls on a phone),
    // so watch its surroundings and scrolling too, not just the box itself.
    const ro = new ResizeObserver(measure);
    const el = anchorRef.current;
    if (el) { ro.observe(el); if (el.parentElement) ro.observe(el.parentElement); }
    const top = document.querySelector('.top'); if (top) ro.observe(top);
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, { capture: true, passive: true });
    return () => { ro.disconnect(); window.removeEventListener('resize', measure); window.removeEventListener('scroll', measure, { capture: true }); };
  }, []);
  const [view, setViewState] = useState<View>({ k: 1, x: C, y: C });
  // phones: the box between the header and an open info card
  const [fit, setFit] = useState<typeof box | null>(null);
  const fitRef = useRef(fit); fitRef.current = fit;
  useEffect(() => {
    if (!cardOpen) { setFit(null); return; }
    let ro: ResizeObserver | null = null, raf = 0;
    const measure = () => {
      const card = document.querySelector('.info'), top = document.querySelector('.top');
      if (!card || window.innerWidth > 860) { setFit(null); return; }
      const t = (top?.getBoundingClientRect().bottom ?? 0) + 6, b = card.getBoundingClientRect().top - 6;
      const size = Math.min(window.innerWidth - 16, b - t);
      setFit(size > 80 ? { cx: window.innerWidth / 2, cy: (t + b) / 2, size, vw: window.innerWidth, vh: window.innerHeight } : null);
    };
    // the card mounts in the same render: measure once it's on screen, then follow its height
    raf = requestAnimationFrame(() => {
      measure();
      const card = document.querySelector('.info');
      if (card) { ro = new ResizeObserver(measure); ro.observe(card); }
    });
    window.addEventListener('resize', measure);
    return () => { cancelAnimationFrame(raf); ro?.disconnect(); window.removeEventListener('resize', measure); };
  }, [cardOpen]);
  // combined lines: the pick-one list on click
  const [pop, setPop] = useState<{ x: number; y: number; ids: string[] } | null>(null);
  useEffect(() => { setPop(null); }, [A, B, sel, view.k]);
  useEffect(() => {
    if (!pop) return;
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); setPop(null); } };
    addEventListener('keydown', k, true);
    return () => removeEventListener('keydown', k, true);
  }, [pop]);
  const viewRef = useRef(view);
  const setView = (v: View) => { const c = clampView(v); viewRef.current = c; setViewState(c); };
  // a new chart starts fully zoomed out
  useEffect(() => { setView({ k: 1, x: C, y: C }); }, [A]);
  /** the wheel's centre on screen and how many screen pixels one wheel unit is at 1x */
  const frame = () => {
    const b = boxRef.current;
    return { cx: b.cx, cy: b.cy, base: Math.max(1e-6, b.size) / 1000 };
  };
  /** screen point -> wheel units under a given view */
  const toWheel = (sx: number, sy: number, v = viewRef.current) => {
    const f = frame();
    return { x: v.x + (sx - f.cx) / (f.base * v.k), y: v.y + (sy - f.cy) / (f.base * v.k) };
  };
  /** a view at zoom k where wheel point p sits under screen point (sx, sy) */
  const viewPinning = (p: { x: number; y: number }, sx: number, sy: number, k: number): View => {
    const f = frame(), kk = Math.min(MAX_ZOOM, Math.max(1, k));
    return { k: kk, x: p.x - (sx - f.cx) / (f.base * kk), y: p.y - (sy - f.cy) / (f.base * kk) };
  };
  useEffect(() => {
    const el = svgRef.current; if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault(); // the wheel zooms the chart instead of scrolling the page
      if (fitRef.current) return; // fitted above a card: no zooming until it closes
      const unit = e.deltaMode === 1 ? 0.05 : e.deltaMode === 2 ? 1 : 0.0018;
      const v = viewRef.current;
      setView(viewPinning(toWheel(e.clientX, e.clientY), e.clientX, e.clientY, v.k * Math.exp(-e.deltaY * unit)));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);
  // drag and pinch: whatever point you grabbed stays under your finger(s)
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef<{ p: { x: number; y: number }; k: number; dist: number; sx: number; sy: number; moved: boolean } | null>(null);
  const swallowClick = useRef(false);
  const centroid = () => {
    const ps = [...pointers.current.values()];
    const mid = ps.reduce((m, q) => ({ x: m.x + q.x / ps.length, y: m.y + q.y / ps.length }), { x: 0, y: 0 });
    return { ...mid, dist: ps.length > 1 ? Math.hypot(ps[0].x - ps[1].x, ps[0].y - ps[1].y) : 0 };
  };
  const startGesture = () => {
    const c = centroid();
    gesture.current = { p: toWheel(c.x, c.y), k: viewRef.current.k, dist: c.dist, sx: c.x, sy: c.y, moved: gesture.current?.moved ?? false };
  };
  const onPointerDown = (e: React.PointerEvent) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    startGesture();
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const g = gesture.current;
    if (!g || !pointers.current.has(e.pointerId) || fitRef.current) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const c = centroid();
    if (!g.moved && pointers.current.size < 2 && Math.hypot(c.x - g.sx, c.y - g.sy) < 5) return; // still just a click
    if (!g.moved) { g.moved = true; svgRef.current?.setPointerCapture(e.pointerId); }
    const k = g.dist > 0 && c.dist > 0 ? g.k * (c.dist / g.dist) : g.k;
    setView(viewPinning(g.p, c.x, c.y, k));
  };
  const onPointerUp = (e: React.PointerEvent) => {
    if (!pointers.current.delete(e.pointerId)) return;
    if (gesture.current?.moved) {
      swallowClick.current = true; // a drag isn't a click
      setTimeout(() => { swallowClick.current = false; }, 0); // touch drags may send no click at all
    }
    if (pointers.current.size) startGesture(); else gesture.current = null;
  };
  // window-sized viewBox: wheel unit view.x sits at the anchor's centre, at view.k times the 1x scale.
  // With a card open on a phone, the whole wheel is drawn in the space above the card instead;
  // your own zoom is kept and comes back when the card closes.
  const rbox = fit ?? box, rview: View = fit ? { k: 1, x: C, y: C } : view;
  const upp = 1000 / (Math.max(1, rbox.size) * rview.k); // wheel units per screen pixel
  const viewBox = `${rview.x - rbox.cx * upp} ${rview.y - rbox.cy * upp} ${Math.max(1, rbox.vw) * upp} ${Math.max(1, rbox.vh) * upp}`;

  const selPattern = sel?.kind === 'pattern' ? patterns?.find((p) => p.key === sel.key) : undefined;
  const inPattern = (id: string, who: 'A' | 'B') => !!selPattern?.members.some((m) => m.id === id && m.who === who);
  const asc = noHouses ? 0 : A.asc;
  const xy = (lon: number, r: number): [number, number] => {
    const a = ((lon - asc) * Math.PI) / 180;
    return [C - r * Math.cos(a), C + r * Math.sin(a)];
  };
  const arc = (l1: number, l2: number, r1: number, r2: number) => {
    const [x1, y1] = xy(l1, r2), [x2, y2] = xy(l2, r2), [x3, y3] = xy(l2, r1), [x4, y4] = xy(l1, r1);
    const large = norm(l2 - l1) > 180 ? 1 : 0;
    // increasing longitude runs counter-clockwise on screen => sweep 0 on outer edge
    return `M${x1},${y1} A${r2},${r2} 0 ${large} 0 ${x2},${y2} L${x3},${y3} A${r1},${r1} 0 ${large} 1 ${x4},${y4}Z`;
  };

  const syn = !!B;
  const aspectMode = settings.detail === 'aspects' || syn;
  // Aspect view gives the space to the lines: a slimmer sign band and less gap between the glyphs and the aspect circle.
  // Synastry gets less of the gap trimmed, since two rings of glyphs need their room.
  const RS = aspectMode ? RS_ASPECTS : RS_SIMPLE; // inner edge of the sign band
  const zIn = settings.showDecans ? RS - 30 : RS; // inner edge of zodiac band
  // radii
  // In synastry the degree labels sit under each glyph, so the two rings and the gap to the aspect circle
  // are sized for them; with labels off (or privacy on) the rings close up and the aspect circle grows.
  const labels = settings.showDegrees && !settings.privacy;
  const rPB = zIn - 40;
  const rPA = syn ? (labels ? zIn - 112 : zIn - 94) : aspectMode ? zIn - 46 : zIn - 62;
  const rSep = syn && !labels ? zIn - 67 : zIn - 76; // ring between B and A planets
  const rA = syn ? (labels ? zIn - 176 : zIn - 140) : aspectMode ? zIn - 104 : 205; // aspect circle / inner disc
  const rHN = rA + (syn ? 24 : aspectMode ? 27 : 30);

  // aspect view spaces crowded glyphs a little wider (9°) so the conjunction links between them stay visible
  const dispA = useMemo(() => spread(pointsA, syn ? 8 : aspectMode ? 9 : 8.5), [pointsA, syn, aspectMode]);
  const dispB = useMemo(() => (pointsB ? spread(pointsB, 7) : new Map<string, number>()), [pointsB]);
  // Where aspect lines meet the inner circle. Planets a degree or two apart would start their lines
  // on the same spot and the lines would run together, so crowded ends are nudged apart a little,
  // the way the glyphs are. True positions still show as the ticks on the zodiac band.
  const ENDS_SEP = 1.5; // degrees
  // every point a line can end on: the glyphs, and hidden axis ends whose axis still counts
  const endsA = useMemo(() => [...pointsA, ...lineEndsA], [pointsA, lineEndsA]);
  const endsB = useMemo(() => (pointsB ? [...pointsB, ...lineEndsB] : undefined), [pointsB, lineEndsB]);
  const ends = useMemo(() => {
    const all = [...endsA.map((p) => ({ ...p, id: ('A' + p.id) as Point['id'] })), ...(syn && endsB ? endsB.map((p) => ({ ...p, id: ('B' + p.id) as Point['id'] })) : [])];
    return spread(all, ENDS_SEP);
  }, [endsA, endsB, syn]);
  const endLon = (id: string, who: 'A' | 'B', lon: number) => ends.get(who + id) ?? lon;

  const selPoint = sel?.kind === 'point' ? sel : null;
  // with an aspect open, its two planets light up (and the IC, when a planet on it is drawn to the MC)
  const selAsp = sel?.kind === 'aspect' ? aspects.find((a) => a.id === sel.id) : undefined;
  const inSelAsp = (id: string, who: 'A' | 'B') => !!selAsp && [selAsp, readAs(selAsp, aspects)].some((x) => (x.a === id && who === 'A') || (x.b === id && who === (syn ? 'B' : 'A')));
  const focusAspect = (a: Aspect) => {
    if (!sel) return true;
    // a shape's corner may be the IC while its line goes to the MC
    const corner = (id: BodyId, who: 'A' | 'B') => selPattern!.members.some((m) => axisKey(m.id) === axisKey(id) && m.who === who);
    if (selPattern) return corner(a.a, 'A') && corner(a.b, syn ? 'B' : 'A');
    if (sel.kind === 'aspect') return sel.id === a.id;
    // a conjunction to the IC may be drawn to the MC: picking either end lights it
    if (sel.kind === 'point') return [a, readAs(a, aspects)].some((x) => (syn ? (sel.who === 'A' ? x.a : x.b) === sel.id : x.a === sel.id || x.b === sel.id));
    // a sign's or house's own aspects: those touching a planet in it (houses are always chart A's)
    const endA = endsA.find((p) => p.id === a.a), endB = (syn ? endsB : endsA)?.find((p) => p.id === a.b);
    const ends = [endA, endB].filter(Boolean) as Point[];
    if (sel.kind === 'sign') return ends.some((p) => Math.floor(norm(p.lon) / 30) === sel.index);
    if (sel.kind === 'house') return (endA ? endA.house === sel.n : false) || (endB ? (syn ? houseOf(endB.lon, A.cusps) : endB.house) === sel.n : false);
    return true;
  };
  // something is being shown: it lights up and everything else dims, in place of the weights
  const anyFocus = !!sel && (sel.kind === 'point' || sel.kind === 'sign' || sel.kind === 'house' || !!selAsp || !!selPattern);
  /** the glyphs the open card is about */
  const isSubject = (p: Point, who: 'A' | 'B') => {
    if (selAsp) return inSelAsp(p.id, who);
    if (selPattern) return inPattern(p.id, who);
    if (sel?.kind === 'point') return sel.id === p.id && sel.who === who;
    if (sel?.kind === 'sign') return Math.floor(norm(p.lon) / 30) === sel.index;
    if (sel?.kind === 'house') return (who === 'A' ? p.house : houseOf(p.lon, A.cusps)) === sel.n;
    return false;
  };
  const litLons = anyFocus ? [...pointsA.filter((p) => isSubject(p, 'A')), ...(pointsB ?? []).filter((p) => isSubject(p, 'B'))].map((p) => p.lon) : [];
  const litSigns = new Set(litLons.map((l) => Math.floor(norm(l) / 30)));
  const litHouses = new Set(noHouses ? [] : litLons.map((l) => houseOf(l, A.cusps)));
  /** the glyphs at the far end of the lit lines: they stay readable, without the glow */
  const linked = new Set<string>();
  if (anyFocus && aspectMode) for (const a of aspects) if (focusAspect(a)) for (const x of [a, readAs(a, aspects)]) { linked.add('A' + x.a); linked.add((syn ? 'B' : 'A') + x.b); }
  /** a stellium also lights the sign or house it crowds into */
  const crowded = selPattern?.type === 'stellium' ? selPattern : undefined;
  /** with a planet, sign or house open, only its own aspect lines respond; any other line just closes the card */
  const ownOnly = !!sel && (sel.kind === 'point' || sel.kind === 'sign' || sel.kind === 'house');

  // the drawing-in plays once per chart opened; after that, new or changed lines simply appear
  const [drawnIn, setDrawnIn] = useState('');
  useEffect(() => { const t = setTimeout(() => setDrawnIn(openKey), 1900); return () => clearTimeout(t); }, [openKey]);

  const els: React.ReactNode[] = [];

  // --- zodiac band
  els.push(<circle key="bg" cx={C} cy={C} r={R0} fill="#0f1d29" stroke={LINE} />);
  SIGNS.forEach((s, i) => {
    const on = (sel?.kind === 'sign' && sel.index === i) || crowded?.sign === i;
    const [tx, ty] = xy(i * 30 + 15, (R0 + RS) / 2);
    els.push(
      <g key={'s' + i} {...tipFor({ kind: 'sign', index: i })} className="hit" onClick={(e) => { e.stopPropagation(); onSelect({ kind: 'sign', index: i }); }} role="button" aria-label={s.name}>
        <path d={arc(i * 30, i * 30 + 30, RS, R0)} fill={on ? '#1e3447' : 'transparent'} stroke={LINE} />
        <text x={tx} y={ty} className="g" fontSize={aspectMode ? 26 : 30} opacity={anyFocus && !on && !litSigns.has(i) ? DIMMED_LABEL : 1} fill={ELEMENT_COL[s.element]} textAnchor="middle" dominantBaseline="central">{s.glyph + '︎'}</text>
      </g>,
    );
  });
  // decans
  if (settings.showDecans) {
    for (let d = 0; d < 36; d++) {
      const [x1, y1] = xy(d * 10, zIn), [x2, y2] = xy(d * 10, RS);
      els.push(<path key={'dh' + d} {...tipFor({ kind: 'decan', index: d })} d={arc(d * 10, d * 10 + 10, zIn, RS)} fill="transparent" />);
      els.push(<line key={'dl' + d} x1={x1} y1={y1} x2={x2} y2={y2} stroke={LINE} />);
      const [tx, ty] = xy(d * 10 + 5, (zIn + RS) / 2);
      const ruler = decanRuler(d, settings.decanSystem);
      els.push(ruler === 'Sun'
        ? <g key={'dt' + d} pointerEvents="none"><SunMark x={tx} y={ty} size={13} color={DIM} /></g>
        : <text key={'dt' + d} pointerEvents="none" x={tx} y={ty} className="g" fontSize={13} fill={DIM} textAnchor="middle" dominantBaseline="central">{glyph(ruler) + '︎'}</text>);
    }
    els.push(<circle key="zin" cx={C} cy={C} r={zIn} fill="none" stroke={LINE} />);
  }
  // degree ticks
  for (let d = 0; d < 360; d++) {
    const len = d % 10 === 0 ? 12 : d % 5 === 0 ? 8 : 4;
    const [x1, y1] = xy(d, zIn), [x2, y2] = xy(d, zIn - len);
    els.push(<line key={'t' + d} x1={x1} y1={y1} x2={x2} y2={y2} stroke={LINE} strokeWidth={d % 10 ? 1 : 1.5} />);
  }
  if (syn) els.push(<circle key="sep" cx={C} cy={C} r={rSep} fill="none" stroke={LINE} strokeDasharray="3 5" />);

  // --- houses
  if (!noHouses) els.push(<circle key="hnOut" cx={C} cy={C} r={rHN} fill="none" stroke={LINE} />);
  els.push(<circle key="ain" cx={C} cy={C} r={rA} fill={aspectMode ? '#0c1620' : '#102433'} stroke={LINE} />);
  if (!noHouses) A.cusps.forEach((c, i) => {
    const angle = i % 3 === 0;
    const [x1, y1] = xy(c, rA), [x2, y2] = xy(c, zIn);
    els.push(<line key={'c' + i} x1={x1} y1={y1} x2={x2} y2={y2} stroke={HOUSE} strokeWidth={angle ? 1.6 : 1} opacity={angle ? 0.55 : 0.4} />);
    els.push(<line key={'ch' + i} {...tipFor({ kind: 'cusp', n: i + 1 })} x1={x1} y1={y1} x2={x2} y2={y2} stroke="transparent" strokeWidth={HIT_W} />);
    const next = A.cusps[(i + 1) % 12];
    const mid = c + norm(next - c) / 2;
    const on = (sel?.kind === 'house' && sel.n === i + 1) || (!!crowded && crowded.sign === undefined && crowded.house === i + 1);
    const [nx, ny] = xy(mid, rA + 15);
    els.push(
      <g key={'h' + i} {...tipFor({ kind: 'house', n: i + 1 })} className="hit" onClick={(e) => { e.stopPropagation(); onSelect({ kind: 'house', n: i + 1 }); }} role="button" aria-label={`House ${i + 1}`}>
        <path d={arc(c, c + norm(next - c), rA, rHN)} fill={on ? '#3a2633' : 'transparent'} />
        <text x={nx} y={ny} fontSize={15} fontWeight={600} opacity={anyFocus && !on && !litHouses.has(i + 1) ? DIMMED_LABEL : 1} fill={HOUSE} textAnchor="middle" dominantBaseline="central">{i + 1}</text>
      </g>,
    );
  });
  // --- markings inside the circle: a degree scale around its edge, a guide ring, and the two axes that
  // split the chart into its halves. It is all grey, so none of it reads as an aspect, and fainter than the aspect lines drawn over it.
  const marks: React.ReactNode[] = [];
  const rGuide = rA * (aspectMode ? 0.5 : 0.72);
  for (let d = 0; d < 360; d += 5) {
    const [x1, y1] = xy(d, rA), [x2, y2] = xy(d, rA - (d % 30 === 0 ? 12 : d % 10 === 0 ? 7 : 4));
    marks.push(<line key={'m' + d} x1={x1} y1={y1} x2={x2} y2={y2} stroke={LINE} strokeWidth={d % 30 ? 1 : 1.6} />);
  }
  marks.push(<circle key="guide" cx={C} cy={C} r={rGuide} fill="none" stroke={LINE} strokeDasharray="2 7" strokeLinecap="round" />);
  if (!noHouses) {
    // the other house cusps carry on as far as the guide ring
    A.cusps.forEach((c, i) => {
      if (i % 3 === 0) return;
      const [x1, y1] = xy(c, rA), [x2, y2] = xy(c, rGuide);
      marks.push(<line key={'mc' + i} x1={x1} y1={y1} x2={x2} y2={y2} stroke={DIM} opacity={0.12} />);
    });
    // a chart's name in the middle keeps a clear space around it
    const nameW = !aspectMode && centerLabel ? centerLabel.length * 6 + 20 : 0;
    ([[A.asc, 'ASC', 'DC'], [A.mc, 'MC', 'IC']] as [number, BodyId, BodyId][]).forEach(([lon, from, to]) => {
      // opening the AC, DC, MC or IC lights its axis
      const shown = pointsA.some((p) => (p.id === from || p.id === to) && isSubject(p, 'A'));
      const t = ((lon - asc) * Math.PI) / 180;
      const gap = nameW ? 1 / Math.hypot(Math.cos(t) / nameW, Math.sin(t) / 24) : 0;
      const op = anyFocus ? (shown ? 0.75 : 0.12) : 0.32;
      [lon, lon + 180].forEach((l, k) => {
        const [x1, y1] = xy(l, aspectMode ? rA : rA - 28), [x2, y2] = xy(l, gap); // starting past the AC, DC, MC and IC labels in Simple view
        marks.push(<line key={from + k} x1={x1} y1={y1} x2={x2} y2={y2} stroke={DIM} strokeWidth={1.2} opacity={op} />);
      });
    });
  }
  if (aspectMode) marks.push(<circle key="hub" cx={C} cy={C} r={5} fill="#0c1620" stroke={noHouses ? LINE : DIM} opacity={anyFocus ? 0.3 : 0.6} />);
  els.push(<g key="marks" pointerEvents="none">{marks}</g>);
  // angle labels outside the wheel
  ([['AC', A.asc, 'ASC'], ['DC', A.asc + 180, 'DC'], ['MC', A.mc, 'MC'], ['IC', A.mc + 180, 'IC']] as [string, number, BodyId][]).forEach(([t, l, id]) => {
    const [x, y] = xy(l, rA - 16);
    if (!aspectMode && !noHouses) els.push(<text key={'ang' + t} {...tipFor({ kind: 'point', id, who: 'A' })} x={x} y={y} fontSize={13} opacity={anyFocus && !(selPoint?.id === id && selPoint.who === 'A') && !inSelAsp(id, 'A') && !inPattern(id, 'A') ? DIMMED_LABEL : 1} fill={HOUSE} textAnchor="middle" dominantBaseline="central">{t}</text>);
  });

  // --- selected pattern: its shape, drawn on the inner circle
  if (selPattern && selPattern.type !== 'stellium') {
    // one vertex per corner: a conjunct pair sharing a corner shouldn't bend the shape
    const pts = (selPattern.corners ?? selPattern.members.map((m) => [m])).map((c) => c[0]).sort((x, y) => norm(x.lon - asc) - norm(y.lon - asc)).map((m) => xy(endLon(m.id, m.who, m.lon), rA).join(',')).join(' ');
    els.push(<polygon key="pat" {...tipFor({ kind: 'pattern', key: selPattern.key })} points={pts} fill="#ff8a6522" stroke="#ff8a65" strokeWidth={2} strokeDasharray="6 5" />);
    if (selPattern.empty && !selPattern.empty.filled) {
      const [ex, ey] = xy(selPattern.empty.lon, rA);
      els.push(<circle key="pat-empty" cx={ex} cy={ey} r={7} fill="none" stroke="#ff8a65" strokeWidth={2} strokeDasharray="3 3" />);
    }
  }

  // --- conjunctions in a single chart: drawn between the glyphs themselves.
  // Neighbouring glyphs get a straight link across the gap. A pair with other glyphs between them
  // gets a curve that dips under those glyphs, and every curve gets its own track (depth), so no two
  // conjunction links ever lie on top of each other. Interleaved pairs may cross at a point, never overlap.
  const GLYPH_R = 18, TRACK0 = 25, TRACK_STEP = 9;
  const conjPaths = new Map<string, string>();
  if (aspectMode && !syn) {
    const order = [...pointsA].sort((p, q) => dispA.get(p.id)! - dispA.get(q.id)!).map((p) => p.id);
    const idx = new Map(order.map((id, i) => [id, i]));
    const pairs = aspects.filter((a) => a.type === 'conjunction' && idx.has(a.a) && idx.has(a.b)).map((a) => {
      const i = idx.get(a.a)!, j = idx.get(a.b)!;
      return { a, lo: Math.min(i, j), hi: Math.max(i, j), level: 0 };
    });
    // shortest spans first, each on the shallowest track that no overlapping span already uses
    pairs.sort((x, y) => (x.hi - x.lo) - (y.hi - y.lo) || x.lo - y.lo);
    const placed: typeof pairs = [];
    for (const p of pairs) {
      if (p.hi - p.lo === 1) { p.level = 0; placed.push(p); continue; }
      let L = 1;
      while (placed.some((q) => q.level === L && Math.max(q.lo, p.lo) < Math.min(q.hi, p.hi))) L++;
      p.level = L; placed.push(p);
    }
    const unit = (x: number, y: number) => { const d = Math.hypot(x, y) || 1; return [x / d, y / d]; };
    for (const p of placed) {
      const la = dispA.get(order[p.lo])!, lb = dispA.get(order[p.hi])!;
      const [ax, ay] = xy(la, rPA), [bx, by] = xy(lb, rPA);
      if (p.level === 0) {
        const [ux, uy] = unit(bx - ax, by - ay);
        conjPaths.set(p.a.id, `M${ax + ux * GLYPH_R},${ay + uy * GLYPH_R} L${bx - ux * GLYPH_R},${by - uy * GLYPH_R}`);
      } else {
        // Nested brackets: each link leaves its glyph from its own point on the circle
        // (shallow tracks nearest the partner, deeper ones further round) and dips to its own track.
        const rt = rPA - (TRACK0 + (p.level - 1) * TRACK_STEP);
        const theta = (Math.max(-50, 60 - (p.level - 1) * 22) * Math.PI) / 180; // 0 = straight towards the centre
        const exitFrom = (gx: number, gy: number, ox: number, oy: number) => {
          const [ix, iy] = unit(C - gx, C - gy);                      // towards the wheel's centre
          const dot = (ox - gx) * ix + (oy - gy) * iy;
          const [tx, ty] = unit(ox - gx - dot * ix, oy - gy - dot * iy); // sideways, towards the partner
          return [gx + GLYPH_R * (Math.cos(theta) * ix + Math.sin(theta) * tx), gy + GLYPH_R * (Math.cos(theta) * iy + Math.sin(theta) * ty)];
        };
        const [sx, sy] = exitFrom(ax, ay, bx, by), [ex, ey] = exitFrom(bx, by, ax, ay);
        // cubic controls straight below each exit point, deep enough that the curve's middle sits on the track
        const rExit = (Math.hypot(sx - C, sy - C) + Math.hypot(ex - C, ey - C)) / 2;
        const r1 = (8 * rt - 2 * rExit) / 6;
        const toR = (x: number, y: number, r: number) => { const [ux, uy] = unit(x - C, y - C); return [C + ux * r, C + uy * r]; };
        const [c1x, c1y] = toR(sx, sy, r1), [c2x, c2y] = toR(ex, ey, r1);
        conjPaths.set(p.a.id, `M${sx},${sy} C${c1x},${c1y} ${c2x},${c2y} ${ex},${ey}`);
      }
    }
  }

  // --- ports: where several lines leave the same dot, each gets its own slot beside it, ordered by
  // where the line is heading, so lines between two clusters fan out instead of stacking on each other.
  const PORT_GAP = 3.2; // wheel units between neighbouring lines at a dot (~2px at 1x)
  const ports = new Map<string, number>(); // `${aspectId}|${end}` -> longitude to attach at
  if (aspectMode) {
    const byDot = new Map<string, { id: string; end: 'a' | 'b'; base: number; toward: number }[]>();
    for (const a of aspects) {
      if (a.type === 'conjunction' && !syn) continue;
      const pA = endsA.find((p) => p.id === a.a), pB = (syn ? endsB : endsA)?.find((p) => p.id === a.b);
      if (!pA || !pB) continue;
      const la = endLon(pA.id, 'A', pA.lon), lb = endLon(pB.id, syn ? 'B' : 'A', pB.lon);
      const ka = 'A' + pA.id, kb = (syn ? 'B' : 'A') + pB.id;
      byDot.set(ka, [...(byDot.get(ka) ?? []), { id: a.id, end: 'a', base: la, toward: lb }]);
      byDot.set(kb, [...(byDot.get(kb) ?? []), { id: a.id, end: 'b', base: lb, toward: la }]);
    }
    const stepDeg = (PORT_GAP / rA) * (180 / Math.PI);
    for (const list of byDot.values()) {
      // a line heading just ahead (counter-clockwise) leaves from the ahead side, so lines don't cross at the dot
      list.sort((x, y) => norm(y.toward - y.base) - norm(x.toward - x.base));
      list.forEach((e, i) => ports.set(`${e.id}|${e.end}`, e.base + (i - (list.length - 1) / 2) * stepDeg));
    }
  }

  // --- aspects (drawn under planets)
  if (aspectMode) {
    type Drawn = { a: Aspect; color: string; dash?: string; sw: number; op: number; f: boolean; inert: boolean; selected: boolean; x1: number; y1: number; x2: number; y2: number; path?: string };
    const drawn: Drawn[] = [];
    for (const a of aspects) {
      const def = aspectDef(a.type);
      const pA = endsA.find((p) => p.id === a.a), pB = (syn ? endsB : endsA)?.find((p) => p.id === a.b);
      if (!pA || !pB) continue;
      let x1 = 0, y1 = 0, x2 = 0, y2 = 0;
      if (a.type === 'conjunction' && syn) { [x1, y1] = xy(dispA.get(a.a)!, rPA + 20); [x2, y2] = xy(dispB.get(a.b)!, rPB - 20); }
      else if (a.type !== 'conjunction') { [x1, y1] = xy(ports.get(`${a.id}|a`) ?? endLon(pA.id, 'A', pA.lon), rA); [x2, y2] = xy(ports.get(`${a.id}|b`) ?? endLon(pB.id, syn ? 'B' : 'A', pB.lon), rA); }
      const f = focusAspect(a);
      const selected = sel?.kind === 'aspect' && sel.id === a.id;
      const v = intensity ? intensity.aspect(a) : null;
      // minor aspects stay quiet: never bold, never full strength, unless selected. Their orbs are small, so a
      // "tight" test (absolute or relative to the orb) would otherwise make nearly every one of them loud.
      // The exception modern astrologers make: a near-exact minor aspect between personal points gets a lift,
      // still below a tight major aspect.
      const minor = !def.major, notable = minor && notableMinor(a);
      const capOp = notable ? 0.85 : 0.55, capSw = notable ? 1.4 : 1;
      const op = anyFocus ? (f ? (minor && !selected && !notable ? 0.8 : 1) : DIMMED_LINE)
        : v !== null ? (minor ? Math.min(capOp, 0.1 + 0.9 * v) : 0.1 + 0.9 * v)
        : minor ? (notable ? 0.85 : 0.55) : a.orb < 2 ? 1 : 0.75;
      // synastry echoes recede unless you're looking at them directly
      const echoDim = a.echo && settings.echoes === 'dim' && !selected ? 0.28 : 1;
      // a pattern's own lines are drawn as boldly as the visualizer's strongest
      const sw = selected ? 3.4 : selPattern && f ? (a.type === 'conjunction' ? 4 : minor ? 1.8 : 2.7) : minor ? (v !== null && !anyFocus ? Math.min(capSw, 0.6 + 2.1 * v) : notable ? 1.3 : 0.9) : v !== null && !anyFocus ? (a.type === 'conjunction' ? 2 : 0.6) + 2.1 * v : a.type === 'conjunction' ? 3 : a.orb < 2 ? 1.7 : 1.05;
      drawn.push({ a, color: def.color, dash: def.dash, sw, op: op * echoDim, f, inert: ownOnly && !f, selected, x1, y1, x2, y2, path: conjPaths.get(a.id) });
    }

    // Bundles: straight lines whose two ends both sit within a few units of each other read as one line,
    // so they're drawn as one (their average), with a count on hover and a list on click.
    // Measured in wheel units, so a bundle stays a bundle at every zoom level.
    const near = BUNDLE_DIST;
    const d2 = (ax: number, ay: number, bx: number, by: number) => Math.hypot(ax - bx, ay - by);
    const close = (p: Drawn, q: Drawn) => (d2(p.x1, p.y1, q.x1, q.y1) <= near && d2(p.x2, p.y2, q.x2, q.y2) <= near) || (d2(p.x1, p.y1, q.x2, q.y2) <= near && d2(p.x2, p.y2, q.x1, q.y1) <= near);
    const straight = drawn.filter((d) => !d.path && !d.selected && (d.x1 || d.y1));
    const parent = new Map<Drawn, Drawn>(straight.map((d) => [d, d]));
    const root = (d: Drawn): Drawn => { let r = d; while (parent.get(r) !== r) r = parent.get(r)!; return r; };
    for (let i = 0; i < straight.length; i++) for (let j = i + 1; j < straight.length; j++) {
      const p = straight[i], q = straight[j];
      if (p.f !== q.f || p.inert !== q.inert || !close(p, q)) continue; // only lines in the same state merge
      parent.set(root(p), root(q));
    }
    const groups = new Map<Drawn, Drawn[]>();
    for (const d of straight) groups.set(root(d), [...(groups.get(root(d)) ?? []), d]);
    const bundled = new Set<Drawn>();
    const lines: React.ReactNode[] = [];
    for (const g of groups.values()) {
      if (g.length < 2) continue;
      g.forEach((d) => bundled.add(d));
      // average the ends, lining each line up with the first one's direction
      const ref = g[0];
      let sx1 = 0, sy1 = 0, sx2 = 0, sy2 = 0;
      for (const d of g) {
        const flip = d2(d.x1, d.y1, ref.x1, ref.y1) > d2(d.x2, d.y2, ref.x1, ref.y1);
        sx1 += flip ? d.x2 : d.x1; sy1 += flip ? d.y2 : d.y1; sx2 += flip ? d.x1 : d.x2; sy2 += flip ? d.y1 : d.y2;
      }
      const n = g.length, bx1 = sx1 / n, by1 = sy1 / n, bx2 = sx2 / n, by2 = sy2 / n;
      const oneType = g.every((d) => d.a.type === ref.a.type);
      const color = oneType ? ref.color : '#d9dde2';
      // a bundle of minor aspects only stays as quiet as its lines
      const sw = Math.max(...g.map((d) => d.sw)) + (g.every((d) => !aspectDef(d.a.type).major) ? 0.2 : 0.4), op = Math.max(...g.map((d) => d.op));
      const inert = ref.inert, ids = g.map((d) => d.a.id);
      lines.push(
        <g key={'bundle:' + ids.join(',')} className={`hit asp bundle ${inert ? 'inert' : ''}`}
          {...(inert ? {} : tipFor({ kind: 'bundle', ids }))}
          onClick={(e) => { e.stopPropagation(); if (inert) onSelect(null); else setPop({ x: e.clientX, y: e.clientY, ids }); }}>
          <line x1={bx1} y1={by1} x2={bx2} y2={by2} stroke={color} strokeWidth={sw} strokeDasharray={oneType ? ref.dash : undefined} {...traced(oneType ? ref.dash : undefined)} opacity={op} strokeLinecap="round" />
          <line x1={bx1} y1={by1} x2={bx2} y2={by2} stroke="transparent" strokeWidth={HIT_W} />
        </g>,
      );
    }
    for (const d of drawn) {
      if (bundled.has(d)) continue;
      const { a } = d;
      lines.push(
        <g key={a.id} {...(d.inert ? {} : tipFor({ kind: 'aspect', id: a.id }))} className={`hit asp ${d.inert ? 'inert' : ''}`} onClick={(e) => { e.stopPropagation(); onSelect(d.inert ? null : { kind: 'aspect', id: a.id }); }}>
          {d.path ? <>
            <path d={d.path} fill="none" stroke={d.color} strokeWidth={d.sw} strokeDasharray={d.dash} {...traced(d.dash)} opacity={d.op} strokeLinecap="round" />
            <path d={d.path} fill="none" stroke="transparent" strokeWidth={HIT_W} />
          </> : <>
            <line x1={d.x1} y1={d.y1} x2={d.x2} y2={d.y2} stroke={d.color} strokeWidth={d.sw} strokeDasharray={d.dash} {...traced(d.dash)} opacity={d.op} strokeLinecap="round" />
            <line x1={d.x1} y1={d.y1} x2={d.x2} y2={d.y2} stroke="transparent" strokeWidth={HIT_W} />
          </>}
        </g>,
      );
    }
    els.push(<g key="aspects">{lines}</g>);
  }

  // --- planets
  // two layers: ticks, connectors and dots underneath; glyphs and degree labels on top, so a label is never crossed by a neighbour's connector
  const drawSet = (pts: Point[], disp: Map<string, number>, r: number, col: string, who: 'A' | 'B', layer: 'under' | 'over') =>
    pts.map((p, i) => {
      const d = disp.get(p.id) ?? p.lon;
      const on = selPoint?.id === p.id && selPoint.who === who;
      const lit = anyFocus && isSubject(p, who);
      const gOp = anyFocus ? (lit ? 1 : linked.has(who + p.id) ? 0.8 : DIMMED_GLYPH) : null;
      const tickR = who === 'B' ? zIn : syn ? rSep : zIn;
      const [tx1, ty1] = xy(p.lon, tickR), [tx2, ty2] = xy(p.lon, tickR - 10);
      const [lx, ly] = xy(d, r + (who === 'B' || !syn ? 20 : 20));
      const [gx, gy] = xy(d, r);
      // Degree label. One chart: on the outer side of the glyph, near its tick, written along the circle
      // (kept upright). Synastry has no room there, so it stays under the glyph.
      const outer = !syn;
      const [dx, dy] = outer ? xy(d, zIn - 19) : xy(d, r - 31);
      let rot = 0;
      if (outer) { rot = (Math.atan2(dy - C, dx - C) * 180) / Math.PI + 90; if (rot > 90) rot -= 180; if (rot <= -90) rot += 180; }
      // rounded to the nearest minute, as the tooltips and info cards are, so the same planet never reads two ways
      const mins = Math.round((p.lon % 30) * 60), deg = Math.floor(mins / 60), min = mins % 60;
      const v = intensity && !anyFocus ? intensity.point(p.id, who) : null;
      return (
        layer === 'under' ? <g key={who + p.id} className="planet" style={{ ['--i' as string]: i }} {...tipFor({ kind: 'point', id: p.id, who })} opacity={gOp ?? (v === null ? 1 : 0.32 + 0.68 * v)}>
          <line x1={tx1} y1={ty1} x2={tx2} y2={ty2} stroke={col} strokeWidth={2} />
          <line x1={tx2} y1={ty2} x2={lx} y2={ly} stroke={col} opacity={0.3} />
          {aspectMode && !syn && (() => {
            // the planet's dot on the inner circle, where its aspect lines start, joined to its glyph by the same faint line as the outer tick
            const [ix, iy] = xy(endLon(p.id, who, p.lon), rA), [gx2, gy2] = xy(d, r - 20);
            return <>
              <line x1={ix} y1={iy} x2={gx2} y2={gy2} stroke={col} opacity={0.3} />
              <circle cx={ix} cy={iy} r={2.5} fill={col} />
            </>;
          })()}
        </g> :
        <g key={who + p.id} className="planet" {...tipFor({ kind: 'point', id: p.id, who })} opacity={gOp ?? (v === null ? 1 : 0.32 + 0.68 * v)} style={{ ['--i' as string]: i, ...(lit ? { filter: `drop-shadow(0 0 10px ${inPattern(p.id, who) ? '#ff8a65' : col})` } : v !== null && v > 0.6 ? { filter: `drop-shadow(0 0 ${Math.round(4 + 10 * (v - 0.6) / 0.4)}px ${col}aa)` } : {}) }}>
          <g className="hit pl" onClick={(e) => { e.stopPropagation(); onSelect({ kind: 'point', id: p.id, who }); }} role="button" aria-label={POINTS[p.id].name}>
            <circle cx={gx} cy={gy} r={18} fill={on ? col : '#0c1620'} stroke={inPattern(p.id, who) ? '#ff8a65' : col} strokeWidth={on || lit || inPattern(p.id, who) ? 2.5 : 1} opacity={on ? 1 : 0.95} />
            {p.id === 'Sun'
              ? <SunMark x={gx} y={gy} size={21} color={on ? '#0c1620' : col} />
              : <text x={gx} y={gy + (isText(p.id) ? 0 : 1)} className={isText(p.id) ? '' : 'g'} fontSize={isText(p.id) ? 13 : 21} fontWeight={isText(p.id) ? 700 : 400} fill={on ? '#0c1620' : col} textAnchor="middle" dominantBaseline="central">{isText(p.id) ? glyph(p.id) : glyph(p.id) + '︎'}</text>}
          </g>
          {settings.showDegrees && !settings.privacy && outer && (() => {
            // a patch in the band's colour behind the label, so lines passing under it don't cut through the text
            const txt = `${deg}°${String(min).padStart(2, '0')}${p.retro ? ' ℞' : ''}`, w = txt.length * 6.1 + 4;
            return <rect x={dx - w / 2} y={dy - 6.5} width={w} height={13} rx={4} fill="#0f1d29" transform={rot ? `rotate(${rot.toFixed(1)} ${dx} ${dy})` : undefined} />;
          })()}
          {settings.showDegrees && !settings.privacy && (
            <text className="deg" x={dx} y={dy} fontSize={11} fill={DIM} textAnchor="middle" dominantBaseline="central" transform={rot ? `rotate(${rot.toFixed(1)} ${dx} ${dy})` : undefined}>{`${deg}°${String(min).padStart(2, '0')}${p.retro ? ' ℞' : ''}`}</text>
          )}
        </g>
      );
    });

  els.push(<g key="pa-u">{drawSet(pointsA, dispA, rPA, INK, 'A', 'under')}</g>);
  if (syn && pointsB) els.push(<g key="pb-u">{drawSet(pointsB, dispB, rPB, B_COL, 'B', 'under')}</g>);
  els.push(<g key="pa">{drawSet(pointsA, dispA, rPA, INK, 'A', 'over')}</g>);
  if (syn && pointsB) els.push(<g key="pb">{drawSet(pointsB, dispB, rPB, B_COL, 'B', 'over')}</g>);

  if (!aspectMode && centerLabel) {
    els.push(<text key="cl" x={C} y={C} fontSize={22} fill={DIM} textAnchor="middle" dominantBaseline="central" className="serif">{centerLabel}</text>);
  }

  return (
    <div className="wheel-box" ref={anchorRef}>
      <svg ref={svgRef} viewBox={viewBox} className={`wheel ${rview.k > 1 ? 'zoomed' : ''}`} style={{ visibility: rbox.size ? 'visible' : 'hidden' }}
        onClick={() => onSelect(null)} role="img" aria-label="Chart wheel"
        onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp}
        onClickCapture={(e) => { if (swallowClick.current) { swallowClick.current = false; e.stopPropagation(); e.preventDefault(); } }}
        onDoubleClick={(e) => { if (e.target === e.currentTarget) setView({ k: 1, x: C, y: C }); }}>
        <g key={openKey} className={drawnIn === openKey ? undefined : 'enter'}>{els}</g>
      </svg>
      <ChartTip svgRef={svgRef} ctx={ctx} off={!!pop} />
      {/* on the page itself, like the tooltip, so the header and bottom bar can't cover it */}
      {pop && createPortal(
        <>
          <div className="bundle-scrim" onPointerDown={(e) => { e.stopPropagation(); setPop(null); }} />
          <div className="bundle-pop" role="dialog" aria-label="Combined aspects" style={{ left: Math.min(pop.x + 8, window.innerWidth - 280), top: Math.min(pop.y + 8, window.innerHeight - 40 - pop.ids.length * 38) }}>
            <p className="bp-h">{pop.ids.length} aspects here</p>
            {pop.ids.map((id) => {
              const a = aspects.find((x) => x.id === id); if (!a) return null;
              const d = aspectDef(a.type);
              return (
                <button key={id} onClick={() => { setPop(null); onSelect({ kind: 'aspect', id }); }}>
                  <span className="bp-g g" style={{ color: d.color }}>{ASPECT_INFO[a.type].glyph + '\uFE0E'}</span>
                  <span className="bp-t"><span style={{ color: INK }}>{POINTS[a.a].name}</span> {ASPECT_INFO[a.type].name.toLowerCase()} <span style={{ color: syn ? B_COL : INK }}>{POINTS[a.b].name}</span>{onEnd(a, aspects) && <span className="bp-e">{onEnd(a, aspects)}</span>}{a.echo ? <span className="bp-e"> · echo</span> : null}</span>
                  {!(settings.privacy && !syn) && <span className="bp-o">{a.orb.toFixed(1)}°</span>}
                </button>
              );
            })}
          </div>
        </>,
        document.body,
      )}
      {view.k > 1.01 && !fit && (
        <div className="zoom-ctl">
          <span>{view.k < 9.95 ? view.k.toFixed(1) : '10'}×</span>
          <button onClick={() => setView({ k: 1, x: C, y: C })} aria-label="Reset zoom">Reset</button>
        </div>
      )}
    </div>
  );
}
