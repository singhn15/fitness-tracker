import { projectPath } from "@/lib/route";

/** The outline of a route. No map tiles, so no location is sent to a map service. */
export function RouteShape({ path, size = 200, className = "" }: { path: [number, number][]; size?: number; className?: string }) {
  const points = projectPath(path, size, 12);
  if (!points.length) return null;
  const [start, end] = [points[0], points[points.length - 1]];
  const stroke = size < 100 ? 2 : 3;
  return (
    <svg viewBox={`0 0 ${size} ${size}`} className={className} role="img" aria-label="Route outline">
      <polyline points={points.map((p) => p.join(",")).join(" ")} fill="none" stroke="var(--color-blue)"
        strokeWidth={stroke} strokeLinejoin="round" strokeLinecap="round" />
      {size >= 100 && (
        <>
          <circle cx={end[0]} cy={end[1]} r={5} fill="var(--color-card)" stroke="var(--color-ink)" strokeWidth={2} />
          <circle cx={start[0]} cy={start[1]} r={5} fill="var(--color-ink)" stroke="var(--color-card)" strokeWidth={2} />
        </>
      )}
    </svg>
  );
}
