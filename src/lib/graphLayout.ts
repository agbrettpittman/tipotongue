export type Point = { x: number; y: number };

/**
 * Which people and links to draw. With `members` (a circle), only those people and the links among
 * them, plus `me` when one of them links to you. Otherwise `me` and everyone linked, or everyone.
 */
export function pickSubgraph<E extends { a: string; b: string }>(
  me: string,
  people: string[],
  edges: E[],
  { showAll = false, members }: { showAll?: boolean; members?: Set<string> } = {},
): { ids: string[]; edges: E[] } {
  if (members) {
    const kept = edges.filter((e) => (e.a === me || members.has(e.a)) && (e.b === me || members.has(e.b)));
    const withMe = kept.some((e) => e.a === me || e.b === me);
    return { ids: [...(withMe ? [me] : []), ...people.filter((id) => members.has(id))], edges: kept };
  }
  const linked = new Set(edges.flatMap((e) => [e.a, e.b]));
  return { ids: [me, ...people.filter((id) => showAll || linked.has(id))], edges };
}

const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));

/** Fruchterman–Reingold on one connected group. `pinned` stays at (0, 0). */
function forceLayout(n: number, pairs: [number, number][], pinned: number | undefined, spacing: number, iterations: number) {
  const xs = new Float64Array(n);
  const ys = new Float64Array(n);
  let slot = 1;
  for (let i = 0; i < n; i++) {
    if (i === pinned) continue;
    const r = spacing * Math.sqrt(slot);
    xs[i] = r * Math.cos(slot * GOLDEN_ANGLE);
    ys[i] = r * Math.sin(slot * GOLDEN_ANGLE);
    slot++;
  }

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
  return { xs, ys };
}

/**
 * Lays out each connected group with a force-directed layout (linked nodes pull together, all nodes
 * push apart), then packs the groups in rows, biggest first, so separate groups and unlinked people
 * stay close instead of drifting apart. `center`'s group comes first and `center` sits at (0, 0).
 * Deterministic, so the web looks the same each time it opens.
 */
export function layoutGraph(
  ids: string[],
  edges: [string, string][],
  { center, spacing = 120, iterations = 300 }: { center?: string; spacing?: number; iterations?: number } = {},
): Map<string, Point> {
  const index = new Map(ids.map((id, i) => [id, i]));
  const parent = ids.map((_, i) => i);
  const root = (i: number): number => (parent[i] === i ? i : (parent[i] = root(parent[i])));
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
    parent[root(i)] = root(j);
  }

  const groups = new Map<number, number[]>();
  ids.forEach((_, i) => groups.set(root(i), [...(groups.get(root(i)) ?? []), i]));
  const centerIndex = center !== undefined ? index.get(center) : undefined;
  const ordered = [...groups.values()].sort((a, b) => {
    const ac = centerIndex !== undefined && a.includes(centerIndex);
    const bc = centerIndex !== undefined && b.includes(centerIndex);
    return ac !== bc ? (ac ? -1 : 1) : b.length - a.length || a[0] - b[0];
  });

  const placed = ordered.map((members) => {
    const local = new Map(members.map((m, i) => [m, i]));
    const localPairs = pairs.filter(([i]) => local.has(i)).map(([i, j]) => [local.get(i)!, local.get(j)!] as [number, number]);
    const pinned = centerIndex !== undefined ? local.get(centerIndex) : undefined;
    const { xs, ys } = forceLayout(members.length, localPairs, pinned, spacing, iterations);
    const minX = Math.min(...xs);
    const minY = Math.min(...ys);
    return { members, xs, ys, minX, minY, w: Math.max(...xs) - minX, h: Math.max(...ys) - minY };
  });

  const gap = spacing;
  const area = placed.reduce((sum, g) => sum + (g.w + gap) * (g.h + gap), 0);
  const rowWidth = Math.max(placed[0]?.w ?? 0, Math.sqrt(area) * 1.2);
  const out = new Array<Point>(ids.length);
  let x = 0;
  let y = 0;
  let rowHeight = 0;
  for (const g of placed) {
    if (x > 0 && x + g.w > rowWidth) {
      x = 0;
      y += rowHeight + gap;
      rowHeight = 0;
    }
    g.members.forEach((m, i) => (out[m] = { x: x + g.xs[i] - g.minX, y: y + g.ys[i] - g.minY }));
    x += g.w + gap;
    rowHeight = Math.max(rowHeight, g.h);
  }

  // Put `center` at the origin, or the middle of everything when there is no center.
  let shift: Point;
  if (centerIndex !== undefined) shift = out[centerIndex];
  else {
    const xsAll = out.map((p) => p.x);
    const ysAll = out.map((p) => p.y);
    shift = {
      x: (Math.min(...xsAll) + Math.max(...xsAll)) / 2,
      y: (Math.min(...ysAll) + Math.max(...ysAll)) / 2,
    };
  }
  return new Map(ids.map((id, i) => [id, { x: out[i].x - shift.x, y: out[i].y - shift.y }]));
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

export type View2D = { scale: number; x: number; y: number };
export type Rect = { minX: number; minY: number; maxX: number; maxY: number };

/**
 * Transform for a layer drawn at `drawn` (and placed `margin` up and left of the screen) that makes it
 * show `live` instead, so a pan or pinch moves the finished drawing rather than redrawing it.
 */
export function gestureTransform(drawn: View2D, live: View2D, margin: Point) {
  const scale = live.scale / drawn.scale;
  return {
    scale,
    translateX: live.x - drawn.x * scale + margin.x * (1 - scale),
    translateY: live.y - drawn.y * scale + margin.y * (1 - scale),
  };
}

/** The part of the graph, in its own coordinates, that a `width`×`height` view plus `margin` shows. */
export function visibleRect(view: View2D, width: number, height: number, margin: Point): Rect {
  return {
    minX: (-margin.x - view.x) / view.scale,
    minY: (-margin.y - view.y) / view.scale,
    maxX: (width + margin.x - view.x) / view.scale,
    maxY: (height + margin.y - view.y) / view.scale,
  };
}

/** Whether something spanning `a` to `b`, padded by `pad`, may touch `rect` (box test, so it errs toward yes). */
export function touchesRect(rect: Rect, a: Point, b: Point, pad = 0): boolean {
  return (
    Math.max(a.x, b.x) + pad >= rect.minX &&
    Math.min(a.x, b.x) - pad <= rect.maxX &&
    Math.max(a.y, b.y) + pad >= rect.minY &&
    Math.min(a.y, b.y) - pad <= rect.maxY
  );
}

/**
 * Whether a drawing made at `drawn` (with `margin` drawn past each screen edge) needs redrawing to
 * show `view` well: after a zoom, to stay sharp, or when part of the graph (`bounds`) within half a
 * margin of the screen wasn't drawn, so the next pan doesn't uncover blank space.
 */
export function needsRedraw(drawn: View2D, view: View2D, width: number, height: number, margin: Point, bounds: Rect): boolean {
  if (Math.abs(view.scale / drawn.scale - 1) > 0.001) return true;
  const want = visibleRect(view, width, height, { x: margin.x / 2, y: margin.y / 2 });
  const have = visibleRect(drawn, width, height, margin);
  const minX = Math.max(want.minX, bounds.minX);
  const maxX = Math.min(want.maxX, bounds.maxX);
  const minY = Math.max(want.minY, bounds.minY);
  const maxY = Math.min(want.maxY, bounds.maxY);
  if (minX > maxX || minY > maxY) return false;
  return minX < have.minX || maxX > have.maxX || minY < have.minY || maxY > have.maxY;
}
