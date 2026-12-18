import { Fragment, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { AXIS_NAME, axisKey, axisOn } from '../astro/axes';
import { BUILT_IN, isBuiltInName, presetChanges } from '../lib/presets';
import type { AspectId, BodyId, ChartInput, OrbMode, SavedChart, Settings, SettingsPreset } from '../astro/types';
import { ASPECTS, LUMINARY_BONUS, ORB_SCALE, aspectDef, isAngle } from '../astro/aspects';
import { ASPECT_INFO, POINTS } from '../data/meanings';
import type { Explanation, Selection } from '../astro/interpret';
import { allZones, searchPlaces, toUtc, type Place } from '../lib/geo';
import { downloadJson, newId } from '../lib/storage';

/* ---------- generic bits ---------- */

export function Drawer({ side, open, onClose, title, children, footer }: { side: 'left' | 'right'; open: boolean; onClose: () => void; title: string; children: React.ReactNode; footer?: React.ReactNode }) {
  return (
    <>
      <div className={`scrim ${open ? 'on' : ''}`} onClick={onClose} />
      <aside className={`drawer ${side} ${open ? 'open' : ''}`} aria-hidden={!open}>
        <header><h2>{title}</h2><button className="x" onClick={onClose} aria-label="Close">×</button></header>
        <div className="drawer-body">{children}</div>
        {footer}
      </aside>
    </>
  );
}

export function Modal({ title, onClose, children, wide }: { title: string; onClose: () => void; children: React.ReactNode; wide?: boolean }) {
  return (
    <div className="modal-wrap" onClick={onClose}>
      <div className={`modal ${wide ? 'wide' : ''}`} onClick={(e) => e.stopPropagation()} role="dialog" aria-label={title}>
        <header><h2>{title}</h2><button className="x" onClick={onClose} aria-label="Close">×</button></header>
        {children}
      </div>
    </div>
  );
}

function Toggle({ label, on, onChange, glyph, disabled, title }: { label: string; on: boolean; onChange: (v: boolean) => void; glyph?: string; disabled?: boolean; title?: string }) {
  return (
    <button className={`tog ${on ? 'on' : ''}`} aria-pressed={on} disabled={disabled} title={title} onClick={() => onChange(!on)}>
      {glyph && <span className="g tg">{glyph}</span>}{label}
    </button>
  );
}

function Seg<T extends string>({ value, options, onChange }: { value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <div className="seg" role="radiogroup">
      {options.map(([v, l]) => (
        <button key={v} role="radio" aria-checked={value === v} className={value === v ? 'on' : ''} onClick={() => onChange(v)}>{l}</button>
      ))}
    </div>
  );
}

/* ---------- Settings drawer ---------- */

const PLANET_IDS: BodyId[] = ['Sun', 'Moon', 'Mercury', 'Venus', 'Mars', 'Jupiter', 'Saturn', 'Uranus', 'Neptune', 'Pluto'];
const POINT_IDS: BodyId[] = ['NorthNode', 'SouthNode', 'Lilith', 'ASC', 'MC', 'DC', 'IC'];
/** the classic groups: personal (Sun–Mars), social (Jupiter, Saturn: about 1 and 2.5 years a sign), outer (Uranus–Pluto: generational) */
const GROUPS = [['Personal', ['Sun', 'Moon', 'Mercury', 'Venus', 'Mars']], ['Social', ['Jupiter', 'Saturn']], ['Outer', ['Uranus', 'Neptune', 'Pluto']]] as [string, BodyId[]][];

/** A slider that snaps to a few named stops */
function Stops<T extends string>({ value, options, onChange, disabled }: { value: T; options: [T, string][]; onChange: (v: T) => void; disabled?: boolean }) {
  const i = Math.max(0, options.findIndex(([v]) => v === value));
  return (
    <div className={`stops ${disabled ? 'off' : ''}`}>
      <input type="range" min={0} max={options.length - 1} step={1} value={i} disabled={disabled} aria-valuetext={options[i][1]} onChange={(e) => onChange(options[Number(e.target.value)][0])} />
      <div className="stops-l">{options.map(([v, l], j) => <button key={v} className={j === i ? 'on' : ''} disabled={disabled} onClick={() => onChange(v)}>{l}</button>)}</div>
    </div>
  );
}

/** A settings group that folds away; closed until opened. The hint shows the current choice while it's closed. */
function Sec({ title, hint, className, children }: { title: string; hint?: React.ReactNode; className?: string; children: React.ReactNode }) {
  return (
    <details className={`set ${className ?? ''}`}>
      <summary><h3>{title}</h3>{hint && <span className="set-hint" title={typeof hint === 'string' ? hint : undefined}>{hint}</span>}<span className="chev" aria-hidden="true" /></summary>
      <div className="set-body">{children}</div>
    </details>
  );
}

/** the four angles by their usual abbreviations, everything else by name */
const ANGLE_SHORT: Partial<Record<BodyId, string>> = { ASC: 'AC', MC: 'MC', DC: 'DC', IC: 'IC' };
const shortName = (id: BodyId) => ANGLE_SHORT[id] ?? POINTS[id].name;
/** every point that can take aspects, in wheel order; and the personal ones */
const ASPECTING: BodyId[] = ['Sun', 'Moon', 'Mercury', 'Venus', 'Mars', 'Jupiter', 'Saturn', 'Uranus', 'Neptune', 'Pluto', 'NorthNode', 'SouthNode', 'Lilith', 'ASC', 'MC', 'DC', 'IC'];
const PERSONAL_PTS: BodyId[] = ['Sun', 'Moon', 'Mercury', 'Venus', 'Mars', 'ASC', 'MC', 'DC', 'IC'];

/** the three axes, for the Nodes, angles and Lilith settings */
const AXES = [
  { key: 'aspectsToAcAxis', name: 'AC–DC axis', short: 'AC–DC', ends: ['ASC', 'DC'] },
  { key: 'aspectsToMcAxis', name: 'MC–IC axis', short: 'MC–IC', ends: ['MC', 'IC'] },
  { key: 'aspectsToNodes', name: 'nodal axis', short: 'Nodal', ends: ['NorthNode', 'SouthNode'] },
] as const;
/** what "Count aspects to" switches: the three axes, and Lilith */
const COUNT_TO = [...AXES, { key: 'aspectsToLilith', name: 'Black Moon Lilith', short: 'Lilith', ends: ['Lilith'] }] as const;

/** which setting groups are open; all start closed and stay as you left them while the app is open */
const groupOpen: Record<string, boolean> = {};

/** A group of setting sections (What counts, How it's drawn, Patterns) that folds away as a whole. */
function Group({ id, title, note, children }: { id: string; title: string; note: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(!!groupOpen[id]);
  return (
    <details className="set-fold" open={open} onToggle={(e) => { const v = (e.currentTarget as HTMLDetailsElement).open; groupOpen[id] = v; if (v !== open) setOpen(v); }}>
      <summary><h4>{title}</h4><span className="chev" aria-hidden /></summary>
      <p className="set-fold-note">{note}</p>
      {children}
    </details>
  );
}

export function SettingsPanel({ s, set }: { s: Settings; set: (p: Partial<Settings>) => void }) {
  const setPlanet = (id: BodyId, v: boolean) => set({ planets: { ...s.planets, [id]: v } });
  const setAsp = (id: AspectId, v: boolean) => set({ aspects: { ...s.aspects, [id]: v } });
  const group = (ids: BodyId[], v: boolean) => set({ planets: { ...s.planets, ...Object.fromEntries(ids.map((i) => [i, v])) } });
  const aGroup = (major: boolean, v: boolean) => set({ aspects: { ...s.aspects, ...Object.fromEntries(ASPECTS.filter((a) => a.major === major).map((a) => [a.id, v])) } });
  const allOn = (ids: BodyId[]) => ids.every((i) => s.planets[i]);
  const [tab, setTab] = useState<'basic' | 'aspects' | 'advanced'>('basic');
  const aAllOn = (major: boolean) => ASPECTS.filter((a) => a.major === major).every((a) => s.aspects[a.id]);

  return (
    <>
      <div className="set-tabs" role="tablist">
        {(['basic', 'aspects', 'advanced'] as const).map((t) => <button key={t} role="tab" aria-selected={tab === t} className={tab === t ? 'on' : ''} onClick={() => setTab(t)}>{{ basic: 'Basic', aspects: 'Aspects', advanced: 'Advanced' }[t]}</button>)}
      </div>
      {tab === 'basic' && <>
        <Sec title="Privacy mode" hint={s.privacy ? 'On' : 'Off'} className="privacy-set">
          <Toggle label={s.privacy ? 'On' : 'Off'} on={s.privacy} onChange={(v) => set({ privacy: v })} />
          <p className="note">Safe for screenshots and onlookers. Hides every degree, birth details in your chart lists, and orbs on single charts. Orbs stay visible in synastry and Sky now.</p>
        </Sec>
        <Sec title="Planets" hint={(() => { const on = GROUPS.filter(([, ids]) => allOn(ids)).map(([n]) => n); return on.length === 3 ? 'All' : on.length ? on.join(', ') : PLANET_IDS.some((id) => s.planets[id]) ? 'Custom' : 'None'; })()}>
          <div className="togs">{GROUPS.map(([name, ids]) => <Toggle key={name} label={name} on={allOn(ids)} onChange={(v) => group(ids, v)} />)}</div>
          <p className="note">Personal: Sun to Mars. Social: Jupiter and Saturn. Outer: Uranus, Neptune and Pluto, which stay in a sign for years and describe a generation. Hiding a planet leaves it and its aspects out everywhere: the wheel, lists, summaries and exports.</p>
        </Sec>
        <Sec title="Nodes, angles and Lilith" hint={`${POINT_IDS.filter((i) => s.planets[i]).length} of ${POINT_IDS.length}`}>
          <div className="set-h"><span className="note">Show</span><Toggle label="All" on={allOn(POINT_IDS)} onChange={(v) => group(POINT_IDS, v)} /></div>
          <div className="togs">{POINT_IDS.map((id) => <Toggle key={id} glyph={isAngle(id) ? undefined : POINTS[id].glyph} label={POINTS[id].name} on={s.planets[id]} onChange={(v) => setPlanet(id, v)} />)}</div>
          <p className="note">Nodes and Lilith use mean positions. Hiding a point leaves it and its aspects out everywhere. The DC, IC and South Node are the exception: hiding one only hides its glyph, and its axis counts while the other end is shown.</p>
        </Sec>
        <Sec title="Wheel extras" hint={[s.showDecans && 'Decans', s.showDegrees && !s.privacy && 'Degrees'].filter(Boolean).join(', ') || 'Minimal'}>
          <div className="togs">
            <Toggle label="Decans ring" on={s.showDecans} onChange={(v) => set({ showDecans: v })} />
            <Toggle label={s.privacy ? 'Degree labels (privacy on)' : 'Degree labels'} on={s.showDegrees && !s.privacy} onChange={(v) => !s.privacy && set({ showDegrees: v })} />
          </div>
        </Sec>
      </>}
      {tab === 'aspects' && <>
        <Group id="drawn" title="How it's drawn" note="Changes the wheel only. Never adds or leaves out an aspect.">
          <Sec title="Intensity visualizer" hint={{ none: 'None', weights: 'Weights', rarity: 'Rarity', both: 'Both' }[s.intensity]}>
            <Seg value={s.intensity} onChange={(v) => set({ intensity: v })} options={[['none', 'None'], ['weights', 'Weights'], ['rarity', 'Rarity'], ['both', 'Both']]} />
            <p className="note">{INTENSITY_NOTE[s.intensity]}</p>
          </Sec>
        <Sec title="Mirrored aspects" hint={s.mirrors ? 'Both ends' : 'One line'}>
          <Seg value={s.mirrors ? 'both' : 'one'} onChange={(v) => set({ mirrors: v === 'both' })} options={[['one', 'One line'], ['both', 'Both ends']]} />
          <p className="note">{s.mirrors ? 'Each contact is drawn to both ends of its axis, and still counts once.' : 'Each contact is drawn once, to the end set below.'} The contacts are the same either way.</p>
          <h4 className="sub">Draw to</h4>
          {AXES.map((x) => {
            const k = x.ends[0] as keyof Settings['axisEnds'];
            const both = x.ends.every((e) => s.planets[e]) && s[x.key] && !s.mirrors;
            return <div key={x.key} className={`echo-gap ${both ? '' : 'off'}`}><span>{x.short}</span>
              <Seg value={s.axisEnds[k]} onChange={(v) => both && set({ axisEnds: { ...s.axisEnds, [k]: v } })} options={[['auto', 'Auto'], [x.ends[0], shortName(x.ends[0])], [x.ends[1], shortName(x.ends[1])]] as [string, string][]} /></div>;
          })}
          <p className="note">For One line, when both ends are shown. Auto: a conjunction goes to the end it sits on, anything else to the AC, MC or North Node.</p>
        </Sec>
        </Group>
        <Group id="counts" title="What counts" note="Decides which aspects exist, everywhere: the wheel, the aspect list and grid, info cards, patterns, summaries and exports. What these leave out is gone, not just hidden.">
          {[true, false].map((major) => (
            <Sec key={String(major)} title={major ? 'Major aspects' : 'Minor aspects'} hint={`${ASPECTS.filter((a) => a.major === major && s.aspects[a.id]).length} of ${ASPECTS.filter((a) => a.major === major).length}`}>
              <div className="set-h"><span className="note">Show</span><Toggle label="All" on={aAllOn(major)} onChange={(v) => aGroup(major, v)} /></div>
              <div className="togs">
                {ASPECTS.filter((a) => a.major === major).map((a) => (
                  <button key={a.id} className={`tog ${s.aspects[a.id] ? 'on' : ''}`} aria-pressed={s.aspects[a.id]} onClick={() => setAsp(a.id, !s.aspects[a.id])}>
                    <span className="swatch" style={{ background: a.color }} />{ASPECT_INFO[a.id].name}
                  </button>
                ))}
              </div>
            </Sec>
          ))}
        <Sec title="Orbs" hint={{ tight: 'Tight', standard: 'Standard', wide: 'Wide' }[s.orbMode]}>
            <p className="note orb-lead">How far from exact an aspect can be and still count.</p>
            <Seg value={s.orbMode} onChange={(v) => set({ orbMode: v })} options={[['tight', 'Tight'], ['standard', 'Standard'], ['wide', 'Wide']]} />
            <OrbNote mode={s.orbMode} />
          </Sec>
        <Sec title="Nodes, angles and Lilith" hint={(() => { const on = COUNT_TO.filter((x) => s[x.key] && (x.ends as readonly BodyId[]).some((e) => s.planets[e])); return on.length === COUNT_TO.length ? 'All' : on.map((x) => x.short).join(', ') || 'None'; })()}>
          <div className="set-h sub-h"><h4 className="sub">Count aspects to</h4>
            <span className="togs">
              <Toggle label="All" on={COUNT_TO.every((x) => s[x.key])} onChange={() => set(Object.fromEntries(COUNT_TO.map((x) => [x.key, true])) as Partial<Settings>)} />
              <Toggle label="None" on={COUNT_TO.every((x) => !s[x.key])} onChange={() => set(Object.fromEntries(COUNT_TO.map((x) => [x.key, false])) as Partial<Settings>)} />
            </span>
          </div>
          <div className="togs">
            {COUNT_TO.map((x) => {
              const shown = (x.ends as readonly BodyId[]).some((e) => s.planets[e]);
              return <Toggle key={x.key} label={x.short} on={s[x.key] && shown} disabled={!shown}
                title={shown ? undefined : `${x.ends.map(shortName).join(' and ')} ${x.ends.length > 1 ? 'are' : 'is'} hidden in Basic`} onChange={(v) => set({ [x.key]: v } as Partial<Settings>)} />;
            })}
          </div>
          <p className="note">Each axis is two opposite points: it counts while either end is shown, and lines go to a shown end. Lilith switched off here stays on the wheel for its sign and house, without aspects.{COUNT_TO.some((x) => !(x.ends as readonly BodyId[]).some((e) => s.planets[e])) ? ' Greyed out: hidden in Basic.' : ''}</p>
          <div className="set-h sub-h"><h4 className="sub">Weight of the nodes and Lilith</h4></div>
          <p className="note">They weigh the same as:</p>
          <Stops value={s.pointWeight} onChange={(v) => set({ pointWeight: v })} options={[['personal', 'Personal'], ['social', 'Social'], ['outer', 'Outer'], ['weakest', 'Weakest']]} />
          <p className="note">{{ personal: 'Like Mercury, Venus and Mars.', social: 'Like Jupiter and Saturn.', outer: 'Like Uranus, Neptune and Pluto.', weakest: 'Below every planet.' }[s.pointWeight]} Used by the Weight sort, the Strength setting, the visualizer and chatbot readings. The angles aren't affected: AC–DC always weighs like the Sun and Moon, MC–IC like Venus and Mars.</p>
        </Sec>
        <Sec title="Which contacts" hint={{ all: 'All', touches: 'Personal+', personal: 'Personal' }[s.aspectPlanets]}>
          <Seg value={s.aspectPlanets} onChange={(v) => set({ aspectPlanets: v })} options={[['all', 'All'], ['touches', 'Personal+'], ['personal', 'Personal']]} />
          <p className="note">{{ all: 'Every contact counts.', touches: 'Personal+: contacts with at least one personal end: the Sun, Moon, Mercury, Venus, Mars or an angle. Drops contacts between slow planets alone (like Uranus–Neptune), which a whole generation shares.', personal: 'Personal: only contacts between personal points: the Sun, Moon, Mercury, Venus, Mars and the angles.' }[s.aspectPlanets]}</p>
          {(() => {
            // what's actually drawn: hidden points (Basic tab) have no aspects, and angles only with their switch on
            const live = (id: BodyId) => !!s.planets[id] && axisOn(id, s);
            // an axis end hidden in Basic only loses its glyph while the other end is shown, so it isn't left out
            const gone = (id: BodyId) => { const x = AXES.find((ax) => (ax.ends as readonly BodyId[]).includes(id)); return x ? !x.ends.some((e) => s.planets[e]) : !s.planets[id]; };
            const hidden = ASPECTING.filter((id) => gone(id) && id !== 'SouthNode' && axisOn(id, s));
            const personal = PERSONAL_PTS.filter(live);
            return <>
              {hidden.length > 0 && <p className="note warn-note">Hidden in Basic, so left out everywhere: {hidden.map(shortName).join(', ')}.</p>}
              {s.aspectPlanets !== 'all' && (personal.length === 0
                ? <p className="note warn-note">No personal points are shown, so this leaves nothing to count. Show some in Basic, or pick All.</p>
                : <p className="note">Personal points shown now: {personal.map(shortName).join(', ')}.</p>)}
            </>;
          })()}
        </Sec>
        <Sec title="Strength" hint={{ all: 'All', hideWeak: 'No weakest third', strongest: 'Strongest quarter' }[s.strengthCut]}>
          <Stops value={s.strengthCut} onChange={(v) => set({ strengthCut: v })} options={[['all', 'All'], ['hideWeak', 'Drop weakest third'], ['strongest', 'Strongest quarter']]} />
          <p className="note">{{ all: 'Every aspect that fits your orbs counts.', hideWeak: 'The weakest third is left out.', strongest: 'Only the strongest quarter counts (at least three).' }[s.strengthCut]} Ranked by weight: aspect type, orb, and how personal the points are.</p>
        </Sec>
          <Sec title="Synastry echoes" hint={`${{ show: 'Show', dim: 'Dim', hide: 'Hide' }[s.echoes]} · ${s.echoOrb}°`}>
            <Seg value={s.echoes} onChange={(v) => set({ echoes: v })} options={[['show', 'Show'], ['dim', 'Dim'], ['hide', 'Hide']]} />
            <div className="echo-gap"><span>Shared within</span><Seg value={String(s.echoOrb)} onChange={(v) => set({ echoOrb: Number(v) })} options={[['2', '2°'], ['3', '3°'], ['4', '4°'], ['5', '5°']]} /></div>
            <p className="note">In synastry, a contact is an echo when the other person's planet sits within this many degrees of your own copy of it, so it just repeats an aspect one of you was born with. People born close together share their slow planets and make lots of these. Hide leaves them out everywhere. Show and Dim keep them, listed apart from the pair's own contacts, and never in its patterns or repeated contacts.</p>
          </Sec>
        </Group>
        <Group id="patterns" title="Patterns" note="Groups the aspects that count into shapes. Never adds or leaves out an aspect.">
        <Sec title="Pattern detection" hint={[s.patternAngles && 'angles', s.patternPoints && 'nodes & Lilith', s.patternMinors && 'minor shapes'].filter(Boolean).join(', ') || 'planets only'}>
          <p className="note orb-lead">What can form shapes. Planets always count; some astrologers leave out the rest.</p>
          <div className="togs">
            <Toggle label="Angles" on={s.patternAngles} onChange={(v) => set({ patternAngles: v })} />
            <Toggle label="Nodes & Lilith" on={s.patternPoints} onChange={(v) => set({ patternPoints: v })} />
          </div>
          <div className="togs">
            <Toggle label="Minor-aspect shapes" on={s.patternMinors} onChange={(v) => set({ patternMinors: v })} />
          </div>
          {s.patternMinors && <p className="note">Thor's Hammer needs sesquiquadrates switched on, and the Boomerang semi-sextiles.</p>}
          <p className="note">Points within {{ tight: '3.6°', standard: '6°', wide: '7.8°' }[s.orbMode]} of each other share a corner, shown as "Sun + Mercury". Pattern orbs follow your Orbs setting.</p>
        </Sec>
        <Sec title="Repeated contacts" hint={`${s.stackOrb}° · ${s.stackMin}+${s.stackMinors ? ' · minors' : ''}`}>
          <p className="note orb-lead">Synastry: a point is "a main thread" when enough of the other person's points reach it closely.</p>
          <div className="echo-gap"><span>Within</span><Seg value={String(s.stackOrb)} onChange={(v) => set({ stackOrb: Number(v) })} options={[['3', '3°'], ['4', '4°'], ['5', '5°']]} /></div>
          <div className="echo-gap"><span>Needs</span><Seg value={String(s.stackMin)} onChange={(v) => set({ stackMin: Number(v) })} options={[['3', '3 contacts'], ['4', '4 contacts']]} /></div>
          <div className="togs"><Toggle label="Count minor aspects within 1°" on={s.stackMinors} onChange={(v) => set({ stackMinors: v })} /></div>
          <p className="note">{s.stackMinors ? 'Major aspects, plus minor ones within 1°.' : 'Major aspects only.'} Each axis counts once; echoes never count.</p>
        </Sec>
        </Group>
      </>}
      {tab === 'advanced' && <>
        <Sec title="Decans" hint={s.decanSystem === 'chaldean' ? 'Chaldean' : 'Triplicity'}>
          <Seg value={s.decanSystem} onChange={(v) => set({ decanSystem: v })} options={[['chaldean', 'Chaldean'], ['triplicity', 'Triplicity']]} />
        </Sec>
        <Sec title="House system" hint={{ placidus: 'Placidus', whole: 'Whole sign', equal: 'Equal', porphyry: 'Porphyry' }[s.houseSystem]}>
          <Seg value={s.houseSystem} onChange={(v) => set({ houseSystem: v })} options={[['placidus', 'Placidus'], ['whole', 'Whole sign'], ['equal', 'Equal'], ['porphyry', 'Porphyry']]} />
        </Sec>
      </>}
      <a className="privacy-drawer" href="/privacy.html" target="_blank" rel="noopener">Privacy</a>
    </>
  );
}

const INTENSITY_NOTE: Record<Settings['intensity'], string> = {
  none: 'Every planet and aspect is drawn at the same strength.',
  weights: 'Brightens what weighs most: the Sun, Moon and AC–DC axis, then Mercury, Venus, Mars and the MC–IC axis, and the tightest aspects. Slow outer planets and wide aspects fade back.',
  rarity: 'Brightens what is rare: tight and out-of-sign aspects, and unusual placements, measured against births 1925–2025. Generational placements count for half. Rarity covers birth charts and synastry; Sky now, transits and composites use Weights.',
  both: 'Blends the two evenly: half how much it weighs, half how rare it is. So a rare contact between personal planets shines brightest, and a common one between outer planets fades most. Sky now, transits and composites use Weights.',
};

/** Exactly what the orb setting does, with the real numbers for the chosen mode. */
function OrbNote({ mode }: { mode: OrbMode }) {
  const k = ORB_SCALE[mode];
  const deg = (id: AspectId) => `${+(aspectDef(id).orb * k).toFixed(1)}°`;
  const rows: [string, string][] = [['Conjunction, opposition', deg('conjunction')], ['Trine, square', deg('trine')], ['Sextile', deg('sextile')], ['Quincunx', deg('quincunx')], ['Other minor', `${deg('quintile')}–${deg('semisextile')}`]];
  return (
    <>
      <dl className="orb-grid">{rows.map(([n, d]) => <div key={n}><dt>{n}</dt><dd>{d}</dd></div>)}</dl>
      <p className="note">+{+(LUMINARY_BONUS * k).toFixed(1)}° for major aspects to the Sun or Moon. Transits use 40% of these; pattern orbs scale the same way.</p>
    </>
  );
}

/* ---------- User data drawer ---------- */

export function UserPanel({ onNew, onSynastry, onComposite, onSaved, onExport, onImport, count }: { onNew: () => void; onSynastry: () => void; onComposite: () => void; onSaved: () => void; onExport: () => void; onImport: () => void; count: number }) {
  return (
    <div className="actions">
      <button className="big-btn" onClick={onNew}><b>Natal chart</b><span>Enter a new birth chart</span></button>
      <button className="big-btn" onClick={onSaved}><b>Saved charts</b><span>{count} saved</span></button>
      <button className="big-btn" onClick={onSynastry} disabled={count < 2}><b>Synastry</b><span>{count < 2 ? 'Save two charts first' : 'Compare two saved charts'}</span></button>
      <button className="big-btn" onClick={onComposite} disabled={count < 2}><b>Composite</b><span>{count < 2 ? 'Save two charts first' : 'One chart for the relationship itself'}</span></button>
      <button className="big-btn" onClick={onExport} disabled={!count}><b>Export</b><span>{count ? 'Back up charts as a JSON file' : 'No saved charts yet'}</span></button>
      <button className="big-btn" onClick={onImport}><b>Import</b><span>Load charts from an export</span></button>
    </div>
  );
}

/* ---------- New chart form ---------- */

/** A new chart, or an existing one to edit (`initial`): editing keeps its id and creation date. */
export function ChartForm({ initial, onSave, onClose }: { initial?: SavedChart; onSave: (c: SavedChart) => void; onClose: () => void }) {
  const i = initial?.input;
  const [name, setName] = useState(initial?.name ?? '');
  const [date, setDate] = useState(i?.date ?? '');
  const [time, setTime] = useState(i?.time ?? '12:00');
  const [exact, setExact] = useState(!!initial?.exactTime);
  const [q, setQ] = useState(i?.place ?? '');
  const [results, setResults] = useState<Place[] | null>(null);
  const [place, setPlace] = useState<Place | null>(i ? { name: i.place, lat: i.lat, lon: i.lon, tz: i.tz } : null);
  const [manual, setManual] = useState(false);
  const [lat, setLat] = useState(i ? String(i.lat) : ''); const [lon, setLon] = useState(i ? String(i.lon) : '');
  const [tz, setTz] = useState(i?.tz ?? Intl.DateTimeFormat().resolvedOptions().timeZone);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const search = async () => {
    if (!q.trim()) return;
    setBusy(true); setErr('');
    try { const r = await searchPlaces(q); setResults(r); if (!r.length) setErr('No places found. Try a nearby city, or enter coordinates.'); }
    catch { setErr('Place search is unavailable here. Enter coordinates instead.'); setManual(true); }
    setBusy(false);
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const p: Place | null = manual ? { name: q || `${lat}, ${lon}`, lat: parseFloat(lat), lon: parseFloat(lon), tz } : place;
    if (!name.trim()) return setErr('Give the chart a name.');
    if (!date || !time) return setErr('Date and time are required.');
    if (!p || Number.isNaN(p.lat) || Number.isNaN(p.lon)) return setErr('Choose a birth place, or enter coordinates.');
    if (Math.abs(p.lat) > 90 || Math.abs(p.lon) > 180) return setErr('Coordinates are out of range.');
    const utc = toUtc(date, time, p.tz);
    if (!utc) return setErr('That time does not exist in that timezone (a DST gap?).');
    onSave({ id: initial?.id ?? newId(), name: name.trim(), createdAt: initial?.createdAt ?? new Date().toISOString(), input: { date, time, place: p.name, lat: p.lat, lon: p.lon, tz: p.tz, utc }, ...(exact ? { exactTime: true } : {}) });
  };

  return (
    <Modal title={initial ? `Edit ${initial.name}` : 'New natal chart'} onClose={onClose}>
      <form onSubmit={submit} className="form">
        <label>Name<input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Me" autoFocus={!initial} /></label>
        <div className="row2">
          <label>Birth date<input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></label>
          <label>Local time<input type="time" value={time} onChange={(e) => setTime(e.target.value)} /></label>
        </div>
        <label className="check"><input type="checkbox" checked={exact} onChange={(e) => setExact(e.target.checked)} /> The birth time is exact (from a birth record), so chatbot readings needn't allow for an uncertain time</label>
        {!manual ? (
          <>
            <label>Birth place
              <div className="row-btn">
                <input value={q} onChange={(e) => { setQ(e.target.value); setPlace(null); }} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); search(); } }} placeholder="City" />
                <button type="button" onClick={search} disabled={busy}>{busy ? '…' : 'Search'}</button>
              </div>
            </label>
            {place && <p className="picked">{place.name} · {place.lat.toFixed(2)}, {place.lon.toFixed(2)} · {place.tz}</p>}
            {results && !place && (
              <ul className="results">{results.map((r, i) => <li key={i}><button type="button" onClick={() => { setPlace(r); setResults(null); }}>{r.name}<small>{r.tz}</small></button></li>)}</ul>
            )}
            <button type="button" className="link" onClick={() => setManual(true)}>Enter coordinates manually</button>
          </>
        ) : (
          <>
            <label>Place label<input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Optional" /></label>
            <div className="row2">
              <label>Latitude (N +)<input inputMode="decimal" value={lat} onChange={(e) => setLat(e.target.value)} placeholder="-37.81" /></label>
              <label>Longitude (E +)<input inputMode="decimal" value={lon} onChange={(e) => setLon(e.target.value)} placeholder="144.96" /></label>
            </div>
            <label>Timezone<select value={tz} onChange={(e) => setTz(e.target.value)}>{allZones().map((z) => <option key={z}>{z}</option>)}</select></label>
            <button type="button" className="link" onClick={() => setManual(false)}>Search for a place instead</button>
          </>
        )}
        {err && <p className="err">{err}</p>}
        <button className="primary" type="submit">{initial ? 'Save changes' : 'Save chart'}</button>
      </form>
    </Modal>
  );
}

