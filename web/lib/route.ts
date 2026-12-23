/** Fit latitude/longitude points into a square, north up, keeping proportions. */
export function projectPath(path: [number, number][], size: number, pad: number): [number, number][] {
  if (path.length < 2) return [];
  const shrink = Math.cos((path[0][0] * Math.PI) / 180);
  const xs = path.map((p) => p[1] * shrink);
  const ys = path.map((p) => -p[0]);
  const [left, top] = [Math.min(...xs), Math.min(...ys)];
  const [width, height] = [Math.max(...xs) - left, Math.max(...ys) - top];
  const scale = (size - 2 * pad) / (Math.max(width, height) || 1);
  const round = (n: number) => Math.round(n * 10) / 10;
  return xs.map((x, i) => [
    round((size - width * scale) / 2 + (x - left) * scale),
    round((size - height * scale) / 2 + (ys[i] - top) * scale),
  ]);
}
