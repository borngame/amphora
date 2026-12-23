import { DateTime } from 'luxon';

export interface Place { name: string; lat: number; lon: number; tz: string }

/** Open-Meteo geocoding: free, no key, returns IANA timezone with each result. */
export async function searchPlaces(q: string): Promise<Place[]> {
  const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=6&language=en&format=json`;
  const r = await fetch(url);
  if (!r.ok) throw new Error('Place search failed');
  const j = await r.json();
  return (j.results ?? []).map((x: any) => ({
    name: [x.name, x.admin1, x.country].filter(Boolean).join(', '),
    lat: x.latitude, lon: x.longitude, tz: x.timezone,
  }));
}

/** Local wall-clock birth time in an IANA zone -> UTC ISO. Handles historical DST via the browser's tz database. */
export function toUtc(date: string, time: string, tz: string): string | null {
  const dt = DateTime.fromISO(`${date}T${time}`, { zone: tz });
  return dt.isValid ? dt.toUTC().toISO() : null;
}

export const allZones = (): string[] => {
  try { return (Intl as any).supportedValuesOf('timeZone'); } catch { return ['UTC']; }
};