/* ---------- Saved charts ---------- */

export function SavedList({ charts, activeId, privacy, onOpen, onEdit, onDelete, onClose }: { charts: SavedChart[]; activeId?: string; privacy?: boolean; onOpen: (id: string) => void; onEdit: (id: string) => void; onDelete: (id: string) => void; onClose: () => void }) {
  const [confirm, setConfirm] = useState<string | null>(null);
  return (
    <Modal title="Saved charts" onClose={onClose}>
      {!charts.length && <p className="note">No charts yet.</p>}
      <ul className="saved">
        {charts.map((c) => (
          <li key={c.id} className={c.id === activeId ? 'active' : ''}>
            <button className="open" onClick={() => onOpen(c.id)}><b>{c.name}</b>{!privacy && <small>{c.input.date} {c.input.time}{c.exactTime ? ' (exact)' : ''} · {c.input.place}</small>}</button>
            {confirm !== c.id && <button className="edit" onClick={() => onEdit(c.id)} aria-label={`Edit ${c.name}`} title="Edit">Edit</button>}
            {confirm === c.id ? (
              <span className="confirm"><button onClick={() => { onDelete(c.id); setConfirm(null); }}>Delete</button><button onClick={() => setConfirm(null)}>Keep</button></span>
            ) : <button className="del" onClick={() => setConfirm(c.id)} aria-label={`Delete ${c.name}`}>×</button>}
          </li>
        ))}
      </ul>
    </Modal>
  );
}

