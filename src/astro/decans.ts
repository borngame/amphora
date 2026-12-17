import type { BodyId, DecanSystem } from './types';
import { SIGNS } from '../data/meanings';

const CHALDEAN: BodyId[] = ['Mars', 'Sun', 'Venus', 'Mercury', 'Moon', 'Saturn', 'Jupiter'];
const MODERN_RULER: Record<string, BodyId> = { Scorpio: 'Pluto', Aquarius: 'Uranus', Pisces: 'Neptune' };

/** decan index 0..35 -> ruling planet */
export function decanRuler(index: number, sys: DecanSystem): BodyId {
  if (sys === 'chaldean') return CHALDEAN[index % 7];
  const sign = Math.floor(index / 3), part = index % 3;
  const s = SIGNS[(sign + part * 4) % 12];
  return MODERN_RULER[s.name] ?? s.ruler;
}

export const decanOf = (lon: number) => Math.floor(lon / 10) % 36;
