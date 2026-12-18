import { useEffect, useMemo, useRef, useState } from 'react';
import type { SettingsPreset, BodyId, SavedChart, Settings } from './astro/types';
import { computeChart } from './astro/ephemeris';
import { explain, type Ctx, type Selection } from './astro/interpret';
import { DEFAULTS } from './lib/defaults';
import { axisKey, mirrorKey } from './astro/axes';
import { computeCounted, lineOnly } from './lib/counted';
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
import { compositePrompt, modelNote, orbLegend, patternsMarkdown, readPrompt, skyPrompt, synastryPrompt, transitPrompt, buildSummary, chartMarkdown, comparisonMarkdown } from './lib/summary';
import { DateTime } from 'luxon';
import { POINTS, SIGNS } from './data/meanings';
import { compositeChart, davisonInput, type CompositeMethod } from './astro/composite';


type Dialog = null | 'new' | 'edit' | 'saved' | 'synastry' | 'composite' | 'export' | 'import' | 'summary' | 'patterns' | 'aspects';

export const APP_NAME = 'Amphora';
/** kept as they are when a preset loads, and never saved into one */
const NOT_IN_PRESETS = new Set<keyof Settings>(['privacy', 'lastPreset', 'weighLikePlanets']);
/** one shared empty list, so memos don't see a new one every render */
const NONE: never[] = [];

