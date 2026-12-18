import type { Settings } from '../astro/types';

/** The app's standard settings, and the base every saved copy is filled in from. */
export const DEFAULTS: Settings = {
  planets: { Sun: true, Moon: true, Mercury: true, Venus: true, Mars: true, Jupiter: true, Saturn: true, Uranus: true, Neptune: true, Pluto: true, NorthNode: true, SouthNode: false, Lilith: true, ASC: true, MC: true, DC: false, IC: false },
  aspects: { conjunction: true, opposition: true, trine: true, square: true, sextile: true, quincunx: true, semisextile: false, semisquare: false, sesquiquadrate: false, quintile: false },
  showDecans: false, showDegrees: true, intensity: 'none', strengthCut: 'all', aspectPlanets: 'all', echoes: 'dim', echoOrb: 3, aspectsToAcAxis: true, aspectsToMcAxis: true, aspectsToNodes: true, aspectsToLilith: true, mirrors: false, lastPreset: null, axisEnds: { ASC: 'auto', MC: 'auto', NorthNode: 'auto' }, patternAngles: true, patternPoints: false, patternMinors: false, stackOrb: 4, stackMin: 3, stackMinors: false, privacy: false, balance: 'weighted',
  orbMode: 'standard', decanSystem: 'chaldean', houseSystem: 'placidus', weighLikePlanets: { Lilith: false, ASC: false, MC: false, NorthNode: false }, detail: 'simple',
};
