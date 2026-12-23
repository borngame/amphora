/**
 * The drifting night sky behind the whole app: two soft glows and three layers of faint stars.
 * The glows take their colours from --sky-1 and --sky-2, which App sets from the open chart's elements.
 * Each layer is one repeating tile that slides by exactly its own size, so the loop never shows a seam,
 * and only `transform` and `opacity` move, which keeps it cheap. The drift stops for people who ask their
 * device for less motion (the rule at the top of index.css).
 */
const COLORS = ['#ecebe4', '#ecebe4', '#8fc6e8', '#ffcf9e'];

/** the same sky on every visit */
const seeded = (seed: number) => () => {
  seed = (seed * 16807) % 2147483647;
  return seed / 2147483647;
};

/** `halo` stars get a soft glow around them */
function tile(seed: number, size: number, count: number, minR: number, maxR: number, halo = false): string {
  const rnd = seeded(seed);
  let stars = '';
  for (let i = 0; i < count; i++) {
    // kept off the tile's edge, so no star is cut in half where tiles meet
    const x = (12 + rnd() * (size - 24)).toFixed(1), y = (12 + rnd() * (size - 24)).toFixed(1);
    const r = minR + rnd() * (maxR - minR), o = 0.35 + rnd() * 0.65, fill = COLORS[Math.floor(rnd() * COLORS.length)];
    if (halo) stars += `<circle cx="${x}" cy="${y}" r="${(r * 5).toFixed(2)}" fill="${fill}" opacity="${(o * 0.1).toFixed(2)}"/><circle cx="${x}" cy="${y}" r="${(r * 2.4).toFixed(2)}" fill="${fill}" opacity="${(o * 0.18).toFixed(2)}"/>`;
    stars += `<circle cx="${x}" cy="${y}" r="${r.toFixed(2)}" fill="${fill}" opacity="${o.toFixed(2)}"/>`;
  }
  return `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}">${stars}</svg>`)}")`;
}

const LAYERS = [
  { name: 'far', size: 520, image: tile(11, 520, 60, 0.35, 0.7) },
  { name: 'mid', size: 760, image: tile(29, 760, 34, 0.6, 1.05) },
  { name: 'near', size: 1100, image: tile(47, 1100, 14, 0.9, 1.4, true) },
];

/** a few shooting stars, now and then, on the day the Sun returns to its place in the open chart */
export function ShootingStars() {
  return <div className="starscape" aria-hidden="true">{[1, 2, 3, 4].map((n) => <i key={n} className={`shooting s${n}`} />)}</div>;
}

export default function Starscape() {
  return (
    <div className="starscape" aria-hidden="true">
      <div className="glow first" />
      <div className="glow second" />
      {LAYERS.map((l) => <div key={l.name} className={`stars ${l.name}`} style={{ backgroundImage: l.image, ['--tile' as string]: `${l.size}px` }} />)}
    </div>
  );
}
