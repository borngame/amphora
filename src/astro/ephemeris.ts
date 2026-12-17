import * as A from 'astronomy-engine';
import type { BodyId, ChartInput, ComputedChart, HouseSystem, Point } from './types';

const D2R = Math.PI / 180;
const R2D = 180 / Math.PI;
export const norm = (a: number) => ((a % 360) + 360) % 360;

const PLANET_BODIES: [BodyId, A.Body][] = [
  ['Mercury', A.Body.Mercury],
  ['Venus', A.Body.Venus],
  ['Mars', A.Body.Mars],
  ['Jupiter', A.Body.Jupiter],
  ['Saturn', A.Body.Saturn],
  ['Uranus', A.Body.Uranus],
  ['Neptune', A.Body.Neptune],
  ['Pluto', A.Body.Pluto],
];

/** Julian centuries (TT) since J2000 */
const centuries = (t: A.AstroTime) => t.tt / 36525;

export function lonOf(id: BodyId, t: A.AstroTime): number {
  const T = centuries(t);
  switch (id) {
    case 'Sun':
      return A.SunPosition(t).elon;
    case 'Moon':
      return A.EclipticGeoMoon(t).lon;
    case 'NorthNode':
      // Mean lunar node (Meeus 47.7)
      return norm(125.0445479 - 1934.1362891 * T + 0.0020754 * T * T + (T * T * T) / 467441);
    case 'SouthNode':
      return norm(lonOf('NorthNode', t) + 180);
    case 'Lilith': {
      // Mean Black Moon Lilith = mean lunar apogee (Meeus perigee + 180)
      const per = 83.3532465 + 4069.0137287 * T - 0.01032 * T * T - (T * T * T) / 80053 + (T ** 4) / 18999000;
      return norm(per + 180);
    }
    default: {
      const b = PLANET_BODIES.find((p) => p[0] === id)![1];
      return A.Ecliptic(A.GeoVector(b, t, true)).elon;
    }
  }
}

export function obliquity(t: A.AstroTime) {
  const T = centuries(t);
  return 23.4392911 - 0.0130042 * T - 1.64e-7 * T * T + 5.04e-7 * T * T * T;
}

const ALL_BODIES: BodyId[] = ['Sun', 'Moon', 'Mercury', 'Venus', 'Mars', 'Jupiter', 'Saturn', 'Uranus', 'Neptune', 'Pluto', 'NorthNode', 'SouthNode', 'Lilith'];

/** RA -> ecliptic longitude for a point on the ecliptic */
const raToLon = (ra: number, eps: number) => norm(R2D * Math.atan2(Math.sin(ra * D2R), Math.cos(ra * D2R) * Math.cos(eps * D2R)));

export function angles(ramc: number, lat: number, eps: number) {
  const r = ramc * D2R, e = eps * D2R, f = lat * D2R;
  const mc = norm(R2D * Math.atan2(Math.sin(r), Math.cos(r) * Math.cos(e)));
  const asc = norm(R2D * Math.atan2(Math.cos(r), -(Math.sin(r) * Math.cos(e) + Math.tan(f) * Math.sin(e))));
  return { asc, mc };
}

function placidusCusp(ramc: number, lat: number, eps: number, frac: number, above: boolean): number | null {
  // above horizon: RA = RAMC + frac*DSA ; below: RA = RAMC + 180 - frac*NSA
  let lon = norm(ramc + (above ? frac * 90 : 180 - frac * 90));
  for (let i = 0; i < 30; i++) {
    const dec = Math.asin(Math.sin(eps * D2R) * Math.sin(lon * D2R));
    const x = Math.tan(lat * D2R) * Math.tan(dec);
    if (Math.abs(x) > 1) return null; // circumpolar: Placidus undefined
    const ad = R2D * Math.asin(x);
    const ra = above ? ramc + frac * (90 + ad) : ramc + 180 - frac * (90 - ad);
    const next = raToLon(norm(ra), eps);
    if (Math.abs(norm(next - lon + 180) - 180) < 1e-7) return next;
    lon = next;
  }
  return lon;
}

