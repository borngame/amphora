import { useEffect, useMemo, useRef, useState } from 'react';
import type { Aspect, SettingsPreset, BodyId, SavedChart, Settings } from './astro/types';
import { computeChart } from './astro/ephemeris';
import { isAngle, natalAspects, synastryAspects } from './astro/aspects';
import { explain, type Ctx, type Selection } from './astro/interpret';
import { DEFAULTS } from './lib/defaults';
import { axisKey, axisOn, collapseMirrors, mirrorKey } from './astro/axes';
import { clearLegacyLocalSettings, legacyLocalSettings, newId, normalizeSettings } from './lib/storage';
import { signOut, type User } from 'firebase/auth';
import { auth } from './lib/firebase';
import { migrateLocal, removeChart, saveChart as cloudSave, saveSettings as cloudSaveSettings, watchCharts, watchSettings, watchPresets, savePreset, removePreset } from './lib/cloud';
import { redactEmail } from './components/Auth';
import Wheel from './components/Wheel';
import Logo from './components/Logo';
import { ChartForm, Drawer, ExportPanel, ImportPanel, InfoCard, AspectsModal, PatternsModal, PresetsDock, SavedList, SettingsPanel, SummaryModal, SynastryPicker, UserPanel } from './components/Panels';
import { loadRarity, type RarityData, aspectOdds } from './lib/rarity';
import { computeIntensity } from './lib/intensity';
import { useTrail } from './lib/trail';
import { findEcho, isEchoPair } from './lib/echo';
import { COMPOSITE_PROMPT, orbLegend, patternsMarkdown, READ_PROMPT, SKY_PROMPT, synastryPrompt, TRANSIT_PROMPT, buildSummary, chartMarkdown, comparisonMarkdown } from './lib/summary';
import { DateTime } from 'luxon';
import { POINTS, SIGNS } from './data/meanings';
import { compositeChart, davisonInput, type CompositeMethod } from './astro/composite';
import { findPatterns, findStacks } from './astro/patterns';


type Dialog = null | 'new' | 'saved' | 'synastry' | 'composite' | 'export' | 'import' | 'summary' | 'patterns' | 'aspects';

export const APP_NAME = 'Amphora';

/** the personal points: Sun to Mars and the angles (the planet filter keeps aspects touching these) */
const INNER = new Set<BodyId>(['Sun', 'Moon', 'Mercury', 'Venus', 'Mars', 'ASC', 'MC', 'DC', 'IC']);

