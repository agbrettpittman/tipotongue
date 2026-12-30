import { arrangePieces } from './arrangePieces';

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

/** Everyone linked to `start`, directly or through others, `start` included. */
export function connectedTo(start: string, edges: { a: string; b: string }[]): Set<string> {
  const next = new Map<string, string[]>();
  for (const { a, b } of edges) {
    next.set(a, [...(next.get(a) ?? []), b]);
    next.set(b, [...(next.get(b) ?? []), a]);
  }
  const seen = new Set([start]);
  // A Set visits items added while it is being iterated.
  for (const id of seen) for (const other of next.get(id) ?? []) seen.add(other);
  return seen;
}

/** Nodes placed relative to the block's top left corner. */
type Block = { members: number[]; xs: ArrayLike<number>; ys: ArrayLike<number>; w: number; h: number };

/** Packs blocks into one, in rows, in the order given. */
function packBlocks(blocks: Block[], gap: number): Block {
  const area = blocks.reduce((sum, b) => sum + (b.w + gap) * (b.h + gap), 0);
  const rowWidth = Math.max(blocks[0]?.w ?? 0, Math.sqrt(area) * 1.2);
  const out = { members: [] as number[], xs: [] as number[], ys: [] as number[], w: 0, h: 0 };
  let x = 0;
  let y = 0;
  let rowHeight = 0;
  for (const b of blocks) {
    if (x > 0 && x + b.w > rowWidth) {
      x = 0;
      y += rowHeight + gap;
      rowHeight = 0;
    }
    b.members.forEach((m, i) => {
      out.members.push(m);
      out.xs.push(x + b.xs[i]);
      out.ys.push(y + b.ys[i]);
    });
    out.w = Math.max(out.w, x + b.w);
    out.h = Math.max(out.h, y + b.h);
    x += b.w + gap;
    rowHeight = Math.max(rowHeight, b.h);
  }
  return out;
}

// Room around a named group's nodes for their names and the group's title.
const BOX_PAD = { x: 60, top: 64, bottom: 60 };
const BOX_GAP = 24;

/**
 * Lays out each connected group with a force-directed layout (linked nodes pull together, all nodes
 * push apart), then packs the groups in rows, biggest first, so separate groups and unlinked people
 * stay close instead of drifting apart. `center`'s group comes first and `center` sits at (0, 0).
 * People in `groupOf` are kept together by its value instead, even when linked to someone elsewhere;
 * then the groups are arranged around `center`'s to keep the links between them short, with unlinked
 * people below.
 * Deterministic, so the web looks the same each time it opens.
 */
