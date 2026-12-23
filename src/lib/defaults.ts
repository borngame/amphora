import type { Settings } from '../astro/types';

/** Goes up when a default changes in a way saved settings should pick up (see normalizeSettings). */
export const SETTINGS_VERSION = 2;

/** The app's standard settings, and the base every saved copy is filled in from. */
export const DEFAULTS: Settings = {
  planets: { Sun: true, Moon: true, Mercury: true, Venus: true, Mars: true, Jupiter: true, Saturn: true, Uranus: true, Neptune: true, Pluto: true, NorthNode: true, SouthNode: true, Lilith: true, ASC: true, MC: true, DC: true, IC: true },
  aspects: { conjunction: true, opposition: true, trine: true, square: true, sextile: true, quincunx: true, semisextile: true, semisquare: true, sesquiquadrate: true, quintile: false },
  showDecans: false, showDegrees: true, intensity: 'weights', strengthCut: 'all', aspectPlanets: 'all', echoes: 'hide', echoOrb: 3, aspectsToAcAxis: true, aspectsToMcAxis: true, aspectsToNodes: true, aspectsToLilith: true, mirrors: false, lastPreset: null, patternAngles: false, patternPoints: false, patternMinors: true, stackOrb: 4, stackMin: 3, stackMinors: false, privacy: false, balance: 'weighted',
  orbMode: 'standard', decanSystem: 'chaldean', houseSystem: 'placidus', detail: 'simple', version: SETTINGS_VERSION,
};