export default function App({ user }: { user: User }) {
  // Settings live in the account (users/{uid}/prefs/settings) and follow you across devices.
  const [settings, setSettings] = useState<Settings>(DEFAULTS);
  const [settingsLoaded, setSettingsLoaded] = useState(false);
  const dirty = useRef(false); // a local change is waiting to be written; don't let an older copy overwrite it
  useEffect(() => {
    setSettingsLoaded(false);
    return watchSettings(user.uid, (saved, fromThisDevice) => {
      if (saved === null) {
        // first time on this account: carry over what this browser had, then forget the browser copy
        const legacy = legacyLocalSettings();
        const start = normalizeSettings(DEFAULTS, legacy ?? {});
        setSettings(start);
        cloudSaveSettings(user.uid, start).then(clearLegacyLocalSettings).catch(() => {});
      } else if (!fromThisDevice && !dirty.current) {
        setSettings(normalizeSettings(DEFAULTS, saved));
        clearLegacyLocalSettings();
      }
      setSettingsLoaded(true);
    }, () => { setSettingsLoaded(true); setSyncErr('Couldn\u2019t load your settings. Using the defaults for now.'); });
  }, [user.uid]);
  const [charts, setCharts] = useState<SavedChart[]>([]);
  const [chartsLoaded, setChartsLoaded] = useState(false);
  const [syncErr, setSyncErr] = useState('');
  // charts live in Firestore; anything saved in this browser before accounts existed is moved up once
  useEffect(() => {
    let stop: (() => void) | undefined, dead = false;
    migrateLocal(user.uid).catch(() => 0).finally(() => {
      if (dead) return;
      stop = watchCharts(user.uid, (list) => { setCharts(list); setChartsLoaded(true); }, () => { setSyncErr('Couldn\u2019t load your charts. Check your connection and reload.'); setChartsLoaded(true); });
    });
    return () => { dead = true; stop?.(); };
  }, [user.uid]);
  // named presets of settings, kept in the account
  const [presets, setPresets] = useState<SettingsPreset[]>([]);
  useEffect(() => watchPresets(user.uid, setPresets, () => {}), [user.uid]);
  /** only real setting keys, and never privacy mode: that belongs to the moment, not the preset */
  const presetOf = (s: Partial<Settings>): Partial<Settings> => {
    const out: Record<string, unknown> = {};
    for (const k of Object.keys(DEFAULTS) as (keyof Settings)[]) if (k !== 'privacy' && k !== 'lastPreset' && s[k] !== undefined) out[k] = s[k];
    return out as Partial<Settings>;
  };
  const failed = () => setSyncErr('Couldn\u2019t save to your account. Check your connection and try again.');
  const [activeId, setActiveId] = useState<string | undefined>(() => { try { return localStorage.getItem('astro.active') ?? undefined; } catch { return undefined; } });
  const [syn, setSyn] = useState<{ a: string; b: string } | null>(null);
  const [skyAt, setSkyAt] = useState<string | null>(null); // ISO instant of the current sky
  const [comp, setComp] = useState<{ a: string; b: string } | null>(null);
  const [compMethod, setCompMethod] = useState<CompositeMethod>('midpoint');
  const [skyKind, setSkyKind] = useState<'sky' | 'transits'>('transits'); // sky alone, or sky against the active chart
  // the info card's trail of what you opened, for its back/forward buttons
  const { sel, setSel, goBack, goForward, navProps } = useTrail();
  const [left, setLeft] = useState(false);
  const [right, setRight] = useState(false);
  const [dialog, setDialog] = useState<Dialog>(null);
  const [about, setAbout] = useState(false);

  const set = (p: Partial<Settings>) => { dirty.current = true; setSettings((s) => ({ ...s, ...p })); };
  // Close the info card when clicking anywhere outside it (wheel elements still switch the selection).
  useEffect(() => {
    if (!sel) return;
    const down = (e: PointerEvent) => {
      const t = e.target as Element | null;
      // presses on the wheel are left to the wheel: a drag pans, a click on empty space closes the card there
      if (!t || t.closest('.info') || t.closest('.wheel') || t.closest('.modal-wrap') || t.closest('.bundle-pop') || t.closest('.bundle-scrim')) return;
      setSel(null);
    };
    document.addEventListener('pointerdown', down);
    return () => document.removeEventListener('pointerdown', down);
  }, [sel]);
  // write changes to the account, batched so dragging through options doesn't send a write per click
  useEffect(() => {
    if (!settingsLoaded || !dirty.current) return;
    const t = setTimeout(() => { cloudSaveSettings(user.uid, settings).catch(failed).finally(() => { dirty.current = false; }); }, 600);
    return () => clearTimeout(t);
  }, [settings, settingsLoaded, user.uid]);
  useEffect(() => { try { if (activeId) localStorage.setItem('astro.active', activeId); } catch { /* */ } }, [activeId]);
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === 'Escape') { setAbout(false); setSel(null); setLeft(false); setRight(false); setDialog(null); } else if (e.altKey && e.key === 'ArrowLeft') goBack(); else if (e.altKey && e.key === 'ArrowRight') goForward(); }; addEventListener('keydown', k); return () => removeEventListener('keydown', k); }, []);

  const all = charts;
  const find = (id?: string) => all.find((c) => c.id === id);
  const baseChart = syn ? find(syn.a) : find(activeId) ?? all[0];
  // The sky is computed for the active chart's location, so houses are meaningful when compared.
  const skyChart: SavedChart | undefined = skyAt && baseChart ? { id: 'sky', name: 'Sky', createdAt: skyAt, input: { ...baseChart.input, utc: skyAt } } : undefined;
  const mode: 'natal' | 'synastry' | 'transits' | 'sky' | 'composite' = comp ? 'composite' : syn ? 'synastry' : skyAt ? skyKind : 'natal';
  /** single-wheel views: your natal chart, the sky on its own, or a composite */
  const single = mode === 'natal' || mode === 'sky' || mode === 'composite';
  const compA = comp ? find(comp.a) : undefined, compB = comp ? find(comp.b) : undefined;
  const compChart: SavedChart | undefined = compA && compB
    ? { id: 'composite', name: `${compA.name} + ${compB.name}`, createdAt: '', input: compMethod === 'davison' ? davisonInput(compA.input, compB.input) : compA.input }
    : undefined;
  const chartA = mode === 'composite' ? compChart : mode === 'sky' ? skyChart : baseChart;
  const chartB = syn ? find(syn.b) : mode === 'transits' ? skyChart : undefined;

  const A = useMemo(() => {
    if (mode === 'composite') {
      if (!compA || !compB) return null;
      const ca = computeChart(compA.input, settings.houseSystem), cb = computeChart(compB.input, settings.houseSystem);
      return compositeChart(compMethod, ca, cb, compA.input, compB.input, settings.houseSystem);
    }
    return chartA ? computeChart(chartA.input, settings.houseSystem) : null;
  }, [mode, chartA?.input.utc, chartA?.input.lat, chartA?.input.lon, compA, compB, compMethod, settings.houseSystem]);
  const B = useMemo(() => (chartB ? computeChart(chartB.input, settings.houseSystem) : undefined), [chartB, settings.houseSystem]);

  // Sky only: the Ascendant and Midheaven belong to a place, so they're left out along with the houses
  const visible = (id: BodyId) => !!settings.planets[id] && !(mode === 'sky' && isAngle(id));
  const pointsA = useMemo(() => A?.points.filter((p) => visible(p.id)) ?? [], [A, settings.planets, mode]);
  // Transits: the sky's own AC/MC belong to the birthplace-at-this-instant, not to the sky, so they're dropped.
  const pointsB = useMemo(() => B?.points.filter((p) => visible(p.id) && !(mode === 'transits' && isAngle(p.id))), [B, settings.planets, mode]);
  // Everything the chart has, whatever is hidden in Basic: the summary page always shows this.
  // (The South Node is the exception: it only mirrors the North Node, so it joins in only when shown.)
  const present = (id: BodyId) => id !== 'SouthNode' || !!settings.planets.SouthNode;
  const presentA = useMemo(() => A?.points.filter((p) => present(p.id) && !(mode === 'sky' && isAngle(p.id))) ?? [], [A, mode, settings.planets.SouthNode]);
  const presentB = useMemo(() => B?.points.filter((p) => present(p.id) && !(mode === 'transits' && isAngle(p.id))), [B, mode, settings.planets.SouthNode]);
  /** points hidden in Basic: their aspects and patterns leave the wheel, the overview and filtered exports */
  const axisDeps = [settings.aspectsToAcAxis, settings.aspectsToMcAxis, settings.aspectsToNodes];
  // (a point on an axis whose aspects are switched off has none to hide)
  const hiddenIds = useMemo(() => [...new Set([...presentA, ...(presentB ?? [])].map((p) => p.id).filter((id) => !settings.planets[id] && axisOn(id, settings)))], [presentA, presentB, settings.planets, ...axisDeps]);
  const aspectable = (ps: typeof pointsA) => ps.filter((p) => axisOn(p.id, settings));
  // the aspect filters shape the wheel; summaries and exports follow them only when asked (exportAll off)
  const planetFilter = (a: { a: BodyId; b: BodyId }) => settings.aspectPlanets === 'all'
    || (settings.aspectPlanets === 'touches' ? INNER.has(a.a) || INNER.has(a.b) : INNER.has(a.a) && INNER.has(a.b));
  const crossOf = (pa: typeof pointsA, pb: typeof pointsB, everyAxis = false) => {
    if (!A) return [];
    const able = everyAxis ? (ps: typeof pointsA) => ps : aspectable;
    const list = B && pb
      ? synastryAspects(able(pa), able(pb), settings.orbMode, settings.aspects, mode === 'transits' ? 0.4 : 1, mode === 'transits')
      : natalAspects(able(pa), settings.orbMode, settings.aspects);
    if (mode !== 'synastry' || !B) return list;
    // echoes: contacts that only exist because both charts share a planet position
    const natalA = natalAspects(A.points, settings.orbMode, settings.aspects), natalB = natalAspects(B.points, settings.orbMode, settings.aspects);
    return list.map((a) => ({ ...a, echo: findEcho(a, A, B, settings.echoOrb, natalA, natalB) }));
  };
  const aspectDeps = [A, B, settings.orbMode, settings.aspects, ...axisDeps, settings.echoOrb, mode];
  /** the visible points' aspects, before the aspect filters */
  const aspectsAll = useMemo(() => crossOf(pointsA, pointsB), [...aspectDeps, pointsA, pointsB]);
  /** every point's aspects, hidden ones included (summary page, unfiltered export) */
  const fullCross = useMemo(() => (hiddenIds.length ? crossOf(presentA, presentB) : aspectsAll), [...aspectDeps, presentA, presentB, hiddenIds.length, aspectsAll]);
  /** the visible points' aspects with the planet filter applied, and echoes hidden if asked; both ends of each axis */
  const aspectsRaw = useMemo(() => aspectsAll.filter((a) => planetFilter(a) && !(settings.echoes === 'hide' && a.echo)), [aspectsAll, settings.aspectPlanets, settings.echoes]);
  /** what the wheel shows: one line per contact unless mirrored aspects are switched on */
  const aspects = useMemo(() => (settings.mirrors ? aspectsRaw : collapseMirrors(aspectsRaw, !single, settings.axisEnds)), [aspectsRaw, settings.mirrors, single, settings.axisEnds]);

  // a pair's patterns are built from contacts that belong to the pair, never from echoes
  const isEcho = (p: { id: BodyId; who: 'A' | 'B' }, q: { id: BodyId; who: 'A' | 'B' }) => {
    if (mode !== 'synastry' || !A || !B || p.who === q.who) return false;
    const [pa, pb] = p.who === 'A' ? [p, q] : [q, p];
    return isEchoPair(pa.id, pb.id, A, B, settings.echoOrb);
  };
  const patternBase = (everything = false) => ({
    A: A!, B: single ? undefined : B,
    // the sky's own Ascendant and Midheaven don't take part in transits
    visible: (id: BodyId, who: 'A' | 'B') => (everything ? !(mode === 'sky' && isAngle(id)) : visible(id)) && !(who === 'B' && mode === 'transits' && isAngle(id)),
    // an axis switched off for aspects can't make shapes either
    include: (id: BodyId) => axisOn(id, settings) && (isAngle(id) ? settings.patternAngles : ['NorthNode', 'SouthNode', 'Lilith'].includes(id) ? settings.patternPoints : true),
    orbMode: settings.orbMode, enabled: settings.aspects, houses: mode !== 'sky', minors: settings.patternMinors,
  });
  const patternDeps = [A, B, single, mode, settings.planets, ...axisDeps, settings.patternAngles, settings.patternPoints, settings.patternMinors, settings.orbMode, settings.aspects, settings.echoOrb];
  /** every pattern of every point, hidden ones included (summary page, unfiltered export) */
  const fullPatterns = useMemo(() => (A ? findPatterns({ ...patternBase(true), skip: isEcho }) : []), patternDeps);
  /** the visible points' patterns, before the planet filter */
  const patternsAll = useMemo(() => (A ? findPatterns({ ...patternBase(), skip: isEcho }) : []), patternDeps);
  /** the patterns the wheel shows: the planet filter applies to their contacts too */
  const patterns = useMemo(() => (!A ? [] : settings.aspectPlanets === 'all' ? patternsAll
    : findPatterns({ ...patternBase(), skip: (p, q) => isEcho(p, q) || !planetFilter({ a: p.id, b: q.id }) })), [...patternDeps, patternsAll, settings.aspectPlanets]);
  const fullStacks = useMemo(() => (A && B && mode === 'synastry' ? findStacks(fullCross.filter((a) => !a.echo), A, B, settings.stackOrb, settings.stackMin, settings.stackMinors) : []), [A, B, mode, fullCross, settings.stackOrb, settings.stackMin, settings.stackMinors]);
  const stacks = useMemo(() => (A && B && mode === 'synastry' ? findStacks(aspects.filter((a) => !a.echo), A, B, settings.stackOrb, settings.stackMin, settings.stackMinors) : []), [A, B, mode, aspects, settings.stackOrb, settings.stackMin, settings.stackMinors]);

  // birth-frequency tables load in the background; they only feed "How common" and the Rarity view
  const [rarity, setRarity] = useState<RarityData | undefined>();
  useEffect(() => { loadRarity().then(setRarity).catch(() => {}); }, []);

  const ctx: Ctx | null = A ? { A, nameA: chartA!.name, B, nameB: chartB?.name, aspects, decanSystem: settings.decanSystem, privacy: settings.privacy, subject: mode === 'sky' ? 'sky' : mode === 'composite' ? 'relationship' : undefined, transit: mode === 'transits', patterns, stacks, stackOrb: settings.stackOrb, stackMinors: settings.stackMinors, rarity, latA: chartA?.input.lat, latB: chartB?.input.lat } : null;

  // Rarity only describes real people (birth charts, synastry); everything else falls back to Weights
  const intensity = useMemo(() => {
    if (!A || settings.intensity === 'none') return null;
    const rare = settings.intensity !== 'weights' && !!rarity && (mode === 'natal' || mode === 'synastry');
    return computeIntensity({ kind: rare ? (settings.intensity === 'both' ? 'both' : 'rarity') : 'weights', pointsA, pointsB: single ? undefined : pointsB, aspects, orbMode: settings.orbMode, orbScale: mode === 'transits' ? 0.4 : 1, synastry: mode === 'synastry', rarity, latA: chartA?.input.lat, latB: chartB?.input.lat });
  }, [A, settings.intensity, settings.orbMode, rarity, mode, single, pointsA, pointsB, aspects, chartA?.input.lat, chartB?.input.lat]);
  // the visualizer can also hide the weaker lines: the weakest third, or all but the strongest quarter
  const cutWeak = (list: typeof aspects, keepId?: string) => {
    if (!intensity || settings.intensityCut === 'all' || list.length < 4) return list;
    const ranked = [...list].sort((x, y) => intensity.aspect(y) - intensity.aspect(x));
    const keep = Math.max(3, Math.ceil(list.length * (settings.intensityCut === 'strongest' ? 0.25 : 2 / 3)));
    const kept = new Set(ranked.slice(0, keep).map((a) => a.id));
    if (keepId) kept.add(keepId); // an aspect you've opened stays visible
    return list.filter((a) => kept.has(a.id));
  };
  const wheelAspects = useMemo(() => cutWeak(aspects, sel?.kind === 'aspect' ? sel.id : undefined), [aspects, intensity, settings.intensityCut, sel]);

  // The aspect count. The total is every contact the chart makes with your orbs and aspect types:
  // those decide what counts as an aspect. Everything else that keeps one off the wheel is a filter,
  // and each hidden contact is put down to the first filter that removes it, so the numbers add up.
  // A contact is one line on the wheel: both ends of an axis count once unless mirrored aspects are on.
  const universe = useMemo(() => crossOf(presentA, presentB, true), [...aspectDeps, presentA, presentB]);
  const count = useMemo(() => {
    const unit = (a: Aspect) => (settings.mirrors ? a.id : mirrorKey(a, !single));
    const shown = new Set(wheelAspects.map(unit));
    const groups = new Map<string, Aspect[]>();
    for (const a of universe) groups.set(unit(a), [...(groups.get(unit(a)) ?? []), a]);
    const filter = settings.aspectPlanets === 'touches' ? 'Personal+' : 'Personal';
    const why = [
      'to points hidden in Basic', 'by axes switched off in Angles and nodes', `by the ${filter} planet filter`, 'as hidden echoes', 'by the weaker-aspects slider',
    ];
    const stage = (a: Aspect) => !visible(a.a) || !visible(a.b) ? 0 : !axisOn(a.a, settings) || !axisOn(a.b, settings) ? 1
      : !planetFilter(a) ? 2 : settings.echoes === 'hide' && a.echo ? 3 : 4;
    const hidden = new Map<string, number>();
    for (const [k, g] of groups) {
      if (shown.has(k)) continue;
      // the copy that got furthest decides why (an aspect to a hidden AC whose DC copy was filtered: the filter)
      const r = why[Math.max(...g.map(stage))];
      hidden.set(r, (hidden.get(r) ?? 0) + 1);
    }
    return { total: groups.size, shown: shown.size, hidden: why.filter((r) => hidden.has(r)).map((r) => [r, hidden.get(r)!] as [string, number]) };
  }, [universe, wheelAspects, settings.mirrors, settings.planets, settings.aspectPlanets, settings.echoes, single, ...axisDeps]);
  /** the summary lists both ends of each axis; the wheel may draw only one: open the one it draws */
  const onWheel = (x: Selection): Selection => {
    if (x.kind !== 'aspect' || aspects.some((a) => a.id === x.id)) return x;
    const raw = [...fullCross, ...fullNatalA].find((a) => a.id === x.id);
    const kept = raw && aspects.find((a) => mirrorKey(a, !single) === mirrorKey(raw, !single));
    return kept ? { kind: 'aspect', id: kept.id } : x;
  };
  const ex = sel && ctx ? explain(sel, ctx) : null;

  const saveChart = (c: SavedChart) => { cloudSave(user.uid, c).catch(failed); setActiveId(c.id); setSyn(null); setComp(null); setSkyAt(null); setSel(null); setDialog(null); setRight(false); };

  const natalAsp = useMemo(() => (A ? natalAspects(aspectable(A.points.filter((p) => visible(p.id))), settings.orbMode, settings.aspects) : []), [A, settings.planets, settings.orbMode, settings.aspects, ...axisDeps, mode]);
  /** A's own aspects with every point, hidden ones included */
  /**
   * The summary's aspect grid, drawn the way the wheel is: with mirrored aspects as one line, each axis is one
   * row and column (named "AC/DC") holding the end the wheel draws; with both ends, every end keeps its own.
   */
  const gridProps = () => {
    const ids = (ps: typeof presentA) => aspectable(ps).map((p) => p.id);
    const one = !settings.mirrors;
    // an axis merges only when both its ends are there; the merged row keeps the primary end's id
    const merge = (list: BodyId[]) => (one ? list.filter((id) => axisKey(id) === id || !list.includes(axisKey(id))) : list);
    const merged = (list: BodyId[]) => (one ? list.filter((id) => axisKey(id) !== id && list.includes(axisKey(id))).map(axisKey) : []);
    if (single) {
      const r = ids(presentA);
      return { rows: merge(r), cols: [], triangular: true, axes: merged(r), aspects: one ? collapseMirrors(fullNatalA, false, settings.axisEnds) : fullNatalA, profile: fullNatalA };
    }
    const r = ids(presentA), c = ids(presentB ?? []);
    return { rows: merge(r), cols: merge(c), triangular: false, axes: [...new Set([...merged(r), ...merged(c)])], aspects: one ? collapseMirrors(fullCross, true, settings.axisEnds) : fullCross, rowLabel: chartA!.name, colLabel: chartB!.name };
  };
  const fullNatalA = useMemo(() => (A ? natalAspects(aspectable(presentA), settings.orbMode, settings.aspects) : []), [A, presentA, settings.orbMode, settings.aspects, ...axisDeps]);
  const skyLabel = skyAt ? DateTime.fromISO(skyAt).setZone(baseChart?.input.tz ?? 'UTC').toFormat("d LLL yyyy, h:mm a") : '';
  /** What the summary and export list: everything, or exactly what the aspect filters let through. */
  const recordFilter = () => {
    const on = !settings.exportAll;
    const hideEcho = settings.echoes === 'hide' && mode === 'synastry';
    const cut = !!intensity && settings.intensityCut !== 'all';
    const active = on && (settings.aspectPlanets !== 'all' || hideEcho || cut || hiddenIds.length > 0);
    const keep = (a: Aspect) => planetFilter(a) && !(hideEcho && a.echo);
    const parts = [
      hiddenIds.length > 0 && `points hidden on the wheel are left out (${hiddenIds.map((id) => ({ ASC: 'AC', MC: 'MC', DC: 'DC', IC: 'IC' } as Record<string, string>)[id] ?? POINTS[id].name).join(', ')})`,
      settings.aspectPlanets === 'touches' && 'only aspects touching a personal point (Sun to Mars, or an angle); contacts between slower planets alone are left out',
      settings.aspectPlanets === 'personal' && 'only aspects between personal points (Sun to Mars, and the angles)',
      hideEcho && 'echoes (contacts that only repeat an aspect one person was born with) are left out',
      cut && (settings.intensityCut === 'strongest' ? 'only the strongest quarter of the aspects is kept' : 'the weakest third of the aspects is left out') + `, ranked by ${settings.intensity === 'weights' ? 'weight' : settings.intensity === 'rarity' ? 'rarity' : 'weight and rarity'}`,
    ].filter(Boolean);
    return {
      active,
      /** natal lists; `main` is the chart the wheel draws, the only one the intensity ranking covers */
      natal: (full: Aspect[], shown: Aspect[], main: boolean) => {
        if (!active) return full;
        if (!main) return shown.filter(planetFilter);
        // the strength cut is made on the wheel's one-line-per-contact list; mirrors of what survives come along
        const kept = new Set(cutWeak(collapseMirrors(shown.filter(keep), false, settings.axisEnds)).map((a) => mirrorKey(a, false)));
        return shown.filter((a) => keep(a) && kept.has(mirrorKey(a, false)));
      },
      cross: !active ? fullCross : (() => { const kept = new Set(cutWeak(aspects).map((a) => mirrorKey(a, true))); return aspectsRaw.filter((a) => kept.has(mirrorKey(a, true))); })(),
      patterns: active ? patterns : fullPatterns,
      stacks: active ? stacks : fullStacks,
      note: active ? `> Note: this export follows the chart's aspect filters: ${parts.join('; ')}. The aspect-balance notes still describe the full chart.\n\n` : '',
    };
  };
  const summaryProps = () => {
    const basic = settings.balance === 'basic';
    // the record (summary, export): every aspect, unless asked to follow the aspect filters
    const f = recordFilter();
    const natA = f.natal(fullNatalA, natalAsp, mode !== 'synastry' && mode !== 'transits'), patRec = f.patterns, stackRec = f.stacks;
    const note = orbLegend(settings.orbMode, mode === 'transits', settings.aspects) + f.note;
    if (!A || !chartA) return null;
    if (mode === 'natal') return { title: chartA.name, summary: buildSummary(A, false, basic), markdown: note + chartMarkdown(chartA, A, natA, undefined, basic, fullNatalA) + patternsMarkdown(patRec, stackRec, ctx), prompt: READ_PROMPT };
    if (mode === 'composite') return { title: `${chartA.name} composite`, summary: buildSummary(A, false, basic), markdown: note + chartMarkdown(chartA, A, natA, { title: `Composite chart: ${chartA.name}`, intro: [compMethod === 'davison' ? 'Davison composite: a real chart cast for the midpoint in time and space between both births.' : 'Midpoint composite: each point is the midpoint of the two natal positions; houses derived from the composite Midheaven at the average birth latitude.'] }, basic, fullNatalA) + patternsMarkdown(patRec, stackRec, ctx), prompt: COMPOSITE_PROMPT };
    if (mode === 'sky') return { title: 'Sky now', summary: buildSummary(A, true, basic), markdown: note + chartMarkdown(chartA, A, natA, { title: `The sky at ${skyLabel}`, intro: ['Planets in signs only: houses and angles depend on a location, so they are left out.'], noHouses: true }, basic, fullNatalA) + patternsMarkdown(patRec, stackRec, ctx), prompt: SKY_PROMPT };
    const md = note + comparisonMarkdown(mode as 'synastry' | 'transits', chartA, A, chartB!.name, B!, f.cross, mode === 'transits' ? `${skyLabel} (${chartA.input.tz})` : undefined) + patternsMarkdown(patRec, stackRec, ctx) + '\n\n' + chartMarkdown(chartA, A, natA, undefined, basic, fullNatalA) + (mode === 'synastry' ? '\n\n' + (() => { const nbFull = natalAspects(aspectable(B!.points.filter((p) => present(p.id))), settings.orbMode, settings.aspects), nb = natalAspects(aspectable(B!.points.filter((p) => visible(p.id))), settings.orbMode, settings.aspects); return chartMarkdown(chartB!, B!, f.natal(nbFull, nb, false), undefined, basic, nbFull); })() : '');
    return { title: mode === 'transits' ? `${chartA.name}: sky now` : `${chartA.name} × ${chartB!.name}`, markdown: md, prompt: mode === 'transits' ? TRANSIT_PROMPT : synastryPrompt(f.cross.some((a) => a.echo), settings.stackOrb, settings.stackMin, settings.stackMinors) };
  };
  const startSky = (kind: 'sky' | 'transits') => { setSyn(null); setComp(null); setSkyKind(kind); setSkyAt(new Date().toISOString()); setSel(null); };
  const exitCompare = () => { setSyn(null); setComp(null); setSkyAt(null); setSel(null); };

  const pts = A?.houseSystem !== settings.houseSystem ? ' · Placidus undefined at this latitude, using Porphyry' : '';

  // wait for the account's settings so the wheel doesn't flash with the defaults first
  if (!settingsLoaded) return <div className="auth-wrap"><div className="auth-loading"><Logo size={40} /></div></div>;

  return (
    <div className="app">
      <div className="titlebar">
        <button className="brand" onClick={() => setAbout((v) => !v)} aria-expanded={about} aria-haspopup="dialog"><Logo /><span className="brand-name">{APP_NAME}</span><span className="beta">beta</span></button>
        <div className="account">
          <span className="who" title="Signed in">{redactEmail(user.email ?? '')}</span>
          <button onClick={() => auth && signOut(auth)} aria-label="Log out" title="Log out">
            <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3" /><path d="M10 17l-5-5 5-5" /><path d="M5 12h11" /></svg>
          </button>
        </div>
        {about && (
          <>
            <div className="about-scrim" onClick={() => setAbout(false)} />
            <div className="about" role="dialog" aria-label={`About ${APP_NAME}`}>
              <p className="about-name"><Logo size={32} /> {APP_NAME}</p>
              <p>Built by <a href="https://github.com/borngame/amphora" target="_blank" rel="noopener noreferrer">borngame</a>.</p>
              <p className="dimmed">With thanks to <a href="https://nox-astrology.com" target="_blank" rel="noopener noreferrer">nox-astrology</a> for the inspiration.</p>
            </div>
          </>
        )}
      </div>
      <header className="top">
        <button className="title-btn" onClick={() => chartA && setDialog('summary')} disabled={!chartA} aria-label="Open chart summary">
          {mode === 'synastry' ? <h1>{chartA?.name} <span className="amp">×</span> <span className="b">{chartB?.name}</span></h1>
            : mode === 'transits' ? <h1>{chartA?.name} <span className="amp">×</span> <span className="b">Sky now</span></h1>
            : mode === 'sky' ? <h1><span className="b">Sky now</span></h1>
            : mode === 'composite' ? <h1>{compA?.name} <span className="amp">+</span> {compB?.name}</h1>
            : <h1>{chartA?.name ?? 'No chart yet'}{A && <span className="big3" aria-label="Sun, Moon and Rising signs">{(['Sun', 'Moon', 'ASC'] as const).map((id) => { const p = A.points.find((x) => x.id === id)!; const sg = SIGNS[Math.floor(p.lon / 30)]; return <span key={id}><span className="g">{id === 'ASC' ? 'AC ' : POINTS[id].glyph + '\uFE0E '}</span>{sg.glyph + '\uFE0E'}</span>; })}</span>}</h1>}
          {chartA && <span className="hint">Click for summary</span>}
          {chartA && (mode !== 'natal' || pts) && <p>{mode === 'synastry' ? 'Synastry · cross-aspects only' : mode === 'transits' ? `Transits for ${skyLabel} · cross-aspects only` : mode === 'sky' ? `The sky at ${skyLabel}` : mode === 'composite' ? `Composite · ${compMethod === 'davison' ? 'Davison' : 'midpoint'} method` : ''}{mode === 'natal' ? pts.replace(/^ · /, '') : pts}</p>}
        </button>
        {mode === 'synastry' && syn && (
          <button className="swap-btn" onClick={() => { setSyn({ a: syn.b, b: syn.a }); setSel(null); }} title={`Put ${chartB?.name} on the inside, with the houses`} aria-label="Reverse synastry">
            <span aria-hidden="true">⇄</span> Reverse
          </button>
        )}
        <span className="spacer" />
        {/* Sky now: hidden in synastry (and composite, later) */}
        {mode === 'composite' && (
          <div className="sky" role="radiogroup" aria-label="Composite method">
            <span className="sky-l">Method</span>
            <button role="radio" aria-checked={compMethod === 'midpoint'} className={compMethod === 'midpoint' ? 'on' : ''} onClick={() => { setCompMethod('midpoint'); setSel(null); }} title="Halfway points between each pair of planets">Midpoint</button>
            <button role="radio" aria-checked={compMethod === 'davison'} className={compMethod === 'davison' ? 'on' : ''} onClick={() => { setCompMethod('davison'); setSel(null); }} title="A real chart for the midpoint in time and place">Davison</button>
          </div>
        )}
        {chartA && mode !== 'synastry' && mode !== 'composite' && (
          <div className="sky" role="group" aria-label="Sky now">
            <span className="sky-l">Sky now</span>
            <button className={mode === 'sky' ? 'on' : ''} aria-pressed={mode === 'sky'} onClick={() => startSky('sky')} title="Today's planets on their own">Sky only</button>
            <button className={mode === 'transits' ? 'on' : ''} aria-pressed={mode === 'transits'} onClick={() => startSky('transits')} title={`Today's planets against ${baseChart?.name}`}>Transits</button>
            {skyAt && <button onClick={() => setSkyAt(new Date().toISOString())} aria-label="Refresh to the current time" title="Refresh">↻</button>}
          </div>
        )}
        {mode !== 'natal' && <button className="pill back-pill" onClick={exitCompare} aria-label="Back to natal"><span className="long">Back to natal</span><span className="short" aria-hidden="true">← Natal</span></button>}
      </header>

      <button className="edge left" onClick={() => setLeft(true)} aria-label="Open settings"><span>Settings</span></button>
      <button className="edge right" onClick={() => setRight(true)} aria-label="Open your charts"><span>Charts</span></button>

      <main className="stage">
        {A ? (
          <Wheel cardOpen={!!ex} A={A} B={B} pointsA={pointsA} pointsB={pointsB} aspects={wheelAspects} patterns={patterns} intensity={intensity} settings={settings} sel={sel} onSelect={setSel} noHouses={mode === 'sky'} centerLabel={single ? (mode === 'sky' ? 'Now' : mode === 'composite' ? 'Composite' : chartA?.name) : undefined} />
        ) : !chartsLoaded ? (
          <div className="empty"><p>Loading your charts…</p></div>
        ) : (
          <div className="empty">
            <h2>Start with a birth chart</h2>
            <p>Date, time and place of birth. It is saved to your account, and only you can see it.</p>
            <div className="row-btn"><button className="primary" onClick={() => setDialog('new')}>Enter a chart</button><button onClick={() => setDialog('import')}>Import charts</button></div>
          </div>
        )}
        {ex && <InfoCard ex={ex} onClose={() => setSel(null)} onSelect={setSel} nav={navProps} />}
      </main>

      {A && (
        <footer className="mode">
          <div className="seg big" role="radiogroup" aria-label="Detail mode">
            <button role="radio" aria-checked={settings.detail === 'simple' && single} className={settings.detail === 'simple' && single ? 'on' : ''} disabled={!single} onClick={() => set({ detail: 'simple' })}>Simple</button>
            <button role="radio" aria-checked={settings.detail === 'aspects' || !single} className={settings.detail === 'aspects' || !single ? 'on' : ''} onClick={() => set({ detail: 'aspects' })}>Aspects</button>
          </div>
          {(settings.detail === 'aspects' || !single) && <button className={`count-btn ${dialog === 'aspects' ? 'on' : ''}`} onClick={() => setDialog('aspects')} aria-haspopup="dialog">{count.shown < count.total ? `${count.shown} of ${count.total}` : count.total} aspects</button>}
          {(patterns.length > 0 || stacks.length > 0) && (
            <button className={`pat-btn ${dialog === 'patterns' || sel?.kind === 'pattern' ? 'on' : ''}`} onClick={() => setDialog('patterns')} aria-haspopup="dialog">
              <span className="g">△︎</span>Aspect patterns<span className="n">{patterns.length + stacks.length}</span>
            </button>
          )}
        </footer>
      )}

      <Drawer side="left" open={left} onClose={() => setLeft(false)} title="Settings" footer={
        <PresetsDock presets={presets} current={settings} resolve={(ps) => ({ ...normalizeSettings(DEFAULTS, ps), privacy: settings.privacy })}
          onSave={(name, replace) => { const id = replace?.id ?? newId(); savePreset(user.uid, { id, name, createdAt: replace?.createdAt ?? new Date().toISOString(), settings: presetOf(settings) }).catch(failed); set({ lastPreset: id }); }}
          onLoad={(next, id) => set({ ...presetOf(next), privacy: settings.privacy, lastPreset: id })}
          onDelete={(p) => { removePreset(user.uid, p.id).catch(failed); if (settings.lastPreset === p.id) set({ lastPreset: null }); }}
          onImport={(list) => { list.forEach(({ name, settings: ps }) => { const old = presets.find((p) => p.name.toLowerCase() === name.toLowerCase()); savePreset(user.uid, { id: old?.id ?? newId(), name, createdAt: old?.createdAt ?? new Date().toISOString(), settings: presetOf(normalizeSettings(DEFAULTS, ps)) }).catch(failed); }); return list.length; }} />
      }><SettingsPanel s={settings} set={set} /></Drawer>
      <Drawer side="right" open={right} onClose={() => setRight(false)} title="Your charts">
        <UserPanel count={charts.length} onComposite={() => setDialog('composite')} onNew={() => setDialog('new')} onSynastry={() => setDialog('synastry')} onSaved={() => setDialog('saved')} onExport={() => setDialog('export')} onImport={() => setDialog('import')} />
      </Drawer>

      {dialog === 'new' && <ChartForm onSave={saveChart} onClose={() => setDialog(null)} />}
      {dialog === 'saved' && <SavedList charts={charts} privacy={settings.privacy} activeId={chartA?.id} onClose={() => setDialog(null)} onOpen={(id) => { setActiveId(id); setSyn(null); setComp(null); setSkyAt(null); setSel(null); setDialog(null); setRight(false); }} onDelete={(id) => { removeChart(user.uid, id).catch(failed); if (syn && (syn.a === id || syn.b === id)) setSyn(null); if (comp && (comp.a === id || comp.b === id)) setComp(null); }} />}
      {dialog === 'synastry' && <SynastryPicker charts={charts} onClose={() => setDialog(null)} onGo={(a, b) => { setSyn({ a, b }); setComp(null); setSkyAt(null); setSel(null); setDialog(null); setRight(false); }} />}
      {dialog === 'composite' && <SynastryPicker title="Composite" goLabel="Draw composite" labelA="First chart" labelB="Second chart" charts={charts} onClose={() => setDialog(null)} onGo={(a, b) => { setComp({ a, b }); setSyn(null); setSkyAt(null); setSel(null); setDialog(null); setRight(false); }} />}
      {dialog === 'summary' && ctx && (() => { const sp = summaryProps(); return sp && <SummaryModal {...sp} patterns={fullPatterns} stacks={fullStacks} filtered={!settings.exportAll} onFiltered={(v) => set({ exportAll: !v })} names={ctx} balance={settings.balance} onBalance={(b) => set({ balance: b })} noHouses={mode === 'sky'} privacy={settings.privacy} birth={mode === 'natal' ? chartA?.input : undefined} grid={gridProps()} onSelect={(x) => { if (single && x.kind === 'aspect' && settings.detail === 'simple') set({ detail: 'aspects' }); setSel(onWheel(x)); setDialog(null); }} onClose={() => setDialog(null)} />; })()}
      {dialog === 'patterns' && <PatternsModal patterns={patterns} stacks={stacks} names={ctx} selected={sel?.kind === 'pattern' ? sel.key : undefined} onSelect={(x) => { setSel(x); setDialog(null); if (single && settings.detail === 'simple') set({ detail: 'aspects' }); }} onClose={() => setDialog(null)} />}
      {dialog === 'aspects' && (
        <AspectsModal aspects={wheelAspects} total={count.total} hiddenBy={count.hidden} nameA={single ? undefined : chartA?.name} nameB={single ? undefined : chartB?.name} whoA={single ? undefined : `${chartA?.name}'s`} whoB={single ? undefined : mode === 'transits' ? 'transiting' : `${chartB?.name}'s`} hideOrbs={settings.privacy && single}
          odds={rarity && (mode === 'natal' || mode === 'synastry') && A ? (a) => {
            const p = A.points.find((x) => x.id === a.a), q = (mode === 'synastry' ? B : A)?.points.find((x) => x.id === a.b);
            return p && q ? aspectOdds(rarity, a, p.lon, q.lon, mode === 'synastry') : null;
          } : undefined}
          weight={(() => { const wi = A ? computeIntensity({ kind: 'weights', pointsA, pointsB: single ? undefined : pointsB, aspects: wheelAspects, orbMode: settings.orbMode, orbScale: mode === 'transits' ? 0.4 : 1, synastry: mode === 'synastry', latA: chartA?.input.lat, latB: chartB?.input.lat }) : null; return wi ? wi.aspect : undefined; })()}
          onSelect={(x) => { setSel(x); setDialog(null); }} onClose={() => setDialog(null)} />
      )}
      {dialog === 'export' && <ExportPanel charts={charts} privacy={settings.privacy} onClose={() => setDialog(null)} />}
      {dialog === 'import' && <ImportPanel onClose={() => setDialog(null)} onImport={(list) => { Promise.all(list.map((c) => cloudSave(user.uid, c))).catch(failed); }} />}
      <a className="privacy-link" href="/privacy.html" target="_blank" rel="noopener">Privacy</a>
      {syncErr && <div className="sync-err" role="alert" onClick={() => setSyncErr('')}>{syncErr}</div>}
    </div>
  );
}