export function layoutGraph(
  ids: string[],
  edges: [string, string][],
  {
    center,
    spacing = 120,
    iterations = 300,
    groupOf = new Map(),
  }: { center?: string; spacing?: number; iterations?: number; groupOf?: Map<string, string> } = {},
): Map<string, Point> {
  const index = new Map(ids.map((id, i) => [id, i]));
  const parent = ids.map((_, i) => i);
  const root = (i: number): number => (parent[i] === i ? i : (parent[i] = root(parent[i])));
  const links = new Set<string>();
  const pairs: [number, number][] = [];
  const between: [number, number][] = [];
  for (const [a, b] of edges) {
    const i = index.get(a);
    const j = index.get(b);
    if (i === undefined || j === undefined || i === j) continue;
    const key = i < j ? `${i}:${j}` : `${j}:${i}`;
    if (links.has(key)) continue;
    links.add(key);
    // A link between two groups doesn't merge them, only brings them near each other.
    if (groupOf.get(a) !== groupOf.get(b)) {
      between.push([i, j]);
      continue;
    }
    pairs.push([i, j]);
    parent[root(i)] = root(j);
  }

  const connected = new Map<number, number[]>();
  ids.forEach((_, i) => connected.set(root(i), [...(connected.get(root(i)) ?? []), i]));
  const centerIndex = center !== undefined ? index.get(center) : undefined;
  const ordered = [...connected.values()].sort((a, b) => {
    const ac = centerIndex !== undefined && a.includes(centerIndex);
    const bc = centerIndex !== undefined && b.includes(centerIndex);
    return ac !== bc ? (ac ? -1 : 1) : b.length - a.length || a[0] - b[0];
  });

  const place = (members: number[]): Block => {
    const local = new Map(members.map((m, i) => [m, i]));
    const localPairs = pairs.filter(([i]) => local.has(i)).map(([i, j]) => [local.get(i)!, local.get(j)!] as [number, number]);
    const pinned = centerIndex !== undefined ? local.get(centerIndex) : undefined;
    const { xs, ys } = forceLayout(members.length, localPairs, pinned, spacing, iterations);
    const minX = Math.min(...xs);
    const minY = Math.min(...ys);
    return {
      members,
      xs: xs.map((v) => v - minX),
      ys: ys.map((v) => v - minY),
      w: Math.max(...xs) - minX,
      h: Math.max(...ys) - minY,
    };
  };

  const loose: Block[] = [];
  const named = new Map<string, Block[]>();
  for (const members of ordered) {
    const group = groupOf.get(ids[members[0]]);
    if (group === undefined) loose.push(place(members));
    else named.set(group, [...(named.get(group) ?? []), place(members)]);
  }

  const out = new Array<Point>(ids.length);
  if (named.size === 0) {
    const all = packBlocks(loose, spacing);
    all.members.forEach((m, i) => (out[m] = { x: all.xs[i], y: all.ys[i] }));
  } else {
    const first = centerIndex !== undefined && !groupOf.has(center!) ? loose.splice(0, 1) : [];
    const boxes = [...named.values()]
      .map((blocks) => {
        const b = packBlocks(blocks, spacing);
        // Narrow groups get extra width so their title fits; see groupBoxes.
        const w = Math.max(b.w, spacing);
        return { ...b, xs: Array.from(b.xs, (v) => v + (w - b.w) / 2), w };
      })
      .sort((a, b) => b.members.length - a.members.length || a.members[0] - b.members[0]);
    const reaching = new Set(between.flat());
    const linked = loose.filter((b) => b.members.some((m) => reaching.has(m)));
    const alone = loose.filter((b) => !linked.includes(b));
    // Pad every block like a box, so a box never covers its neighbors.
    const pieces = [...first, ...boxes, ...linked].map((b) => ({
      nodes: new Map(b.members.map((m, i) => [m, { x: b.xs[i] + BOX_PAD.x, y: b.ys[i] + BOX_PAD.top }])),
      w: b.w + BOX_PAD.x * 2,
      h: b.h + BOX_PAD.top + BOX_PAD.bottom,
      pad: BOX_PAD,
    }));
    arrangePieces(pieces, between, BOX_GAP, first.length > 0).forEach((p, m) => (out[m] = p));
    if (alone.length) {
      const rest = packBlocks(alone, spacing);
      const placed = out.filter(Boolean);
      const xs = placed.map((p) => p.x);
      const left = (Math.min(...xs) + Math.max(...xs) - rest.w) / 2;
      const top = Math.max(...placed.map((p) => p.y)) + BOX_PAD.bottom + BOX_GAP + BOX_PAD.top;
      rest.members.forEach((m, i) => (out[m] = { x: left + rest.xs[i], y: top + rest.ys[i] }));
    }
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

/** The area each of `groupOf`'s groups takes up in a layout made with the same `spacing`, title included. */
export function groupBoxes(points: Map<string, Point>, groupOf: Map<string, string>, spacing: number): Map<string, Rect> {
  const members = new Map<string, Point[]>();
  for (const [id, group] of groupOf) {
    const p = points.get(id);
    if (p) members.set(group, [...(members.get(group) ?? []), p]);
  }
  return new Map(
    [...members].map(([group, pts]) => {
      const xs = pts.map((p) => p.x);
      const ys = pts.map((p) => p.y);
      const middle = (Math.min(...xs) + Math.max(...xs)) / 2;
      const half = Math.max(Math.max(...xs) - Math.min(...xs), spacing) / 2 + BOX_PAD.x;
      return [
        group,
        {
          minX: middle - half,
          maxX: middle + half,
          minY: Math.min(...ys) - BOX_PAD.top,
          maxY: Math.max(...ys) + BOX_PAD.bottom,
        },
      ];
    }),
  );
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