/** the personal points: Sun to Mars and the angles (the planet filter keeps aspects touching these) */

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
  /** only real setting keys, and never privacy mode (it belongs to the moment) or how the chatbot reads (it belongs to the person) */
  const presetOf = (s: Partial<Settings>): Partial<Settings> => {
    const out: Record<string, unknown> = {};
    for (const k of Object.keys(DEFAULTS) as (keyof Settings)[]) if (!NOT_IN_PRESETS.has(k) && s[k] !== undefined) out[k] = s[k];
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
  /** the saved chart being edited */
  const [editId, setEditId] = useState<string | null>(null);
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

  // What counts: one set of aspects, decided once from the settings, that every view below reads.
  // Nothing a setting leaves out comes back anywhere; the aspect list counts it, and exports name it.
  const counted = useMemo(() => (A ? computeCounted({ A, B: single ? undefined : B, mode, s: settings }) : null), [A, B, single, mode, settings]);
  const pointsA = counted?.shownA ?? NONE, pointsB = counted?.shownB;
  /** one line per contact (or both ends, with mirrored aspects on): the wheel, the aspect list, the grid, the cards */
  const aspects = counted?.lines ?? NONE;
  const patterns = counted?.patterns ?? NONE, stacks = counted?.stacks ?? NONE;
  // hidden axis ends whose axis still counts: the wheel draws lines to them, without a glyph
  const lineEndsA = useMemo(() => (counted ? lineOnly(counted.aspA, counted.shownA) : NONE), [counted]);
  const lineEndsB = useMemo(() => (counted?.aspB && counted.shownB ? lineOnly(counted.aspB, counted.shownB) : NONE), [counted]);

  // birth-frequency tables load in the background; they only feed "How common" and the Rarity view
  const [rarity, setRarity] = useState<RarityData | undefined>();
  useEffect(() => { loadRarity().then(setRarity).catch(() => {}); }, []);

  const ctx: Ctx | null = A ? { A, nameA: chartA!.name, B, nameB: chartB?.name, aspects, decanSystem: settings.decanSystem, privacy: settings.privacy, subject: mode === 'sky' ? 'sky' : mode === 'composite' ? 'relationship' : undefined, transit: mode === 'transits', patterns, stacks, stackOrb: settings.stackOrb, stackMinors: settings.stackMinors, rarity, latA: chartA?.input.lat, latB: chartB?.input.lat } : null;

  // The visualizer only brightens what counts. Rarity only describes real people (birth charts, synastry); everything else falls back to Weights.
  const intensity = useMemo(() => {
    if (!A || settings.intensity === 'none') return null;
    const rare = settings.intensity !== 'weights' && !!rarity && (mode === 'natal' || mode === 'synastry');
    return computeIntensity({ kind: rare ? (settings.intensity === 'both' ? 'both' : 'rarity') : 'weights', pointsA, pointsB: single ? undefined : pointsB, aspects, orbMode: settings.orbMode, orbScale: mode === 'transits' ? 0.4 : 1, synastry: mode === 'synastry', rarity, latA: chartA?.input.lat, latB: chartB?.input.lat });
  }, [A, settings.intensity, settings.orbMode, rarity, mode, single, pointsA, pointsB, aspects, chartA?.input.lat, chartB?.input.lat]);

  /** an aspect picked through its other axis end (an export, an old link): open the line the wheel draws */
  const onWheel = (x: Selection): Selection => {
    if (x.kind !== 'aspect' || aspects.some((a) => a.id === x.id)) return x;
    const raw = counted?.raw.find((a) => a.id === x.id);
    const kept = raw && aspects.find((a) => mirrorKey(a, !single) === mirrorKey(raw, !single));
    return kept ? { kind: 'aspect', id: kept.id } : x;
  };
  const ex = sel && ctx ? explain(sel, ctx) : null;

  /** mark a chart's birth time as exact (or not): it changes how chatbot readings hedge */
  const setExact = (id: string, v: boolean) => { const c = find(id); if (c) cloudSave(user.uid, { ...c, exactTime: v }).catch(failed); };
  const saveChart = (c: SavedChart) => { cloudSave(user.uid, c).catch(failed); setActiveId(c.id); setSyn(null); setComp(null); setSkyAt(null); setSel(null); setDialog(null); setRight(false); };

  /**
   * The summary's aspect grid, drawn the way the wheel is: with mirrored aspects as one line, each axis is one
   * row and column (named "AC/DC") holding the end the wheel draws; with both ends, every end keeps its own.
   */
  const gridProps = () => {
    const ids = (ps: { id: BodyId }[] = []) => ps.map((p) => p.id);
    const one = !settings.mirrors;
    // an axis merges only when both its ends are there; the merged row keeps the primary end's id
    const merge = (list: BodyId[]) => (one ? list.filter((id) => axisKey(id) === id || !list.includes(axisKey(id))) : list);
    const merged = (list: BodyId[]) => (one ? list.filter((id) => axisKey(id) !== id && list.includes(axisKey(id))).map(axisKey) : []);
    const r = ids(counted?.aspA);
    // "Many / No …" notes describe the chart only while no contacts or strength setting is shaping the list
    if (single) return { rows: merge(r), cols: [], triangular: true, axes: merged(r), aspects, profile: counted?.relative ? null : counted?.raw };
    const c = ids(counted?.aspB);
    return { rows: merge(r), cols: merge(c), triangular: false, axes: [...new Set([...merged(r), ...merged(c)])], aspects, rowLabel: chartA!.name, colLabel: chartB!.name };
  };
  const skyLabel = skyAt ? DateTime.fromISO(skyAt).setZone(baseChart?.input.tz ?? 'UTC').toFormat("d LLL yyyy, h:mm a") : '';
  /** The summary and the export: exactly what counts, headed by the model that decided it. */
  const summaryProps = () => {
    if (!A || !chartA || !counted) return null;
    const basic = settings.balance === 'basic';
    const has = (pts?: { id: BodyId }[]) => { const set = new Set((pts ?? []).map((p) => p.id)); return (id: BodyId) => set.has(id); };
    const countsA = has(counted.shownA), countsB = has(counted.shownB);
    const pat = [
      `Patterns are built from the planets${settings.patternAngles ? ', the angles' : ''}${settings.patternPoints ? ', the nodes and Lilith' : ''}${settings.patternMinors ? ', with minor-aspect shapes' : ''}, and only from contacts listed here.`,
      counted.relative ? 'There are no "Many / No …" aspect-type notes: with the contacts or strength setting on, they would describe the setting, not the chart.' : '',
    ].filter(Boolean);
    const note = modelNote([...counted.leftOut, ...pat], orbLegend(settings.orbMode, mode === 'transits', settings.aspects));
    // how the person wants the chatbot to read: the nodes' weight, and which birth times are exact
    const timeOf = (c?: SavedChart) => (c ? [{ id: c.id, name: c.name, exact: !!c.exactTime }] : []);
    const times = mode === 'composite' ? [...timeOf(compA), ...timeOf(compB)] : mode === 'sky' ? [] : mode === 'synastry' ? [...timeOf(chartA), ...timeOf(chartB)] : timeOf(chartA);
    // which minor points' aspects to weigh like a planet's: only points that count here (in either chart)
    const here = (id: BodyId) => countsA(id) || countsB(id) || counted.aspA.some((p) => p.id === id) || !!counted.aspB?.some((p) => p.id === id);
    const W = settings.weighLikePlanets;
    const POINT_NAME = { Lilith: 'Black Moon Lilith', ASC: 'the AC–DC axis', MC: 'the MC–IC axis', NorthNode: 'the nodes' } as const;
    const keys = (Object.keys(POINT_NAME) as (keyof typeof POINT_NAME)[]).filter((k) => here(k));
    const read = { full: keys.filter((k) => W[k]).map((k) => POINT_NAME[k]), minor: (['Lilith', 'NorthNode'] as const).filter((k) => here(k) && !W[k]).map((k) => POINT_NAME[k]), times };
    const allExact = times.length > 0 && times.every((t) => t.exact);
    const extraA = { counts: countsA, profile: !counted.relative, exactTime: mode === 'composite' ? allExact : !!chartA.exactTime };
    const own = (title?: { title: string; intro: string[]; noHouses?: boolean }) => chartMarkdown(chartA, A, counted.natalA, title, basic, extraA);
    const pats = patternsMarkdown(patterns, stacks, ctx);
    if (mode === 'natal') return { title: chartA.name, summary: buildSummary(A, false, basic, countsA), markdown: note + own() + pats, prompt: readPrompt(read), times };
    if (mode === 'composite') return { title: `${chartA.name} composite`, summary: buildSummary(A, false, basic, countsA), markdown: note + own({ title: `Composite chart: ${chartA.name}`, intro: [compMethod === 'davison' ? 'Davison composite: a real chart cast for the midpoint in time and space between both births.' : 'Midpoint composite: each point is the midpoint of the two natal positions; houses derived from the composite Midheaven at the average birth latitude.'] }) + pats, prompt: compositePrompt(read), times };
    if (mode === 'sky') return { title: 'Sky now', summary: buildSummary(A, true, basic, countsA), markdown: note + own({ title: `The sky at ${skyLabel}`, intro: ['Planets in signs only: houses and angles depend on a location, so they are left out.'], noHouses: true }) + pats, prompt: skyPrompt(read), times };
    const md = note + comparisonMarkdown(mode as 'synastry' | 'transits', chartA, A, chartB!.name, B!, counted.raw, mode === 'transits' ? `${skyLabel} (${chartA.input.tz})` : undefined, countsA, countsB) + pats
      + '\n\n' + own() + (mode === 'synastry' ? '\n\n' + chartMarkdown(chartB!, B!, counted.natalB ?? [], undefined, basic, { counts: countsB, profile: !counted.relative, exactTime: !!chartB!.exactTime }) : '');
    return { title: mode === 'transits' ? `${chartA.name}: sky now` : `${chartA.name} × ${chartB!.name}`, markdown: md, prompt: mode === 'transits' ? transitPrompt(read) : synastryPrompt(counted.raw.some((a) => a.echo), settings.stackOrb, settings.stackMin, settings.stackMinors, read), times };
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
          <Wheel cardOpen={!!ex} A={A} B={B} pointsA={pointsA} pointsB={pointsB} aspects={aspects} lineEndsA={lineEndsA} lineEndsB={lineEndsB} patterns={patterns} intensity={intensity} settings={settings} sel={sel} onSelect={setSel} noHouses={mode === 'sky'} centerLabel={single ? (mode === 'sky' ? 'Now' : mode === 'composite' ? 'Composite' : chartA?.name) : undefined} />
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
          {(settings.detail === 'aspects' || !single) && <button className={`count-btn ${dialog === 'aspects' ? 'on' : ''}`} onClick={() => setDialog('aspects')} aria-haspopup="dialog">{aspects.length < (counted?.total ?? 0) ? `${aspects.length} of ${counted!.total}` : aspects.length} aspects</button>}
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
      {/* editing saves in place and goes back to the list; whatever is on screen redraws with the new details */}
      {dialog === 'edit' && editId && find(editId) && <ChartForm key={editId} initial={find(editId)} onSave={(c) => { cloudSave(user.uid, c).catch(failed); setDialog('saved'); }} onClose={() => setDialog('saved')} />}
      {dialog === 'saved' && <SavedList charts={charts} privacy={settings.privacy} activeId={chartA?.id} onEdit={(id) => { setEditId(id); setDialog('edit'); }} onClose={() => setDialog(null)} onOpen={(id) => { setActiveId(id); setSyn(null); setComp(null); setSkyAt(null); setSel(null); setDialog(null); setRight(false); }} onDelete={(id) => { removeChart(user.uid, id).catch(failed); if (syn && (syn.a === id || syn.b === id)) setSyn(null); if (comp && (comp.a === id || comp.b === id)) setComp(null); }} />}
      {dialog === 'synastry' && <SynastryPicker charts={charts} onClose={() => setDialog(null)} onGo={(a, b) => { setSyn({ a, b }); setComp(null); setSkyAt(null); setSel(null); setDialog(null); setRight(false); }} />}
      {dialog === 'composite' && <SynastryPicker title="Composite" goLabel="Draw composite" labelA="First chart" labelB="Second chart" charts={charts} onClose={() => setDialog(null)} onGo={(a, b) => { setComp({ a, b }); setSyn(null); setSkyAt(null); setSel(null); setDialog(null); setRight(false); }} />}
      {dialog === 'summary' && ctx && (() => { const sp = summaryProps(); return sp && <SummaryModal {...sp} patterns={patterns} stacks={stacks} leftOut={counted?.leftOut ?? []} weigh={settings.weighLikePlanets} onWeigh={(w) => set({ weighLikePlanets: { ...settings.weighLikePlanets, ...w } })} onExact={setExact} names={ctx} balance={settings.balance} onBalance={(b) => set({ balance: b })} noHouses={mode === 'sky'} privacy={settings.privacy} birth={mode === 'natal' ? chartA?.input : undefined} grid={gridProps()} onSelect={(x) => { if (single && x.kind === 'aspect' && settings.detail === 'simple') set({ detail: 'aspects' }); setSel(onWheel(x)); setDialog(null); }} onClose={() => setDialog(null)} />; })()}
      {dialog === 'patterns' && <PatternsModal patterns={patterns} stacks={stacks} names={ctx} selected={sel?.kind === 'pattern' ? sel.key : undefined} onSelect={(x) => { setSel(x); setDialog(null); if (single && settings.detail === 'simple') set({ detail: 'aspects' }); }} onClose={() => setDialog(null)} />}
      {dialog === 'aspects' && (
        <AspectsModal aspects={aspects} total={counted?.total ?? 0} hiddenBy={counted?.hidden ?? []} nameA={single ? undefined : chartA?.name} nameB={single ? undefined : chartB?.name} whoA={single ? undefined : `${chartA?.name}'s`} whoB={single ? undefined : mode === 'transits' ? 'transiting' : `${chartB?.name}'s`} hideOrbs={settings.privacy && single}
          odds={rarity && (mode === 'natal' || mode === 'synastry') && A ? (a) => {
            const p = A.points.find((x) => x.id === a.a), q = (mode === 'synastry' ? B : A)?.points.find((x) => x.id === a.b);
            return p && q ? aspectOdds(rarity, a, p.lon, q.lon, mode === 'synastry') : null;
          } : undefined}
          weight={(() => { const wi = A ? computeIntensity({ kind: 'weights', pointsA, pointsB: single ? undefined : pointsB, aspects, orbMode: settings.orbMode, orbScale: mode === 'transits' ? 0.4 : 1, synastry: mode === 'synastry', latA: chartA?.input.lat, latB: chartB?.input.lat }) : null; return wi ? wi.aspect : undefined; })()}
          onSelect={(x) => { setSel(x); setDialog(null); }} onClose={() => setDialog(null)} />
      )}
      {dialog === 'export' && <ExportPanel charts={charts} privacy={settings.privacy} onClose={() => setDialog(null)} />}
      {dialog === 'import' && <ImportPanel onClose={() => setDialog(null)} onImport={(list) => { Promise.all(list.map((c) => cloudSave(user.uid, c))).catch(failed); }} />}
      <a className="privacy-link" href="/privacy.html" target="_blank" rel="noopener">Privacy</a>
      {syncErr && <div className="sync-err" role="alert" onClick={() => setSyncErr('')}>{syncErr}</div>}
    </div>
  );
}