/* ---------- Synastry picker ---------- */

export function SynastryPicker({ charts, onGo, onClose, title = 'Synastry', goLabel = 'Draw synastry', labelA = 'Inner wheel (houses)', labelB = 'Outer wheel' }: { charts: SavedChart[]; onGo: (a: string, b: string) => void; onClose: () => void; title?: string; goLabel?: string; labelA?: string; labelB?: string }) {
  const [a, setA] = useState(charts[0]?.id ?? '');
  const [b, setB] = useState(charts[1]?.id ?? '');
  return (
    <Modal title={title} onClose={onClose}>
      <div className="form">
        <label>{labelA}<select value={a} onChange={(e) => setA(e.target.value)}>{charts.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
        <label>{labelB}<select value={b} onChange={(e) => setB(e.target.value)}>{charts.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
        {a === b && <p className="err">Pick two different charts.</p>}
        <button className="primary" disabled={a === b} onClick={() => onGo(a, b)}>{goLabel}</button>
      </div>
    </Modal>
  );
}

/* ---------- Export ---------- */

export function ExportPanel({ charts, privacy, onClose }: { charts: SavedChart[]; privacy?: boolean; onClose: () => void }) {
  const [pick, setPick] = useState<string>('all');
  const [msg, setMsg] = useState('');
  const data = pick === 'all' ? charts : charts.filter((c) => c.id === pick);
  const json = JSON.stringify(data, null, 2);
  return (
    <Modal title="Export charts" onClose={onClose}>
      <div className="form">
        <label>Chart<select value={pick} onChange={(e) => setPick(e.target.value)}><option value="all">All charts ({charts.length})</option>{charts.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
        <div className="row-btn">
          <button type="button" className="primary" onClick={() => downloadJson(pick === 'all' ? 'charts.json' : `${data[0]?.name ?? 'chart'}.json`, data)}>Download JSON</button>
          <button type="button" onClick={async () => { try { await navigator.clipboard.writeText(json); setMsg('Copied.'); } catch { setMsg('Copy blocked: select the text below instead.'); } }}>Copy</button>
        </div>
        {privacy ? <p className="note">Preview hidden in privacy mode. Download and Copy still include full birth details.</p> : <textarea readOnly value={json} rows={6} />}
        {msg && <p className="note">{msg}</p>}
      </div>
    </Modal>
  );
}

/* ---------- Import ---------- */

/** Accepts one chart or an array of charts, as written by Export. Ignores anything malformed. */
function parseCharts(text: string): SavedChart[] {
  const parsed = JSON.parse(text);
  const ok = (c: any) => c && typeof c.name === 'string' && c.input && typeof c.input.utc === 'string' && !Number.isNaN(Date.parse(c.input.utc))
    && Number.isFinite(c.input.lat) && Number.isFinite(c.input.lon);
  return (Array.isArray(parsed) ? parsed : [parsed]).filter(ok).map((c: SavedChart) => ({ ...c, id: c.id || newId(), createdAt: c.createdAt || new Date().toISOString() }));
}

export function ImportPanel({ onImport, onClose }: { onImport: (c: SavedChart[]) => void; onClose: () => void }) {
  const [text, setText] = useState('');
  const [msg, setMsg] = useState('');
  const run = (t: string) => {
    try {
      const list = parseCharts(t);
      if (!list.length) return setMsg('No charts found in that. Use a file made with Export.');
      onImport(list);
      setMsg(`Imported ${list.length} chart${list.length === 1 ? '' : 's'}. Charts with the same ID were replaced.`);
      setText('');
    } catch { setMsg('That isn\'t a chart export (not valid JSON).'); }
  };
  return (
    <Modal title="Import charts" onClose={onClose}>
      <div className="form">
        <label>From a file<input type="file" accept="application/json,.json" onChange={async (e) => { const f = e.target.files?.[0]; if (f) run(await f.text()); e.target.value = ''; }} /></label>
        <label>Or paste exported JSON<textarea rows={5} value={text} onChange={(e) => setText(e.target.value)} placeholder='[{"name": "...", "input": {...}}]' /></label>
        <button type="button" className="primary" disabled={!text.trim()} onClick={() => run(text)}>Import pasted charts</button>
        {msg && <p className="note">{msg}</p>}
      </div>
    </Modal>
  );
}

/* ---------- Info card ---------- */

/** Render text containing ⟦kind:arg|label⟧ tokens as inline links. */
/** The symbol in front of every link in the info text: planet, sign, aspect or pattern glyph, or a small house icon. */
function LinkIcon({ kind, arg, extra, label }: { kind: string; arg: string; extra?: string; label: string }) {
  let g: string | undefined;
  if (kind === 'p') g = POINTS[arg.split(':')[0] as BodyId]?.glyph;
  else if (kind === 's') g = SIGNS[Number(arg)]?.glyph;
  else if (kind === 'a' && extra) g = ASPECT_INFO[extra as AspectId]?.glyph;
  else if (kind === 'x') g = PATTERN_INFO[arg.split(':')[0] as keyof typeof PATTERN_INFO]?.symbol;
  // a bare house number, as in "(5)", stays a bare number
  else if (kind === 'h') return /^\d+$/.test(label) ? null : (
    <svg className="li-house" viewBox="0 0 16 16" width="0.85em" height="0.85em" aria-hidden="true"><path d="M2.5 7.5 8 3l5.5 4.5V13a.5.5 0 0 1-.5.5H3a.5.5 0 0 1-.5-.5z" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" /></svg>
  );
  if (!g) return null;
  // the Ascendant and Midheaven have letters, not glyphs: a small badge, like on the wheel
  if (/^[A-Z]+$/.test(g)) return <span className="li-t" aria-hidden="true">{g}</span>;
  return <span className="li-g" aria-hidden="true">{g + '\uFE0E'}</span>;
}

function Rich({ text, onSelect }: { text: string; onSelect: (s: Selection) => void }) {
  const parts: React.ReactNode[] = [];
  const re = /⟦(\w):([^|⟧]+)\|([^⟧]+)⟧/g;
  let last = 0, m: RegExpExecArray | null, k = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) parts.push(text.slice(last, m.index));
    const [, kind, rawArg, label] = m;
    const [arg, extra] = rawArg.split('~'); // aspect links carry their type after ~
    let sel: Selection | null = null;
    if (kind === 'p') { const [id, who] = arg.split(':'); sel = { kind: 'point', id: id as BodyId, who: who === 'B' ? 'B' : 'A' }; }
    else if (kind === 's') sel = { kind: 'sign', index: Number(arg) };
    else if (kind === 'h') sel = { kind: 'house', n: Number(arg) };
    else if (kind === 'a') sel = { kind: 'aspect', id: arg };
    else if (kind === 'x') sel = { kind: 'pattern', key: arg };
    if (kind === 'g') { parts.push(<span key={k++} className={`gl gl-${arg}`} aria-hidden="true">{label + '\uFE0E'}</span>); last = re.lastIndex; continue; }
    parts.push(sel
      ? <span key={k++} role="button" tabIndex={0} className={`ilink k-${kind}`} onClick={() => onSelect(sel!)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelect(sel!); } }}><LinkIcon kind={kind} arg={arg} extra={extra} label={label} />{label}</span>
      : label);
    last = re.lastIndex;
  }
  if (last < text.length) parts.push(text.slice(last));
  return <>{parts}</>;
}

