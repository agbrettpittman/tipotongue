export type Point = { x: number; y: number };

const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));

/**
 * Force-directed layout (Fruchterman–Reingold): linked nodes pull together, all nodes push apart,
 * and a weak pull toward the middle keeps separate groups nearby. `center` stays at (0, 0).
 * Deterministic, so the web looks the same each time it opens.
 */
export function layoutGraph(
  ids: string[],
  edges: [string, string][],
  { center, spacing = 120, iterations = 300 }: { center?: string; spacing?: number; iterations?: number } = {},
): Map<string, Point> {
  const n = ids.length;
  const index = new Map(ids.map((id, i) => [id, i]));
  const xs = new Float64Array(n);
  const ys = new Float64Array(n);
  let slot = 1;
  ids.forEach((id, i) => {
    if (id === center) return;
    const r = spacing * Math.sqrt(slot);
    xs[i] = r * Math.cos(slot * GOLDEN_ANGLE);
    ys[i] = r * Math.sin(slot * GOLDEN_ANGLE);
    slot++;
  });

  const links = new Set<string>();
  const pairs: [number, number][] = [];
  for (const [a, b] of edges) {
    const i = index.get(a);
    const j = index.get(b);
    if (i === undefined || j === undefined || i === j) continue;
    const key = i < j ? `${i}:${j}` : `${j}:${i}`;
    if (links.has(key)) continue;
    links.add(key);
    pairs.push([i, j]);
  }

  const pinned = center !== undefined ? index.get(center) : undefined;
  const k = spacing;
  const dx = new Float64Array(n);
  const dy = new Float64Array(n);
  let temperature = spacing * 2;
  const cooling = temperature / (iterations + 1);

  for (let step = 0; step < iterations; step++) {
    dx.fill(0);
    dy.fill(0);
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        let vx = xs[i] - xs[j];
        let vy = ys[i] - ys[j];
        let d2 = vx * vx + vy * vy;
        if (d2 < 0.01) {
          // Coincident nodes: nudge apart in a fixed direction.
          vx = 0.1 * (i - j);
          vy = 0.1;
          d2 = vx * vx + vy * vy;
        }
        const f = (k * k) / d2;
        dx[i] += vx * f;
        dy[i] += vy * f;
        dx[j] -= vx * f;
        dy[j] -= vy * f;
      }
    }
    for (const [i, j] of pairs) {
      const vx = xs[i] - xs[j];
      const vy = ys[i] - ys[j];
      const d = Math.sqrt(vx * vx + vy * vy) || 0.01;
      const f = d / k;
      dx[i] -= vx * f;
      dy[i] -= vy * f;
      dx[j] += vx * f;
      dy[j] += vy * f;
    }
    for (let i = 0; i < n; i++) {
      if (i === pinned) continue;
      dx[i] -= xs[i] * 0.05;
      dy[i] -= ys[i] * 0.05;
      const len = Math.sqrt(dx[i] * dx[i] + dy[i] * dy[i]);
      if (len === 0) continue;
      const move = Math.min(len, temperature);
      xs[i] += (dx[i] / len) * move;
      ys[i] += (dy[i] / len) * move;
    }
    temperature = Math.max(temperature - cooling, 1);
  }

  return new Map(ids.map((id, i) => [id, { x: xs[i], y: ys[i] }]));
}

/** Scale and offset that fit `points` (each drawn with `radius`) into a `width`×`height` view. */
export function fitView(points: Point[], width: number, height: number, radius: number, maxScale = 1.5) {
  if (points.length === 0 || width <= 0 || height <= 0) return { scale: 1, x: width / 2, y: height / 2 };
  const minX = Math.min(...points.map((p) => p.x)) - radius;
  const maxX = Math.max(...points.map((p) => p.x)) + radius;
  const minY = Math.min(...points.map((p) => p.y)) - radius;
  const maxY = Math.max(...points.map((p) => p.y)) + radius;
  const scale = Math.min(maxScale, width / (maxX - minX), height / (maxY - minY));
  return {
    scale,
    x: width / 2 - ((minX + maxX) / 2) * scale,
    y: height / 2 - ((minY + maxY) / 2) * scale,
  };
}
