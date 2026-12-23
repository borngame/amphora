import * as A from 'astronomy-engine';
import type { BodyId, ChartInput, ComputedChart, HouseSystem, Point } from './types';
import { angles, computeChart, houseCusps, houseOf, norm, obliquity, pushOpposites } from './ephemeris';
import { isAngle } from './aspects';

export type CompositeMethod = 'midpoint' | 'davison';

/** Midpoint on the shorter arc between two longitudes. */
export function midpoint(a: number, b: number): number {
  const d = norm(b - a);
  return d <= 180 ? norm(a + d / 2) : norm(a - (360 - d) / 2);
}

/**
 * Midpoint composite (the common "composite chart"):
 * every point is the shorter-arc midpoint of the two natal points.
 * Houses are derived from the composite MC at the average birth latitude,
 * the usual method (as used by astro.com), not by averaging cusps.
 * Retrograde has no meaning here, so it is always false.
 */
export function midpointComposite(a: ComputedChart, b: ComputedChart, inA: ChartInput, inB: ChartInput, sys: HouseSystem): ComputedChart {
  const midMs = (Date.parse(inA.utc) + Date.parse(inB.utc)) / 2;
  const eps = obliquity(A.MakeTime(new Date(midMs)));
  const lat = (inA.lat + inB.lat) / 2;
  const mc = midpoint(a.mc, b.mc);
  // invert tan(MC) = tan(RAMC) / cos(eps)
  const r = (mc * Math.PI) / 180, e = (eps * Math.PI) / 180;
  const ramc = norm((Math.atan2(Math.sin(r) * Math.cos(e), Math.cos(r)) * 180) / Math.PI);
  const { asc } = angles(ramc, lat, eps);
  const { cusps, used } = houseCusps(sys, asc, mc, ramc, lat, eps);
  const ids = a.points.map((p) => p.id).filter((id) => !isAngle(id)) as BodyId[];
  const points: Point[] = ids.map((id) => {
    const lon = midpoint(a.points.find((p) => p.id === id)!.lon, b.points.find((p) => p.id === id)!.lon);
    return { id, lon, speed: 0, retro: false, house: houseOf(lon, cusps) };
  });
  // keep the nodes exactly opposite each other
  const nn = points.find((p) => p.id === 'NorthNode'), sn = points.find((p) => p.id === 'SouthNode');
  if (nn && sn) { sn.lon = norm(nn.lon + 180); sn.house = houseOf(sn.lon, cusps); }
  points.push({ id: 'ASC', lon: asc, retro: false, house: 1 });
  points.push({ id: 'MC', lon: mc, retro: false, house: houseOf(mc, cusps) });
  pushOpposites(points, asc, mc, cusps);
  return { points, cusps, asc, mc, houseSystem: used };
}

/** Davison: a real chart cast for the midpoint in time and in space between the two births. */
export function davisonInput(inA: ChartInput, inB: ChartInput): ChartInput {
  const utc = new Date((Date.parse(inA.utc) + Date.parse(inB.utc)) / 2).toISOString();
  const lat = (inA.lat + inB.lat) / 2;
  const lon = midpoint(norm(inA.lon), norm(inB.lon));
  return { date: utc.slice(0, 10), time: utc.slice(11, 16), place: 'Midpoint of both birthplaces', lat, lon: lon > 180 ? lon - 360 : lon, tz: 'UTC', utc };
}

export function compositeChart(method: CompositeMethod, a: ComputedChart, b: ComputedChart, inA: ChartInput, inB: ChartInput, sys: HouseSystem): ComputedChart {
  return method === 'davison' ? computeChart(davisonInput(inA, inB), sys) : midpointComposite(a, b, inA, inB, sys);
}
