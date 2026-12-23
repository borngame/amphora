import { computeChart } from './src/astro/ephemeris';
import { compositeChart, midpoint } from './src/astro/composite';
// Two made-up charts: round dates and times, nobody's birthday
const a = { date: '', time: '', place: '', lat: 51.48, lon: 0, tz: '', utc: '2000-01-01T12:00:00.000Z' };
const b = { date: '', time: '', place: '', lat: 40, lon: -75, tz: '', utc: '2001-07-01T00:00:00.000Z' };
const A = computeChart(a, 'placidus'), B = computeChart(b, 'placidus');
console.log('mid 350/10 =', midpoint(350, 10), ' mid 10/350 =', midpoint(10, 350), ' mid 100/200 =', midpoint(100, 200));
for (const m of ['midpoint', 'davison'] as const) {
  const C = compositeChart(m, A, B, a, b, 'placidus');
  console.log(m, C.houseSystem, 'ASC', C.asc.toFixed(2), 'MC', C.mc.toFixed(2), C.points.map((p) => `${p.id}:${p.lon.toFixed(1)}h${p.house}`).join(' '));
}
const sun = (c: any) => c.points.find((p: any) => p.id === 'Sun').lon;
console.log('Sun A', sun(A).toFixed(2), 'Sun B', sun(B).toFixed(2));