export interface InfoNav { onBack: () => void; onForward: () => void; canBack: boolean; canForward: boolean }

export function InfoCard({ ex, onClose, onSelect, nav }: { ex: Explanation; onClose: () => void; onSelect: (s: Selection) => void; nav?: InfoNav }) {
  return (
    <aside className="info" aria-live="polite">
      <div className="info-top">
        {nav && (
          <div className="info-nav">
            <button onClick={nav.onBack} disabled={!nav.canBack} aria-label="Back" title="Back (Alt+←)">
              <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M10 3 5 8l5 5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
            </button>
            <button onClick={nav.onForward} disabled={!nav.canForward} aria-label="Forward" title="Forward (Alt+→)">
              <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M6 3l5 5-5 5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
            </button>
          </div>
        )}
        <button className="x" onClick={onClose} aria-label="Close">×</button>
      </div>
      <header>
        <span className="g big-g">{/^\d+$/.test(ex.glyph) || /^[A-Z]+$/.test(ex.glyph) ? ex.glyph : ex.glyph + '\uFE0E'}</span>
        <div><h2>{ex.title}</h2><p className="sub"><Rich text={ex.subtitle} onSelect={onSelect} /></p></div>
      </header>
      <div className="info-body">
        {ex.sections.map((s, i) => (
          <section key={i} className={`sec ${s.tone ?? 'sum'}`}>
            <h3><Rich text={s.label} onSelect={onSelect} /></h3>
            {s.text && <p><Rich text={s.text} onSelect={onSelect} /></p>}
            {s.items && <ul className="items">{s.items.map((it, j) => <li key={j}><Rich text={it} onSelect={onSelect} /></li>)}</ul>}
            {s.chips && <div className="chips">{s.chips.map((c) => <span key={c} className="chip">{c}</span>)}</div>}
          </section>
        ))}
      </div>
    </aside>
  );
}

