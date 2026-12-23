// Sanity test: Albert Einstein, 14 Mar 1879 11:30 LMT Ulm (48N24, 9E59) => 10:50 UT
import { computeChart } from './src/astro/ephemeris';
const S = ['Ari','Tau','Gem','Can','Leo','Vir','Lib','Sco','Sag','Cap','Aqu','Pis'];
const f = (l: number) => `${Math.floor(l % 30)}°${String(Math.floor((l % 1) * 60)).padStart(2, '0')} ${S[Math.floor(l / 30)]}`;
for (const sys of ['placidus', 'whole', 'porphyry'] as const) {
  const c = computeChart({ date: '', time: '', place: '', lat: 48.4, lon: 9.9833, tz: '', utc: '1879-03-14T10:50:04Z' }, sys);
  console.log(sys, c.houseSystem, c.points.map((p) => `${p.id} ${f(p.lon)}${p.retro ? 'R' : ''} h${p.house}`).join(' | '));
  console.log(' cusps', c.cusps.map(f).join(', '));
}
