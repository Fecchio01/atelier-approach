/*
 * Activity-style rings: the arc is the share of the target. Past 100% the ring closes and a
 * second lap runs over it. Always next to the number in words, so colour never carries it alone.
 */

/** The company colour and two turns of it, outer ring first: they follow the brand and stay apart. */
export const ringColors = [
  'var(--ui-brand-ink)',
  'color-mix(in oklab, var(--ui-brand-ink) 30%, var(--ui-info))',
  'color-mix(in oklab, var(--ui-brand-ink) 30%, var(--ui-warning))'
];

function Arc({ center, radius, width, ratio, color }: { center: number; radius: number; width: number; ratio: number; color: string }) {
  const shared = { cx: center, cy: center, r: radius, fill: 'none', strokeWidth: width, style: { stroke: color } } as const;
  const lap = Math.min(1, Math.max(0, ratio - 1));
  const turn = `rotate(-90 ${center} ${center})`;
  return <>
    <circle {...shared} strokeOpacity="0.18" />
    {ratio >= 1 ? <circle {...shared} />
      : ratio > 0 ? <circle {...shared} strokeLinecap="round" pathLength="100" strokeDasharray={`${Math.max(0.5, ratio * 100)} 100`} transform={turn} /> : null}
    {/* The shadow under its round end shows where the second lap stops. */}
    {lap > 0 ? <circle {...shared} strokeLinecap="round" pathLength="100" strokeDasharray={`${lap * 100} 100`} transform={turn}
      style={{ stroke: color, filter: 'drop-shadow(var(--ui-shadow-lap))' }} /> : null}
  </>;
}

export function Rings({ rings, size = 176, width = 16, gap = 3, className = '' }: {
  /** `mark` is where the ring should be by now, as a share of the target. */
  rings: { ratio: number; color?: string; mark?: number | null }[];
  size?: number;
  width?: number;
  gap?: number;
  className?: string;
}) {
  const center = size / 2;
  return <svg aria-hidden="true" width={size} height={size} viewBox={`0 0 ${size} ${size}`} className={`shrink-0 ${className}`}>
    {rings.map((ring, index) => <Arc key={index} center={center} radius={center - width / 2 - index * (width + gap)} width={width} ratio={ring.ratio} color={ring.color ?? ringColors[index]} />)}
    {/* Drawn last so no arc covers it. */}
    {rings.map((ring, index) => ring.mark == null ? null : <line key={index} data-pace={ring.mark} x1={center} x2={center}
      y1={index * (width + gap)} y2={index * (width + gap) + width} strokeWidth="2" style={{ stroke: 'var(--ui-ink)' }} transform={`rotate(${ring.mark * 360} ${center} ${center})`} />)}
  </svg>;
}

/** Which of the rings a line of text is about: the same three circles, only one of them lit. */
export function RingKey({ index, count }: { index: number; count: number }) {
  return <svg aria-hidden="true" width="20" height="20" viewBox="0 0 20 20" className="mt-1 shrink-0">
    {Array.from({ length: count }, (_, ring) => <circle key={ring} cx="10" cy="10" r={8.5 - ring * 3} fill="none"
      strokeWidth={ring === index ? 3 : 1} style={{ stroke: ring === index ? ringColors[index] : 'var(--ui-ink-4)' }} />)}
  </svg>;
}