/* ---------- Chart summary / export ---------- */

import { aspectProfile, type Summary } from '../lib/summary';
import { cornersOfPattern, type Pattern, type Stack } from '../astro/patterns';
import type { Ctx } from '../astro/interpret';
import { PATTERN_INFO } from '../data/meanings';

const BALANCE_TIP = 'Weighted gives the Sun, Moon and Ascendant 3 points and Mercury, Venus and Mars 2, because they say the most about personal temperament. Jupiter to Pluto get 1 point: they move slowly, so whole generations share their signs. Basic counts every placement as 1.';

/** Patterns and (synastry) repeated contacts, as a clickable list */
function PatternList({ patterns, stacks, names, onSelect }: { patterns: Pattern[]; stacks: Stack[]; names: Ctx | null; onSelect: (s: Selection) => void }) {
  if (!patterns.length && !stacks.length) return null;
  const who = (m: { id: BodyId; who: 'A' | 'B' }) =>
    names?.transit ? (m.who === 'B' ? `transiting ${POINTS[m.id].name}` : POINTS[m.id].name)
    : names?.B ? `${m.who === 'A' ? names.nameA : names.nameB}'s ${POINTS[m.id].name}` : POINTS[m.id].name;
  return (
    <>
      {patterns.length > 0 && <h3>Patterns</h3>}
      <ul className="pat-list">
        {patterns.map((p) => (
          <li key={p.key}><button onClick={() => onSelect({ kind: 'pattern', key: p.key })}>
            <b>{PATTERN_INFO[p.type].name}</b> {(p.type === 'stellium' ? p.members.map((m) => [m]) : cornersOfPattern(p)).map((c) => c.map(who).join(' + ')).join(', ')}{p.apex ? ` · ${p.type === 'kite' ? 'tail' : 'apex'} ${who(p.apex)}` : ''}
          </button></li>
        ))}
      </ul>
      {stacks.length > 0 && <><h3>Repeated contacts</h3>
        <ul className="pat-list">{stacks.map((s) => (
          <li key={s.target.who + s.target.id}><button onClick={() => onSelect({ kind: 'point', id: s.target.id, who: s.target.who })}>
            <b>{who(s.target)}</b> is aspected {s.from.length} times: {s.from.map(who).join(', ')}
          </button></li>
        ))}</ul></>}
    </>
  );
}
import { SIGNS } from '../data/meanings';
const EL_COL: Record<string, string> = { Fire: '#ff9e7a', Earth: '#c9d68f', Air: '#9fd3f0', Water: '#a7a8f5', Cardinal: '#ecebe4', Fixed: '#ecebe4', Mutable: '#ecebe4' };

/** Element × modality matrix: each cell is exactly one sign, holding the planets in it. Totals on the edges. */
function Balance({ s }: { s: Summary }) {
  const els = ['Fire', 'Earth', 'Air', 'Water'] as const, mods = ['Cardinal', 'Fixed', 'Mutable'] as const;
  const maxE = Math.max(1, ...els.map((e) => s.elementScore[e])), maxM = Math.max(1, ...mods.map((m) => s.modalityScore[m]));
  const signFor = (e: string, m: string) => SIGNS.find((x) => x.element === e && x.modality === m)!;
  return (
    <table className="bal"><thead><tr><th />{mods.map((m) => <th key={m}>{m}<span className="bal-c"><b>{s.modalityScore[m]}</b><span className="bal-bar"><span style={{ width: `${(s.modalityScore[m] / maxM) * 100}%` }} /></span></span></th>)}</tr></thead>
      <tbody>{els.map((e) => (
        <tr key={e}>
          <th style={{ color: EL_COL[e] }}>{e}<span className="bal-c"><b>{s.elementScore[e]}</b><span className="bal-bar"><span style={{ width: `${(s.elementScore[e] / maxE) * 100}%`, background: EL_COL[e] }} /></span></span></th>
          {mods.map((m) => {
            const ids = s.elements[e].filter((id) => s.modalities[m].includes(id)), sg = signFor(e, m);
            return <td key={m} className={ids.length ? 'full' : ''} title={sg.name}><span className="bal-sign g" style={{ color: EL_COL[e] }}>{sg.glyph + '\uFE0E'}</span><span className="bal-pts">{ids.map((id) => <span key={id} className={id === 'ASC' || id === 'MC' ? 'txt' : 'g'} title={POINTS[id].name}>{id === 'ASC' || id === 'MC' ? POINTS[id].glyph : POINTS[id].glyph + '\uFE0E'}</span>)}</span></td>;
          })}
        </tr>
      ))}</tbody>
    </table>
  );
}

export function Bars({ data }: { data: Record<string, BodyId[]> }) {
  const max = Math.max(1, ...Object.values(data).map((v) => v.length));
  return (
    <div className="bars">
      {Object.entries(data).map(([k, v]) => (
        <div key={k} className="bar-row">
          <span className="bar-l">{k}</span>
          <span className="bar-t"><span style={{ width: `${(v.length / max) * 100}%`, background: EL_COL[k] }} /></span>
          <span className="bar-n">{v.length}</span>
          <span className="bar-g g">{v.map((id) => POINTS[id].glyph).join(' ')}</span>
        </div>
      ))}
    </div>
  );
}

/** the Export section is folded away by default; it stays as you left it while the app is open */
let showExport = false;

export function SummaryModal({ title, summary, markdown, prompt, grid, privacy, birth, noHouses, patterns, stacks, names, balance, onBalance, leftOut, times, onExact, onSelect, onClose }: {
  title: string; summary?: Summary; markdown: string; prompt: string;
  grid: GridProps; privacy?: boolean; birth?: ChartInput; noHouses?: boolean; onSelect: (s: Selection) => void; onClose: () => void;
  patterns: Pattern[]; stacks: Stack[]; names: Ctx | null; balance: 'weighted' | 'basic'; onBalance: (b: 'weighted' | 'basic') => void;
  /** what the settings leave out, in words */
  leftOut: string[];
  /** the charts behind this reading, and whether each birth time is exact */
  times: { id: string; name: string; exact: boolean }[]; onExact: (id: string, v: boolean) => void;
}) {
  const [open, setOpen] = useState(showExport);
  const [msg, setMsg] = useState('');
  const [revealed, setRevealed] = useState(false);
  const pos = (p: string) => (privacy ? p.replace(/^.*′ /, '') : p);
  const copy = async (t: string, what: string) => { try { await navigator.clipboard.writeText(t); setMsg(`${what} copied. Paste it into any chatbot.`); } catch { setMsg('Copy blocked here. Use Download instead.'); } };
  const fileName = title.replace(/[^\w\- ]+/g, '').trim() || 'chart';
  return (
    <Modal title={title} onClose={onClose} wide>
      <div className="summary">
        <details className="sum-export" open={open} onToggle={(e) => { const v = (e.currentTarget as HTMLDetailsElement).open; showExport = v; if (v !== open) setOpen(v); }}>
          <summary><span className="chev" aria-hidden /><h3 className="sum-sec">Export</h3></summary>
          <h4 className="sum-sub">Summary</h4>
          <div className="row-btn left small-btns">
            <button onClick={() => copy(markdown, 'Summary')}>Copy summary</button>
            <button onClick={() => { downloadJsonText(`${fileName}.md`, markdown); }}>Download .md</button>
          </div>
          <h4 className="sum-sub">Chatbot export</h4>
          <p className="note">The summary with a reading prompt on top, ready to paste into any chatbot.</p>
          <div className="row-btn left small-btns">
            <button onClick={() => copy(prompt + markdown, 'Prompt and summary')}>Copy prompt for chatbot</button>
            <button onClick={() => { downloadJsonText(`${fileName} chatbot.md`, prompt + markdown); }}>Download .md</button>
          </div>
          <div className="togs sum-read">
            {times.map((t) => <Toggle key={t.id} label={times.length > 1 ? `${t.name}: birth time is exact` : 'Birth time is exact'} on={t.exact} onChange={(v) => onExact(t.id, v)} />)}
          </div>
          {times.length > 0 && <p className="note">An exact birth time (from a birth record) stops the reading hedging about the angles and houses. It is saved with the chart.</p>}
          <p className="note sum-filter-note">Both exports follow your settings{leftOut.length ? ', and tell the chatbot what they leave out:' : ': nothing is left out beyond your orbs and aspect types.'}</p>
          {leftOut.length > 0 && <ul className="notes sum-left-out">{leftOut.map((l) => <li key={l}>{l}</li>)}</ul>}
        </details>
        <hr className="sum-rule" />
        {msg && <p className="note">{msg}</p>}
        {birth && (
          <div className="birth">
            <h3>Birth details</h3>
            {revealed ? (
              <dl className="birth-dl">
                <dt>Date</dt><dd>{birth.date}</dd>
                <dt>Time</dt><dd>{birth.time} ({birth.tz})</dd>
                <dt>Place</dt><dd>{birth.place}</dd>
                <dt>Coordinates</dt><dd>{birth.lat.toFixed(3)}, {birth.lon.toFixed(3)}</dd>
              </dl>
            ) : null}
            <button type="button" className="reveal" onClick={() => setRevealed((v) => !v)}>{revealed ? 'Hide' : 'Click to reveal'}</button>
          </div>
        )}
        {summary && (
          <>
            <div className="h3-row"><h3>Balance</h3>
              <div title={BALANCE_TIP}><Seg value={balance} onChange={onBalance} options={[['weighted', 'Weighted'], ['basic', 'Basic']]} /></div>
            </div>
            <Balance s={summary} />
            <p className="note" title={BALANCE_TIP}>{balance === 'weighted' ? 'Weighted: Sun, Moon and Ascendant count 3; Mercury, Venus and Mars 2; Jupiter to Pluto 1.' : 'Basic: every placement counts 1.'}</p>
            {summary.balanceNotes.length > 0 && <ul className="notes">{summary.balanceNotes.map((n) => <li key={n}>{n}</li>)}</ul>}
            <h3>Placements</h3>
            <table className="tbl"><tbody>
              {summary.placements.map((p) => (
                <tr key={p.id} onClick={() => onSelect({ kind: 'point', id: p.id, who: 'A' })}>
                  <td className="g">{POINTS[p.id].glyph}</td><td>{p.name}</td><td>{pos(p.pos)}{p.retro ? ' ℞' : ''}</td>{!noHouses && <td>{p.id === 'ASC' ? '' : `H${p.house}`}</td>}
                </tr>
              ))}
            </tbody></table>
            <h3>Aspects</h3>
            {grid.profile === null
              ? <p className="note">No "Many / No …" notes while the Which contacts or Strength setting is on: they would describe the setting, not the chart.</p>
              : (() => { const prof = aspectProfile(grid.profile ?? grid.aspects); return prof.notes.length > 0 && <ul className="notes">{prof.notes.map((n) => <li key={n}>{n}</li>)}</ul>; })()}
            <AspectGrid {...grid} hideOrbs={privacy} onSelect={onSelect} />
            {!noHouses && <>
            <PatternList patterns={patterns} stacks={stacks} names={names} onSelect={onSelect} />
            <h3>Rulership</h3>
            <p className="note">Chart ruler: <b>{summary.chartRuler}</b></p>
            <ul className="rul">{summary.rulers.map((r) => <li key={r.house} onClick={() => onSelect({ kind: 'house', n: r.house })}><b>{r.house}</b> {r.cuspSign} → {r.ruler} in {r.rulerSign}, H{r.rulerHouse}</li>)}</ul>
            </>}
          </>
        )}
        {!summary && <><h3>Cross-aspects</h3><AspectGrid {...grid} onSelect={onSelect} /><PatternList patterns={patterns} stacks={stacks} names={names} onSelect={onSelect} /></>}
      </div>
    </Modal>
  );
}

