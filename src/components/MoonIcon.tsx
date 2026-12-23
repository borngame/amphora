/** The Moon as it looks tonight. Seen from the south, the same phase is lit on the other side. */
export default function MoonIcon({ angle, south, size = 18 }: { angle: number; south: boolean; size?: number }) {
  const r = 10, waxing = angle < 180;
  // the edge of the light is half an ellipse: it bulges into the lit side on a crescent and out of it on a gibbous Moon
  const rx = r * Math.abs(Math.cos((angle * Math.PI) / 180)), crescent = Math.cos((angle * Math.PI) / 180) > 0;
  return (
    <svg className="moon-icon" width={size} height={size} viewBox="-12 -12 24 24" aria-hidden="true">
      <circle r={r} fill="#2b4152" />
      <path d={`M0,${-r} A${r},${r} 0 0 1 0,${r} A${rx},${r} 0 0 ${crescent ? 0 : 1} 0,${-r}Z`} fill="#f3efdf" transform={waxing === south ? 'scale(-1,1)' : undefined} />
    </svg>
  );
}
