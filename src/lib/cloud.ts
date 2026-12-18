/**
 * Charts live in Firestore at users/{uid}/charts/{chartId}; settings in one document at users/{uid}/prefs/settings;
 * named settings presets at users/{uid}/presets/{presetId}. Only the owner can read or write
 * them (firestore.rules). Writes show up immediately: Firestore applies them locally first.
 */
import { collection, deleteDoc, doc, getDocs, onSnapshot, setDoc } from 'firebase/firestore';
import type { SavedChart, Settings, SettingsPreset } from '../astro/types';
import { db } from './firebase';

const LOCAL_KEY = 'astro.charts.v1';
const charts = (uid: string) => collection(db!, 'users', uid, 'charts');
/** Only the fields the security rules accept (imports can carry extras); no undefined values */
const clean = ({ id, name, createdAt, exactTime, input: { date, time, place, lat, lon, tz, utc } }: SavedChart): SavedChart =>
  JSON.parse(JSON.stringify({ id, name: name.slice(0, 100), createdAt: createdAt || new Date().toISOString(), ...(exactTime ? { exactTime: true } : {}), input: { date, time, place, lat, lon, tz, utc } }));

export function watchCharts(uid: string, onList: (list: SavedChart[]) => void, onError: (e: Error) => void) {
  return onSnapshot(charts(uid), (snap) => {
    const list = snap.docs.map((d) => d.data() as SavedChart);
    list.sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1));
    onList(list);
  }, onError);
}

export const saveChart = (uid: string, c: SavedChart) => setDoc(doc(charts(uid), c.id), clean(c));
export const removeChart = (uid: string, id: string) => deleteDoc(doc(charts(uid), id));

/**
 * Charts saved in this browser before accounts existed: upload any the account doesn't have yet,
 * then remove the browser copy so birth details don't linger on a shared computer.
 * Returns how many were uploaded.
 */
export async function migrateLocal(uid: string): Promise<number> {
  let local: SavedChart[] = [];
  try { local = JSON.parse(localStorage.getItem(LOCAL_KEY) ?? '[]'); } catch { return 0; }
  if (!local.length) return 0;
  const have = new Set((await getDocs(charts(uid))).docs.map((d) => d.id));
  const missing = local.filter((c) => !have.has(c.id));
  await Promise.all(missing.map((c) => saveChart(uid, c)));
  try { localStorage.removeItem(LOCAL_KEY); } catch { /* blocked */ }
  return missing.length;
}

/* ---- settings ---- */
const settingsDoc = (uid: string) => doc(db!, 'users', uid, 'prefs', 'settings');

/** null = this account has never saved settings */
export function watchSettings(uid: string, onValue: (s: Partial<Settings> | null, fromThisDevice: boolean) => void, onError: (e: Error) => void) {
  return onSnapshot(settingsDoc(uid), (snap) => onValue(snap.exists() ? (snap.data() as Partial<Settings>) : null, snap.metadata.hasPendingWrites), onError);
}
export const saveSettings = (uid: string, s: Settings) => setDoc(settingsDoc(uid), JSON.parse(JSON.stringify(s)));

/* ---- presets ---- */
const presets = (uid: string) => collection(db!, 'users', uid, 'presets');
export function watchPresets(uid: string, onList: (list: SettingsPreset[]) => void, onError: (e: Error) => void) {
  return onSnapshot(presets(uid), (snap) => {
    const list = snap.docs.map((d) => d.data() as SettingsPreset);
    list.sort((a, b) => a.name.localeCompare(b.name));
    onList(list);
  }, onError);
}
export const savePreset = (uid: string, p: SettingsPreset) =>
  setDoc(doc(presets(uid), p.id), JSON.parse(JSON.stringify({ id: p.id, name: p.name.slice(0, 60), createdAt: p.createdAt, settings: p.settings })));
export const removePreset = (uid: string, id: string) => deleteDoc(doc(presets(uid), id));