function downloadJsonText(name: string, text: string) {
  try {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: 'text/markdown' })); a.download = name; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  } catch { /* sandboxed */ }
}

/* ---------- Aspect grid (aspectarian) ---------- */

import type { Aspect } from '../astro/types';
import { aspectDef as aDef, ASPECTS as ASP_LIST } from '../astro/aspects';
import { oneIn, rarityLevel, type Odds } from '../lib/rarity';

export interface GridProps {
  rows: BodyId[];
  cols: BodyId[];
  /** natal: one list on the diagonal, upper triangle. comparison: rows = inner chart, cols = outer chart */
  triangular: boolean;
  aspects: Aspect[];
  /** the list behind the "Many / No …" notes; null leaves the notes out (a contacts or strength setting is shaping the list) */
  profile?: Aspect[] | null;
  rowLabel?: string; colLabel?: string;
  /** axes drawn as one row and column (mirrored aspects as one line): their primary ends, the AC, MC or North Node */
  axes?: BodyId[];
}

const PT_COL: Partial<Record<BodyId, string>> = { ASC: '#f2a7bd', MC: '#f2a7bd', DC: '#f2a7bd', IC: '#f2a7bd' };
/** the other end of each axis, for the merged headers */
const MIRROR_OF: Partial<Record<BodyId, BodyId>> = { ASC: 'DC', MC: 'IC', NorthNode: 'SouthNode' };
const ptGlyph = (id: BodyId) => (isAngle(id) ? POINTS[id].glyph : POINTS[id].glyph + '\uFE0E');

export function AspectGrid({ rows, cols, triangular, aspects, rowLabel, colLabel, axes = [], hideOrbs, onSelect }: GridProps & { hideOrbs?: boolean; onSelect: (s: Selection) => void }) {
  // a merged axis row holds aspects to either of its ends
  const at = (id: BodyId) => (axes.includes(axisKey(id)) ? axisKey(id) : id);
  const find = (r: BodyId, c: BodyId) =>
    aspects.find((a) => (triangular ? (at(a.a) === r && at(a.b) === c) || (at(a.a) === c && at(a.b) === r) : at(a.a) === r && at(a.b) === c));
  /** the end an aspect reaches in this row or column, when it's the other end of a merged axis ("IC" in the MC/IC column) */
  const endIn = (a: Aspect, id: BodyId) => [a.a, a.b].find((e) => at(e) === id && e !== id);
  const used = new Set<AspectId>(aspects.map((a) => a.type));
  const cell = (r: BodyId, c: BodyId) => {
    const a = find(r, c);
    if (!a) return <span className="ag-dot">·</span>;
    const d = aDef(a.type), info = ASPECT_INFO[a.type];
    return (
      <button className={`ag-asp g ${a.echo ? 'echo' : ''}`} style={{ color: d.color }} title={`${POINTS[a.a].name} ${info.name.toLowerCase()} ${POINTS[a.b].name}${hideOrbs ? '' : ` · ${a.orb.toFixed(1)}°`}${a.echo ? ' · echo' : ''}`}
        aria-label={`${POINTS[a.a].name} ${info.name} ${POINTS[a.b].name}`} onClick={() => onSelect({ kind: 'aspect', id: a.id })}>
        {info.glyph + '\uFE0E'}{(() => { const e = endIn(a, r) ?? endIn(a, c); return e ? <sub className="ag-end">{POINTS[e].glyph.replace('\uFE0E', '')}</sub> : null; })()}
      </button>
    );
  };
  const head = (id: BodyId, who: 'A' | 'B') => (
    <button className={`ag-pt ${isAngle(id) ? 'txt' : 'g'}`} style={{ color: PT_COL[id] ?? 'var(--ink)' }} title={axes.includes(id) ? AXIS_NAME[id] ?? POINTS[id].name : POINTS[id].name} onClick={() => onSelect({ kind: 'point', id, who })}>
      {ptGlyph(id)}{axes.includes(id) && MIRROR_OF[id] ? <span className="ag-axis">/{ptGlyph(MIRROR_OF[id]!)}</span> : null}
    </button>
  );
  return (
    <div className="ag">
      <div className="ag-scroll">
        {triangular ? (
          <table className="ag-t"><tbody>
            {rows.map((r, i) => (
              <tr key={r}>
                {rows.map((c, j) => <td key={c}>{j < i ? null : j === i ? head(r, 'A') : cell(r, c)}</td>)}
              </tr>
            ))}
          </tbody></table>
        ) : (
          <table className="ag-t"><tbody>
            <tr><td className="ag-corner">{rowLabel && colLabel ? <small>{rowLabel} ↓ · {colLabel} →</small> : null}</td>{cols.map((c) => <td key={c}>{head(c, 'B')}</td>)}</tr>
            {rows.map((r) => <tr key={r}><td>{head(r, 'A')}</td>{cols.map((c) => <td key={c}>{cell(r, c)}</td>)}</tr>)}
          </tbody></table>
        )}
      </div>
      <div className="ag-legend">
        {ASP_LIST.filter((d) => used.has(d.id)).map((d) => (
          <span key={d.id}><span className="g" style={{ color: d.color }}>{ASPECT_INFO[d.id].glyph + '\uFE0E'}</span> {ASPECT_INFO[d.id].name}</span>
        ))}
      </div>
    </div>
  );
}

/* ---------- Aspect patterns popup ---------- */

const firstSentence = (t: string) => t.split(/(?<=\.)\s/)[0];

