import type { SavedChart, Settings } from '../astro/types';
import { SETTINGS_VERSION } from './defaults';

/**
 * Storage adapter. Today: browser localStorage.
 * Later: write a FirestoreStore with the same interface and swap it in main.tsx.
 */
export interface ChartStore {
  list(): SavedChart[];
  save(c: SavedChart): void;
  remove(id: string): void;
}

const KEY = 'astro.charts.v1';
const SKEY = 'astro.settings.v1';

function read<T>(k: string, fallback: T): T {
  try { const v = localStorage.getItem(k); return v ? (JSON.parse(v) as T) : fallback; } catch { return fallback; }
}
function write(k: string, v: unknown) {
  try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage full or blocked */ }
}

export const localStore: ChartStore = {
  list: () => read<SavedChart[]>(KEY, []),
  save(c) { const all = this.list().filter((x) => x.id !== c.id); all.push(c); write(KEY, all); },
  remove(id) { write(KEY, this.list().filter((x) => x.id !== id)); },
};

/** Fill in anything missing from a saved copy with the defaults, and upgrade old shapes. */
type OldAngles = { weighLikePlanets?: unknown; pointWeight?: unknown; intensityCut?: Settings['strengthCut']; exportAll?: boolean; axisEnds?: unknown; aspectsToAngles?: boolean; aspectsToAsc?: boolean; aspectsToMc?: boolean; aspectsToDc?: boolean; aspectsToIc?: boolean };
export const normalizeSettings = (def: Settings, saved: Partial<Settings> & OldAngles): Settings => {
  const s: Partial<Settings> & OldAngles = { ...saved };
  // older saves had one switch for both angles
  // the planet filter used to be all / inner / outer
  if ((s.aspectPlanets as string) === 'inner') s.aspectPlanets = 'personal';
  else if ((s.aspectPlanets as string) === 'outer') s.aspectPlanets = 'all';
  if (typeof s.aspectsToAngles === 'boolean') {
    s.aspectsToAsc ??= s.aspectsToAngles; s.aspectsToMc ??= s.aspectsToAngles; delete s.aspectsToAngles;
  }
  // one switch per angle became one per axis: an axis is on if either of its ends was
  const ac = [s.aspectsToAsc, s.aspectsToDc].filter((v) => typeof v === 'boolean'), mc = [s.aspectsToMc, s.aspectsToIc].filter((v) => typeof v === 'boolean');
  if (ac.length) s.aspectsToAcAxis ??= ac.some(Boolean);
  if (mc.length) s.aspectsToMcAxis ??= mc.some(Boolean);
  delete s.aspectsToAsc; delete s.aspectsToMc; delete s.aspectsToDc; delete s.aspectsToIc;
  // the weaker-aspects slider lived in the visualizer and only worked with it on; it now decides what counts
  if (s.intensityCut !== undefined) s.strengthCut ??= s.intensity && s.intensity !== 'none' ? s.intensityCut : 'all';
  // every list and export follows the settings now, so there is nothing to switch
  delete s.intensityCut; delete s.exportAll;
  // the nodes and Lilith have one fixed weight now, so there is nothing to choose
  delete s.weighLikePlanets; delete s.pointWeight;
  // lines always go to the AC, MC and North Node now, so there is no end to choose
  delete s.axisEnds;
  // Version 2 made weights the visualizer's default. Saves hold every setting, so an older one still on
  // the old default is moved to the new one, once.
  if ((s.version ?? 1) < 2 && s.intensity === 'none') s.intensity = def.intensity;
  // the visualizer's Rarity and Both modes are gone: on stays on
  if (s.intensity && s.intensity !== 'none') s.intensity = 'weights';
  // privacy mode has no switch in Settings any more, so a save that had it on would be stuck without degrees or orbs
  s.privacy = false;
  s.version = SETTINGS_VERSION;
  return { ...def, ...s, planets: { ...def.planets, ...s.planets }, aspects: { ...def.aspects, ...s.aspects } };
};
/** Settings saved in this browser before they moved to the account (read once, then removed) */
export const legacyLocalSettings = (): Partial<Settings> | null => {
  const s = read<Partial<Settings> | null>(SKEY, null);
  return s && typeof s === 'object' ? s : null;
};
export const clearLegacyLocalSettings = () => { try { localStorage.removeItem(SKEY); } catch { /* blocked */ } };

export const newId = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);

/** Export helpers: try a download; the caller also offers Copy as a fallback. */
export function downloadJson(filename: string, data: unknown) {
  try {
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = filename; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  } catch { /* sandboxed */ }
}
