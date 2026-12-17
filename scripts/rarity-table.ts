/**
 * Builds src/data/rarity.json: how often each placement and each pair separation
 * occurs among births 1925–2025 (sampled every 4 hours). Run: npx tsx scripts/rarity-table.ts
 */
import * as A from 'astronomy-engine';
import { writeFileSync } from 'node:fs';
import { lonOf } from '../src/astro/ephemeris';
import type { BodyId } from '../src/astro/types';

const BODIES: BodyId[] = ['Sun', 'Moon', 'Mercury', 'Venus', 'Mars', 'Jupiter', 'Saturn', 'Uranus', 'Neptune', 'Pluto', 'NorthNode', 'Lilith'];
const START = Date.UTC(1925, 0, 1), END = Date.UTC(2025, 0, 1), STEP = 4 * 3600e3;
const n = BODIES.length;
const sign = BODIES.map(() => new Array(12).fill(0));
const lon = BODIES.map(() => new Array(360).fill(0));
const pair: Record<string, number[]> = {};
for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) pair[`${BODIES[i]}|${BODIES[j]}`] = new Array(180).fill(0);
const changes = new Array(n).fill(0); const last = new Array(n).fill(-1);
// last time each body was seen in each sign: a re-entry within 18 months is a retrograde loop, not a new ingress
const seen = BODIES.map(() => new Array(12).fill(-Infinity));
const MONTH = 30.44 * 864e5;
const LOOP: Partial<Record<BodyId, number>> = { Mercury: 2 * MONTH, Venus: 3 * MONTH, Mars: 4 * MONTH, Jupiter: 10 * MONTH, Saturn: 10 * MONTH, Uranus: 10 * MONTH, Neptune: 10 * MONTH, Pluto: 10 * MONTH };
let N = 0;
const L = new Array(n);
for (let ms = START; ms < END; ms += STEP) {
  const t = A.MakeTime(new Date(ms));
  for (let i = 0; i < n; i++) {
    const l = lonOf(BODIES[i], t); L[i] = l;
    const s = Math.floor(l / 30); sign[i][s]++; lon[i][Math.floor(l)]++;
    if (last[i] >= 0 && s !== last[i] && ms - seen[i][s] > (LOOP[BODIES[i]] ?? 0)) changes[i]++;
    last[i] = s; seen[i][s] = ms;
  }
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
    let d = Math.abs(L[i] - L[j]) % 360; if (d > 180) d = 360 - d;
    pair[`${BODIES[i]}|${BODIES[j]}`][Math.min(179, Math.floor(d))]++;
  }
  N++;
}
const years = (END - START) / (365.25 * 864e5);
const out = {
  window: [1925, 2025], samples: N,
  bodies: BODIES,
  /** mean years a body stays in one sign (retrograde loops merged) */
  signStay: Object.fromEntries(BODIES.map((b, i) => [b, +(years / Math.max(1, changes[i])).toFixed(3)])),
  sign: Object.fromEntries(BODIES.map((b, i) => [b, sign[i]])),
  lon: Object.fromEntries(BODIES.map((b, i) => [b, lon[i]])),
  pair,
};
writeFileSync('src/data/rarity.json', JSON.stringify(out));
console.log('samples', N, 'stay', out.signStay);