/** Every multi-planet pattern in the chart, each with its members and a one-line summary. Click one to see it on the wheel. */
export function PatternsModal({ patterns, stacks, names, selected, onSelect, onClose }: { patterns: Pattern[]; stacks: Stack[]; names: Ctx | null; selected?: string; onSelect: (s: Selection) => void; onClose: () => void }) {
  const owner = (m: { who: 'A' | 'B' }) => (names?.transit ? (m.who === 'B' ? 'transiting ' : '') : names?.B ? `${m.who === 'A' ? names.nameA : names.nameB}'s ` : '');
  const chip = (m: { id: BodyId; who: 'A' | 'B'; lon: number }) => (
    <span key={m.who + m.id} className="pm">
      {!/^[A-Z]+$/.test(POINTS[m.id].glyph) && <span className="gl gl-p">{POINTS[m.id].glyph + '\uFE0E'}</span>}{owner(m)}{POINTS[m.id].name}
      <span className="gl gl-s">{SIGNS[Math.floor((((m.lon % 360) + 360) % 360) / 30)].glyph + '\uFE0E'}</span>
    </span>
  );
  const extra = (p: Pattern) => {
    const bits: string[] = [];
    if (p.modality && p.type !== 'stellium') bits.push(p.modality.toLowerCase());
    if (p.element && p.type !== 'stellium') bits.push(p.element.toLowerCase());
    if (p.type === 'stellium' && p.sign != null) bits.push(`in ${SIGNS[p.sign].name}`);
    else if (p.type === 'stellium' && p.house) bits.push(`in the ${p.house}${['th', 'st', 'nd', 'rd'][p.house % 10 > 3 || (p.house > 10 && p.house < 14) ? 0 : p.house % 10]} house`);
    if (p.cross) bits.push('between the charts');
    return bits.join(' · ');
  };
  return (
    <Modal title="Aspect patterns" onClose={onClose}>
      <p className="note pm-intro">Shapes made by three or more planets aspecting each other. They act as one unit, so they outweigh any single aspect inside them. Pick one to see it on the wheel.</p>
      <ul className="pm-list">
        {patterns.map((p) => {
          const info = PATTERN_INFO[p.type];
          return (
            <li key={p.key}>
              <button className={selected === p.key ? 'on' : ''} onClick={() => onSelect({ kind: 'pattern', key: p.key })}>
                <span className="pm-sym g">{info.symbol + '\uFE0E'}</span>
                <span className="pm-body">
                  <span className="pm-head"><b>{info.name}</b>{extra(p) && <span className="pm-tag">{extra(p)}</span>}</span>
                  <span className="pm-sum">{firstSentence(info.description)}{p.apex && info.focal ? ` Focus: ${owner(p.apex)}${POINTS[p.apex.id].name}, ${info.focal}.` : ''}</span>
                  <span className="pm-members">{(p.type === 'stellium' ? p.members.map((m) => [m]) : cornersOfPattern(p)).map((c) => c.length === 1 ? chip(c[0]) : <span key={c.map((m) => m.who + m.id).join()} className="pm-pair">{c.map((m, i) => <Fragment key={m.who + m.id}>{i > 0 && <span className="pm-plus">+</span>}{chip(m)}</Fragment>)}</span>)}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {stacks.length > 0 && <>
        <h3 className="pm-h">Repeated contacts</h3>
        <ul className="pm-list">{stacks.map((s) => (
          <li key={s.target.who + s.target.id}>
            <button onClick={() => onSelect({ kind: 'point', id: s.target.id, who: s.target.who })}>
              <span className="pm-sym g">{POINTS[s.target.id].glyph + '\uFE0E'}</span>
              <span className="pm-body">
                <span className="pm-head"><b>{owner(s.target)}{POINTS[s.target.id].name}</b><span className="pm-tag">{s.from.length} contacts</span></span>
                <span className="pm-sum">The other chart keeps touching this point, so it becomes a main thread of the relationship.</span>
                <span className="pm-members">{s.from.map(chip)}</span>
              </span>
            </button>
          </li>
        ))}</ul>
      </>}
    </Modal>
  );
}

/* ---------- The aspects that count ---------- */


// remembered while the app is open
let aspView: { group: 'type' | 'none'; sort: 'orb' | 'rarity' | 'weight' } = { group: 'type', sort: 'orb' };

/** Every aspect that counts, as the wheel draws them, grouped by type or not, tightest or rarest first; click one to open it. */
export function AspectsModal({ aspects, contacts, total, hiddenBy, nameA, nameB, whoA, whoB, hideOrbs, odds, weight, onSelect, onClose }: {
  aspects: Aspect[];
  /** the same contacts, one per axis contact: what's counted (with mirrored aspects on, aspects lists both ends) */
  contacts: Aspect[];
  /** every contact found with the current orbs and aspect types, and how many each filter hides */
  total: number; hiddenBy: [string, number][]; nameA?: string; nameB?: string; hideOrbs?: boolean;
  /** whose end each side is, e.g. "Alex's" and "Sam's" (or "transiting"); two-chart views only */
  whoA?: string; whoB?: string;
  /** rarity of each aspect; missing where rarity doesn't apply (transits, composites, the sky) */
  odds?: (a: Aspect) => Odds | null;
  /** how much each aspect weighs (0..1): personal points and tight orbs most */
  weight?: (a: Aspect) => number;
  onSelect: (s: Selection) => void; onClose: () => void;
}) {
  const [view, setView] = useState(aspView);
  const change = (v: Partial<typeof view>) => { aspView = { ...view, ...v }; setView(aspView); };
  const sort = view.sort === 'rarity' && !odds ? 'orb' : view.sort === 'weight' && !weight ? 'orb' : view.sort;
  const oddsOf = new Map(aspects.map((a) => [a.id, odds?.(a) ?? null]));
  const pOf = (a: Aspect) => oddsOf.get(a.id)?.p ?? 2; // no figure: last
  const wOf = new Map(aspects.map((a) => [a.id, weight?.(a) ?? 0]));
  const order = (list: Aspect[]) => [...list].sort((x, y) => (sort === 'rarity' ? pOf(x) - pOf(y) : sort === 'weight' ? wOf.get(y.id)! - wOf.get(x.id)! : 0) || x.orb - y.orb);
  const groups = view.group === 'type'
    ? ASP_LIST.map((d) => ({ d, list: order(aspects.filter((a) => a.type === d.id)) })).filter((g) => g.list.length)
    : [{ d: null, list: order(aspects) }];
  const counts = ASP_LIST.map((d) => ({ d, n: contacts.filter((a) => a.type === d.id).length })).filter((c) => c.n);
  const tight = contacts.filter((a) => a.orb < 1).length, echoes = contacts.filter((a) => a.echo).length;
  const both = aspects.length - contacts.length;
  const glyph = (id: AspectId) => <span className="g" style={{ color: aDef(id).color }}>{ASPECT_INFO[id].glyph + '\uFE0E'}</span>;
  return (
    <Modal title={`${contacts.length} aspect${contacts.length === 1 ? '' : 's'} on the wheel`} onClose={onClose}>
      <div className="asp-sum">
        <div className="as-ctl">
          <div className="sum-filter"><span>Group by:</span><Seg value={view.group} onChange={(v) => change({ group: v })} options={[['type', 'Aspect type'], ['none', 'None']]} /></div>
          <div className="sum-filter"><span>Sort by:</span><Seg value={sort} onChange={(v) => change({ sort: v })} options={[['orb', 'Orb tightness'] as ['orb', string], ...(weight ? [['weight', 'Weight'] as ['weight', string]] : []), ...(odds ? [['rarity', 'Rarity'] as ['rarity', string]] : [])]} /></div>
        </div>
        {!odds && <p className="note">Rarity covers birth charts and synastry only.</p>}
        <p className="note">
          {nameB ? <><span className="as-a">{nameA}</span> × <span className="as-b">{nameB}</span>. </> : null}
          {`Counting ${hiddenBy.length ? `${contacts.length} of ${total}` : `all ${total}`} aspects found with your orbs and aspect types. `}{hiddenBy.length ? `Left out by your settings: ${hiddenBy.map(([why, n]) => `${n} ${why}`).join(' · ')}.` : 'No other setting leaves any out.'}
        </p>
        {both > 0 && <p className="note">{`Mirrored aspects is on, so ${both === 1 ? '1 contact to an axis is' : `${both} contacts to an axis are`} listed at both ends. Each counts once.`}</p>}
        <div className="as-counts">
          {counts.map(({ d, n }) => <span key={d.id}>{glyph(d.id)}{n} {ASPECT_INFO[d.id].name.toLowerCase()}{n === 1 ? '' : ASPECT_INFO[d.id].name.endsWith('x') ? 'es' : 's'}</span>)}
        </div>
        {(tight > 0 || echoes > 0) && (
          <p className="note as-extra">
            {tight ? `${tight === 1 ? '1 is' : `${tight} are`} near-exact: orb under 1°.` : ''}
            {tight && echoes ? ' ' : ''}
            {echoes ? `${echoes === 1 ? '1 is an echo' : `${echoes} are echoes`}: they repeat an aspect already in one person's own chart.` : ''}
          </p>
        )}
        {groups.map(({ d, list }) => (
          <section key={d?.id ?? 'all'}>
            {d && <h4 className="as-h">{glyph(d.id)}{ASPECT_INFO[d.id].name}<span className="n">{list.length}</span></h4>}
            {!d && <div className="as-gap" />}
            {list.map((a) => {
              const o = oddsOf.get(a.id);
              return (
                <button key={a.id} className={`as-row ${a.echo ? 'echo' : ''}`} onClick={() => onSelect({ kind: 'aspect', id: a.id })}>
                  {!d && glyph(a.type)}
                  <span className="as-t"><span className="as-a">{whoA && <span className="as-who">{whoA} </span>}{shortName(a.a)}</span> {ASPECT_INFO[a.type].name.toLowerCase()} <span className={nameB ? 'as-b' : 'as-a'}>{whoB && <span className="as-who">{whoB} </span>}{shortName(a.b)}</span>{a.echo ? <span className="as-e"> · echo</span> : null}</span>
                  {sort === 'weight' && <span className="as-w" title={`Weight ${Math.round(wOf.get(a.id)! * 100)} of 100: personal points, tight orbs and major aspects weigh most`}><span style={{ width: `${Math.round(wOf.get(a.id)! * 100)}%` }} /></span>}
                  {odds && <span className={`as-r ${o && rarityLevel(o, 'aspect') > 0.5 ? 'rare' : ''}`} title={o ? `${o.what}${o.generational ? '. Shared by everyone born around then.' : ''}` : undefined}>{o ? oneIn(o.p).replace(/^about /, '') + (o.generational ? ' · gen.' : '') : '–'}</span>}
                  {!hideOrbs && <span className="as-o">{a.orb.toFixed(1)}°</span>}
                </button>
              );
            })}
          </section>
        ))}
        {!aspects.length && <p className="note">No aspects are drawn. Check the Aspects settings.</p>}
      </div>
    </Modal>
  );
}

/* ---------- Settings presets ---------- */

/** the Built-in group is folded away by default; it stays as you left it while the app is open */
let showBuiltIn = false;

/**
 * The dock at the foot of the Settings drawer: a bar that opens upwards into a list of named presets.
 * Save the current settings under a name, load, export or delete one, or import presets from a file.
 */
export function PresetsDock({ presets, current, resolve, onSave, onLoad, onDelete, onImport }: {
  presets: SettingsPreset[]; current: Settings;
  /** a preset's saved settings, upgraded and filled in, as loading it would set them */
  resolve: (p: Partial<Settings>) => Settings;
  onSave: (name: string, replace?: SettingsPreset) => void; onLoad: (s: Settings, id: string) => void; onDelete: (p: SettingsPreset) => void;
  onImport: (list: { name: string; settings: Partial<Settings> }[]) => number;
}) {
  const [fold, setFold] = useState(showBuiltIn);
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [msg, setMsg] = useState('');
  const [confirmDel, setConfirmDel] = useState<string | null>(null);
  /** the preset whose summary is open */
  const [peek, setPeek] = useState<{ id: string; name: string; description?: string; settings: Settings } | null>(null);
  // the summary takes the list's place at the list's height, so the drawer doesn't jump
  const bodyRef = useRef<HTMLDivElement>(null);
  const [listH, setListH] = useState<number | undefined>();
  useLayoutEffect(() => { if (open && !peek && bodyRef.current) setListH(bodyRef.current.offsetHeight); });
  // while open, a press anywhere else only closes it: the press (and the click after it) goes no further
  const rootRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const inside = (e: Event) => !!rootRef.current && rootRef.current.contains(e.target as Node);
    const down = (e: Event) => {
      if (inside(e)) return;
      e.preventDefault(); e.stopPropagation();
      // the click that follows this press is swallowed too; this outlives the closing, so it's added separately
      const eat = (c: Event) => { c.preventDefault(); c.stopPropagation(); };
      document.addEventListener('click', eat, { capture: true, once: true });
      setTimeout(() => document.removeEventListener('click', eat, true), 600);
      setOpen(false); setPeek(null); setConfirmDel(null);
    };
    document.addEventListener('pointerdown', down, true);
    return () => document.removeEventListener('pointerdown', down, true);
  }, [open]);
  const bare = (s: Settings) => JSON.stringify(sorted({ ...s, privacy: false, lastPreset: null }));
  const now = bare(current);
  // built-ins are about what's drawn, not which view you're in: they leave Simple / Aspects alone
  const builtIns = BUILT_IN.map((b) => ({ ...b, settings: { ...resolve(b.settings), detail: current.detail } }));
  const mine = presets.map((p) => ({ ...p, full: resolve(p.settings) }));
  const all = [...builtIns.map((b) => ({ id: b.id, name: b.name, full: b.settings })), ...mine];
  // the preset you're on: the one last loaded or saved, marked * once settings drift from it
  const last = all.find((p) => p.id === current.lastPreset);
  const lastMatches = !!last && bare(last.full) === now;
  const active = lastMatches ? last : all.find((p) => bare(p.full) === now);
  const modified = last && !lastMatches && !active ? last : undefined;
  const clash = presets.find((p) => p.name.trim().toLowerCase() === name.trim().toLowerCase());
  const reserved = isBuiltInName(name);
  const save = () => {
    const n = name.trim(); if (!n) return;
    if (reserved) { setMsg(`"${n}" is a built-in preset. Choose another name.`); return; }
    onSave(n, clash); setMsg(clash ? `Updated "${clash.name}".` : `Saved "${n}".`); setName('');
  };
  const load = (id: string, n: string, s: Settings) => { onLoad(s, id); setPeek(null); setMsg(`Loaded "${n}".`); };
  const file = (list: { name: string; settings: Partial<Settings> }[]) => ({ amphora: 'presets', version: 1, presets: list.map(({ name, settings }) => ({ name, settings })) });
  const slug = (n: string) => n.replace(/[^\w\- ]+/g, '').trim() || 'preset';
  const importText = (t: string) => {
    try {
      const got = parsePresets(t), skipped = got.filter((p) => isBuiltInName(p.name)).length;
      const n = onImport(got.filter((p) => !isBuiltInName(p.name)));
      setMsg((n ? `Imported ${n} preset${n === 1 ? '' : 's'}. Presets with the same name were replaced.` : 'No presets found in that file.') + (skipped ? ` Skipped ${skipped} with a built-in preset's name.` : ''));
    } catch { setMsg('That file isn\u2019t a preset export.'); }
  };
  const exportBtn = (n: string, s: Partial<Settings>) => <button className="pl-act" aria-label={`Download ${n}`} title="Download as a file" onClick={() => downloadJson(`${slug(n)}.amphora-preset.json`, file([{ name: n, settings: s }]))}>↓</button>;
  const loadBtn = (id: string, n: string, s: Settings, revert = false) => <button className="pl-load" aria-label={`${revert ? 'Revert to' : 'Load'} ${n}`} title={revert ? 'Undo your changes: load it as saved' : 'Load now, without the summary'} onClick={() => load(id, n, s)}>{revert ? 'Revert' : 'Load'}</button>;
  const tag = (id: string) => (active?.id === id ? <span className="pl-cur">in use</span> : modified?.id === id ? <span className="pl-mod" title="Changed since you loaded it, not saved">*</span> : null);
  const changes = peek ? presetChanges(current, peek.settings) : [];
  return (
    <div ref={rootRef} className={`presets ${open ? 'open' : ''}`}>
      {open && (
        <div className="presets-body" ref={bodyRef} style={peek && listH ? { height: listH } : undefined}>
          {peek ? (
            <div className="preset-peek">
              <h4>{peek.name}{peek.description && <span className="pl-lock" title="Built-in">Built-in</span>}</h4>
              {peek.description && <p className="note">{peek.description}</p>}
              {changes.length
                ? <><p className="pp-h">Loading it changes:</p><ul className="pp-list">{changes.map((c) => <li key={c}>{c}</li>)}</ul></>
                : <p className="note">Nothing: these are your current settings.</p>}
              <p className="note">Privacy mode and the chatbot reading options stay as they are.</p>
              <div className="presets-io">
                <button className="primary" onClick={() => load(peek.id, peek.name, peek.settings)}>Apply</button>
                <button onClick={() => setPeek(null)}>Cancel</button>
              </div>
            </div>
          ) : <>
            {msg && <p className="note">{msg}</p>}
            <details className="pl-fold" open={fold} onToggle={(e) => { const v = (e.currentTarget as HTMLDetailsElement).open; showBuiltIn = v; if (v !== fold) setFold(v); }}>
            <summary className="pl-group"><span className="chev" aria-hidden />Built-in{builtIns.some((b) => b.id === active?.id || b.id === modified?.id) ? <span className="pl-fold-cur">{builtIns.find((b) => b.id === (active ?? modified)?.id)?.name}{modified && !active ? ' *' : ''}</span> : null}</summary>
            <ul className="presets-list">
              {builtIns.map((b) => (
                <li key={b.id} className={active?.id === b.id ? 'on' : ''}>
                  <button className="pl-name" onClick={() => setPeek(b)} title="See what it changes"><span className="pl-n">{b.name}</span>{tag(b.id)}</button>
                  {active?.id !== b.id && loadBtn(b.id, b.name, b.settings, modified?.id === b.id)}
                  {exportBtn(b.name, b.settings)}
                </li>
              ))}
            </ul>
            </details>
            <h4 className="pl-group">Your presets</h4>
            <div className="presets-save">
              <input value={name} maxLength={60} placeholder="Save current settings as…" aria-label="Preset name" onChange={(e) => { setName(e.target.value); setMsg(''); }} onKeyDown={(e) => e.key === 'Enter' && save()} />
              <button className="primary" disabled={!name.trim() || reserved} onClick={save}>{clash ? 'Update' : 'Save'}</button>
            </div>
            {reserved && <p className="note warn-note">That's a built-in preset's name. Choose another.</p>}
            {mine.length ? (
              <ul className="presets-list">
                {mine.map((p) => (
                  <li key={p.id} className={active?.id === p.id ? 'on' : modified?.id === p.id ? 'mod' : ''}>
                    <button className="pl-name" onClick={() => setPeek({ id: p.id, name: p.name, settings: p.full })} title="See what it changes"><span className="pl-n">{p.name}</span>{tag(p.id)}</button>
                    {confirmDel === p.id ? (
                      <>
                        <button className="pl-act danger" onClick={() => { onDelete(p); setConfirmDel(null); setMsg(`Deleted "${p.name}".`); }}>Delete</button>
                        <button className="pl-act" onClick={() => setConfirmDel(null)}>Keep</button>
                      </>
                    ) : (
                      <>
                        {modified?.id === p.id && <button className="pl-save" title="Save your changes into this preset" onClick={() => { onSave(p.name, p); setMsg(`Saved changes to "${p.name}".`); }}>Save</button>}
                        {active?.id !== p.id && loadBtn(p.id, p.name, p.full, modified?.id === p.id)}
                        {exportBtn(p.name, p.settings)}
                        <button className="pl-act" aria-label={`Delete ${p.name}`} title="Delete" onClick={() => setConfirmDel(p.id)}>×</button>
                      </>
                    )}
                  </li>
                ))}
              </ul>
            ) : <p className="note">None yet. Name your current settings above to save them.</p>}
            <div className="presets-io">
              <label className="pl-file">Import<input type="file" accept="application/json,.json" onChange={async (e) => { const f = e.target.files?.[0]; if (f) importText(await f.text()); e.target.value = ''; }} /></label>
              <button disabled={!presets.length} onClick={() => downloadJson('amphora-presets.json', file(presets))}>Export all</button>
            </div>
            <p className="note">Tap a name to see what it changes first. * means changed since you loaded it. Privacy mode is never saved.</p>
          </>}
        </div>
      )}
      <button className="presets-bar" aria-expanded={open} onClick={() => { setOpen((v) => !v); setMsg(''); setConfirmDel(null); setPeek(null); }}>
        <span>Presets</span>
        <span className="pb-hint">{active ? active.name : modified ? `${modified.name}*` : presets.length ? `${presets.length} saved` : ''}</span>
        <span className="chev" aria-hidden="true" />
      </button>
    </div>
  );
}

/** stable key order, so two settings objects can be compared as text */
function sorted(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(sorted);
  if (v && typeof v === 'object') return Object.fromEntries(Object.keys(v).sort().map((k) => [k, sorted((v as Record<string, unknown>)[k])]));
  return v;
}

/** Accepts an export file ({presets:[...]}), one preset, or a bare array. */
function parsePresets(t: string): { name: string; settings: Partial<Settings> }[] {
  const j = JSON.parse(t);
  const raw: unknown[] = Array.isArray(j) ? j : Array.isArray(j?.presets) ? j.presets : [j];
  return raw.filter((x): x is { name: string; settings: Partial<Settings> } => !!x && typeof x === 'object'
    && typeof (x as { name?: unknown }).name === 'string' && !!(x as { name: string }).name.trim()
    && !!(x as { settings?: unknown }).settings && typeof (x as { settings: unknown }).settings === 'object')
    .map((x) => ({ name: x.name.trim().slice(0, 60), settings: x.settings }));
}
