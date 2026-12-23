import * as Astro from 'astronomy-engine';
import { lonOf, norm } from '../astro/ephemeris';
import type { ComputedChart } from '../astro/types';
import type { Element } from '../data/meanings';
import { buildSummary } from './summary';

/* The app's decorative sky: what colours it, tonight's Moon, and the day the Sun comes back. */

/** r, g, b of the glow each element gives the background */
const GLOW: Record<Element, string> = { Fire: '216, 96, 52', Earth: '122, 148, 66', Air: '104, 186, 214', Water: '62, 98, 214' };

/** a chart's elements, strongest first, each with its share of the whole (the weighted balance, whatever is hidden) */
function elementShares(c: ComputedChart, noAngles: boolean): [Element, number][] {
  const score = buildSummary(c, noAngles).elementScore;
  const total = Object.values(score).reduce((a, b) => a + b, 0) || 1;
  return (Object.entries(score) as [Element, number][]).map(([e, n]): [Element, number] => [e, n / total]).sort((a, b) => b[1] - a[1]);
}
const glow = ([element, share]: [Element, number]) => `rgba(${GLOW[element]}, ${(0.1 + 0.3 * share).toFixed(3)})`;

/** the two background glows: one chart's two strongest elements, or the strongest of each chart in a synastry */
export function skyColors(a: ComputedChart, b?: ComputedChart, noAngles = false): [string, string] {
  const mine = elementShares(a, noAngles);
  return [glow(mine[0]), glow(b ? elementShares(b, false)[0] : mine[1])];
}

const PHASES = ['New Moon', 'Waxing crescent', 'First quarter', 'Waxing gibbous', 'Full Moon', 'Waning gibbous', 'Last quarter', 'Waning crescent'];

/** `angle`: how far the Moon is ahead of the Sun, 0 to 360. The four exact phases are named within 6° (about half a day). */
export function moonPhase(at: Date): { angle: number; lit: number; name: string } {
  const angle = Astro.MoonPhase(at);
  const quarter = Math.round(angle / 90) % 4;
  const exact = Math.abs(norm(angle - quarter * 90 + 180) - 180) <= 6;
  return { angle, lit: Astro.Illumination(Astro.Body.Moon, at).phase_fraction, name: PHASES[exact ? quarter * 2 : Math.floor(angle / 90) * 2 + 1] };
}

/** true for about a day either side of the Sun's return to where it was at birth */
export function nearSolarReturn(natal: ComputedChart, at: Date): boolean {
  const born = natal.points.find((p) => p.id === 'Sun')!.lon;
  return Math.abs(norm(lonOf('Sun', Astro.MakeTime(at)) - born + 180) - 180) < 1;
}
