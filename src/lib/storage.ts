import type { SavedChart, Settings } from '../astro/types';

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
export const normalizeSettings = (def: Settings, saved: Partial<Settings> & { aspectsToAngles?: boolean }): Settings => {
  const s = { ...saved };
  // older saves had one switch for both angles
  // the planet filter used to be all / inner / outer
  if ((s.aspectPlanets as string) === 'inner') s.aspectPlanets = 'personal';
  else if ((s.aspectPlanets as string) === 'outer') s.aspectPlanets = 'all';
  if (typeof s.aspectsToAngles === 'boolean') {
    s.aspectsToAsc ??= s.aspectsToAngles; s.aspectsToMc ??= s.aspectsToAngles; delete s.aspectsToAngles;
  }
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
