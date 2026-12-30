import type { Point, Rect } from './graphLayout';

/** Something placed as a whole. `nodes` are relative to its top left corner. */
export type Piece = { w: number; h: number; nodes: Map<number, Point>; pad: { x: number; top: number; bottom: number } };
type Spot = { x: number; y: number; flipX: boolean; flipY: boolean };

// What each unit of overall size, and of distance from the middle, costs next to a unit of line. Phones are taller than wide.
const SPRAWL_X = 1.5;
const SPRAWL_Y = 1;
const DRIFT = 0.1;
// What a line cutting across somebody else's piece costs, as if it were this much longer.
const CROSSING = 600;
// The same for a line running over somebody at either end's piece, which looks like a link to them.
const OVER_PERSON = 300;
const PERSON_RADIUS = 30;
const PASSES = 6;
// Spots looked at before settling for what's there, so a huge web still opens quickly.
const MAX_TRIES = 20000;

/** Whether the line from `p` to `q` passes through the inside of `r`. */
export function crossesRect(p: Point, q: Point, r: Rect): boolean {
  let from = 0;
  let to = 1;
  for (const [start, delta, min, max] of [
    [p.x, q.x - p.x, r.minX, r.maxX],
    [p.y, q.y - p.y, r.minY, r.maxY],
  ]) {
    if (delta === 0) {
      if (start <= min || start >= max) return false;
      continue;
    }
    const a = (min - start) / delta;
    const b = (max - start) / delta;
    from = Math.max(from, Math.min(a, b));
    to = Math.min(to, Math.max(a, b));
  }
  return from < to;
}

