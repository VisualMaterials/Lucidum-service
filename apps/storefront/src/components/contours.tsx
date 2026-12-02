// The one memorable element (docs/style.md): a contour map of a hill, generated from a seed so
// every page has its own. Server-rendered SVG; the draw-in is CSS and respects reduced motion.
function seeded(seed: string) {
  let s = 0;
  for (const ch of seed) s = (s * 31 + ch.charCodeAt(0)) % 2147483647;
  s = s || 7;
  return () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
}

export function Contours({
  seed,
  className,
  rings = 14,
  cx = 0.58,
  cy = 0.46,
  label,
}: {
  seed: string;
  className?: string;
  rings?: number;
  cx?: number;
  cy?: number;
  label?: string;
}) {
  const W = 1000;
  const H = 800;
  const rnd = seeded(seed);
  // a smooth wobble per ring direction, shared across rings so lines nest like real contours
  const harmonics = Array.from({ length: 4 }, (_, k) => ({
    a: (rnd() - 0.5) * 0.22,
    p: rnd() * Math.PI * 2,
    f: k + 2,
  }));
  const paths: string[] = [];
  for (let r = 0; r < rings; r++) {
    const radius = 34 + r * 46;
    const pts: string[] = [];
    for (let a = 0; a <= 360; a += 6) {
      const t = (a * Math.PI) / 180;
      const wob = 1 + harmonics.reduce((acc, h) => acc + h.a * Math.sin(h.f * t + h.p), 0) * (1 + r * 0.04);
      const x = cx * W + Math.cos(t) * radius * 1.32 * wob;
      const y = cy * H + Math.sin(t) * radius * 0.86 * wob;
      pts.push(`${a ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`);
    }
    paths.push(`${pts.join("")}Z`);
  }
  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      preserveAspectRatio="xMidYMid slice"
      className={className}
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      <g fill="none" stroke="var(--color-contour)">
        {paths.map((d, i) => (
          <path
            // biome-ignore lint/suspicious/noArrayIndexKey: rings are a fixed, ordered sequence
            key={i}
            d={d}
            pathLength={1}
            className="contour-line"
            strokeWidth={i % 5 === 4 ? 1.8 : 0.9}
            opacity={i % 5 === 4 ? 0.9 : 0.5}
            style={{ animationDelay: `${i * 45}ms` }}
          />
        ))}
      </g>
    </svg>
  );
}