export function houseCusps(sys: HouseSystem, asc: number, mc: number, ramc: number, lat: number, eps: number): { cusps: number[]; used: HouseSystem } {
  const c = new Array<number>(12);
  if (sys === 'whole') {
    const start = Math.floor(asc / 30) * 30;
    for (let i = 0; i < 12; i++) c[i] = norm(start + i * 30);
    return { cusps: c, used: sys };
  }
  if (sys === 'equal') {
    for (let i = 0; i < 12; i++) c[i] = norm(asc + i * 30);
    return { cusps: c, used: sys };
  }
  if (sys === 'placidus') {
    const h11 = placidusCusp(ramc, lat, eps, 1 / 3, true);
    const h12 = placidusCusp(ramc, lat, eps, 2 / 3, true);
    const h2 = placidusCusp(ramc, lat, eps, 2 / 3, false);
    const h3 = placidusCusp(ramc, lat, eps, 1 / 3, false);
    if (h11 != null && h12 != null && h2 != null && h3 != null) {
      const ic = norm(mc + 180);
      const v = [asc, h2, h3, ic, norm(h11 + 180), norm(h12 + 180), norm(asc + 180), norm(h2 + 180), norm(h3 + 180), mc, h11, h12];
      return { cusps: v, used: 'placidus' };
    }
    // fall through to Porphyry at extreme latitudes
  }
  // Porphyry: trisect each quadrant
  const ic = norm(mc + 180), dsc = norm(asc + 180);
  const q = (a: number, b: number) => { const span = norm(b - a); return [a, norm(a + span / 3), norm(a + (2 * span) / 3)]; };
  const v = [...q(asc, ic), ...q(ic, dsc), ...q(dsc, mc), ...q(mc, asc)];
  return { cusps: v, used: 'porphyry' };
}

export function houseOf(lon: number, cusps: number[]): number {
  for (let i = 0; i < 12; i++) {
    const a = cusps[i], b = cusps[(i + 1) % 12];
    if (norm(lon - a) < norm(b - a)) return i + 1;
  }
  return 1;
}

/** The Descendant and Imum Coeli sit exactly opposite the Ascendant and Midheaven. A hair past the cusp so they land in their own house. */
export function pushOpposites(points: Point[], asc: number, mc: number, cusps: number[]) {
  const dc = norm(asc + 180), ic = norm(mc + 180);
  points.push({ id: 'DC', lon: dc, retro: false, house: houseOf(norm(dc + 1e-6), cusps) });
  points.push({ id: 'IC', lon: ic, retro: false, house: houseOf(norm(ic + 1e-6), cusps) });
}

export function computeChart(input: ChartInput, sys: HouseSystem): ComputedChart {
  const date = new Date(input.utc);
  const t = A.MakeTime(date);
  const t2 = t.AddDays(0.5);
  const eps = obliquity(t);
  const ramc = norm(A.SiderealTime(t) * 15 + input.lon);
  const { asc, mc } = angles(ramc, input.lat, eps);
  const { cusps, used } = houseCusps(sys, asc, mc, ramc, input.lat, eps);
  const points: Point[] = ALL_BODIES.map((id) => {
    const lon = lonOf(id, t);
    const speed = norm(lonOf(id, t2) - lon + 180) - 180;
    return { id, lon, speed: speed * 2, retro: speed < 0 && id !== 'NorthNode' && id !== 'SouthNode' && id !== 'Lilith', house: houseOf(lon, cusps) };
  });
  points.push({ id: 'ASC', lon: asc, retro: false, house: 1 });
  points.push({ id: 'MC', lon: mc, retro: false, house: houseOf(mc, cusps) });
  pushOpposites(points, asc, mc, cusps);
  return { points, cusps, asc, mc, houseSystem: used };
}