/** Whether the line from `p` to `q` passes within `radius` of `c`. */
export function passesNear(p: Point, q: Point, c: Point, radius: number): boolean {
  const dx = q.x - p.x;
  const dy = q.y - p.y;
  const along = Math.max(0, Math.min(1, ((c.x - p.x) * dx + (c.y - p.y) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(p.x + along * dx - c.x, p.y + along * dy - c.y) < radius;
}

/**
 * Finds a place for each piece so that `links` between pieces are short and cross few other pieces and people,
 * without spreading out more than needed. Pieces never overlap and stay `gap` apart. The best
 * arrangement is out of reach (there are too many), so this places pieces one at a time where they
 * cost least, the ones with most links first, then keeps moving single pieces while that helps.
 * The first piece stays put when `fixFirst`. Returns where every node ends up.
 */
export function arrangePieces(pieces: Piece[], links: [number, number][], gap: number, fixFirst: boolean): Map<number, Point> {
  const pieceOf = new Map<number, number>();
  pieces.forEach((p, i) => p.nodes.forEach((_, node) => pieceOf.set(node, i)));
  const linksOf: { own: number; other: number }[][] = pieces.map(() => []);
  for (const [a, b] of links) {
    linksOf[pieceOf.get(a)!].push({ own: a, other: b });
    linksOf[pieceOf.get(b)!].push({ own: b, other: a });
  }

  const spots = new Array<Spot | undefined>(pieces.length).fill(undefined);
  const rects = new Array<Rect | undefined>(pieces.length).fill(undefined);
  const at = new Map<number, Point>();
  let tries = 0;

  const nodeAt = (i: number, node: number, s: Spot): Point => {
    const { w, h, nodes, pad } = pieces[i];
    const p = nodes.get(node)!;
    return {
      x: s.x + (s.flipX ? w - p.x : p.x),
      // The title stays on top, so only the area between the pads is mirrored.
      y: s.y + (s.flipY ? h - pad.bottom + pad.top - p.y : p.y),
    };
  };
  const put = (i: number, s: Spot) => {
    spots[i] = s;
    rects[i] = { minX: s.x, minY: s.y, maxX: s.x + pieces[i].w, maxY: s.y + pieces[i].h };
    for (const node of pieces[i].nodes.keys()) at.set(node, nodeAt(i, node, s));
  };
  const lift = (i: number) => {
    spots[i] = rects[i] = undefined;
    for (const node of pieces[i].nodes.keys()) at.delete(node);
  };

  /** The cheapest free spot for a piece that isn't placed, next to one that is. */
  const bestSpot = (i: number): Spot => {
    const { w, h } = pieces[i];
    const placed = rects.filter((r) => r !== undefined);
    const mine = linksOf[i].flatMap(({ own, other }) => {
      const p = at.get(other);
      return p ? [{ own, other, p, piece: pieceOf.get(other)! }] : [];
    });
    const others = links.flatMap(([a, b]) => {
      const p = at.get(a);
      const q = at.get(b);
      return p && q ? [{ p, q }] : [];
    });
    const all = {
      minX: Math.min(...placed.map((r) => r.minX)),
      minY: Math.min(...placed.map((r) => r.minY)),
      maxX: Math.max(...placed.map((r) => r.maxX)),
      maxY: Math.max(...placed.map((r) => r.maxY)),
    };
    const middle = { x: (placed[0].minX + placed[0].maxX) / 2, y: (placed[0].minY + placed[0].maxY) / 2 };
    // Each way to mirror the piece, with where that puts its linked people.
    const mirrored = (mine.length ? [false, true] : [false]).flatMap((flipX, _, flips) =>
      flips.map((flipY) => ({ flipX, flipY, ends: mine.map(({ own }) => nodeAt(i, own, { x: 0, y: 0, flipX, flipY })) })),
    );

    let best: { spot: Spot; cost: number } | undefined;
    const consider = (x: number, y: number) => {
      tries++;
      const r = { minX: x, minY: y, maxX: x + w, maxY: y + h };
      // Cheapest checks first: most spots are ruled out before the costly ones.
      const base =
        SPRAWL_X * (Math.max(all.maxX, r.maxX) - Math.min(all.minX, r.minX)) +
        SPRAWL_Y * (Math.max(all.maxY, r.maxY) - Math.min(all.minY, r.minY)) +
        DRIFT * Math.hypot(x + w / 2 - middle.x, y + h / 2 - middle.y);
      if (best && base >= best.cost) return;
      const options = mirrored
        .map((m) => {
          let cost = base;
          for (let k = 0; k < mine.length; k++) cost += Math.hypot(x + m.ends[k].x - mine[k].p.x, y + m.ends[k].y - mine[k].p.y);
          return { ...m, cost };
        })
        .filter((m) => !best || m.cost < best.cost - 0.01);
      if (!options.length) return;
      const near = gap - 0.01;
      if (placed.some((o) => r.minX < o.maxX + near && r.maxX > o.minX - near && r.minY < o.maxY + near && r.maxY > o.minY - near)) return;
      const through = CROSSING * others.filter(({ p, q }) => crossesRect(p, q, r)).length;
      for (const { flipX, flipY, ends, cost: length } of options) {
        let cost = length + through;
        for (let k = 0; k < mine.length && !(best && cost >= best.cost - 0.01); k++) {
          const from = { x: x + ends[k].x, y: y + ends[k].y };
          rects.forEach((o, j) => {
            if (o && j !== mine[k].piece && crossesRect(from, mine[k].p, o)) cost += CROSSING;
          });
          for (const node of pieces[mine[k].piece].nodes.keys()) {
            if (node !== mine[k].other && passesNear(from, mine[k].p, at.get(node)!, PERSON_RADIUS)) cost += OVER_PERSON;
          }
          for (const node of pieces[i].nodes.keys()) {
            if (node !== mine[k].own && passesNear(from, mine[k].p, nodeAt(i, node, { x, y, flipX, flipY }), PERSON_RADIUS)) cost += OVER_PERSON;
          }
        }
        if (!best || cost < best.cost - 0.01) best = { spot: { x, y, flipX, flipY }, cost };
      }
    };

    // Only spots touching a placed piece: lined up with it, squeezed against a neighbor, or level with a linked person.
    const along = (start: number, end: number, size: number, near: number[]) => {
      const lowest = start - size;
      return new Set([start, end - size, (start + end - size) / 2, ...near].map((v) => Math.min(end, Math.max(lowest, v))));
    };
    const nearX = [...placed.flatMap((r) => [r.maxX + gap, r.minX - gap - w]), ...mine.map(({ p }) => p.x - w / 2)];
    const nearY = [...placed.flatMap((r) => [r.maxY + gap, r.minY - gap - h]), ...mine.map(({ p }) => p.y - h / 2)];
    for (const r of placed) {
      for (const y of along(r.minY, r.maxY, h, nearY)) {
        consider(r.maxX + gap, y);
        consider(r.minX - gap - w, y);
      }
      for (const x of along(r.minX, r.maxX, w, nearX)) {
        consider(x, r.maxY + gap);
        consider(x, r.minY - gap - h);
      }
    }
    return best!.spot;
  };

  const size = (i: number) => pieces[i].w * pieces[i].h;
  const waiting = new Set(pieces.keys());
  const next = () => {
    const rank = [...waiting].map((i) => ({ i, placed: linksOf[i].filter(({ other }) => at.has(other)).length }));
    rank.sort((a, b) => b.placed - a.placed || linksOf[b.i].length - linksOf[a.i].length || size(b.i) - size(a.i) || a.i - b.i);
    return rank[0].i;
  };
  const start = { x: 0, y: 0, flipX: false, flipY: false };
  if (pieces.length) {
    const first = fixFirst ? 0 : next();
    put(first, start);
    waiting.delete(first);
  }
  while (waiting.size) {
    const i = next();
    put(i, bestSpot(i));
    waiting.delete(i);
  }

  for (let pass = 0; pass < PASSES && pieces.length > 2; pass++) {
    let moved = false;
    for (let i = fixFirst ? 1 : 0; i < pieces.length && tries < MAX_TRIES; i++) {
      const old = spots[i]!;
      lift(i);
      const spot = bestSpot(i);
      moved ||= spot.x !== old.x || spot.y !== old.y || spot.flipX !== old.flipX || spot.flipY !== old.flipY;
      put(i, spot);
    }
    if (!moved) break;
  }
  return at;
}
