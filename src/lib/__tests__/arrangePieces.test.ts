import { arrangePieces, crossesRect, passesNear, type Piece } from '../arrangePieces';
import { groupBoxes, layoutGraph, touchesRect } from '../graphLayout';

const pad = { x: 10, top: 20, bottom: 10 };
const piece = (w: number, h: number, nodes: Record<number, [number, number]>): Piece => ({
  w,
  h,
  pad,
  nodes: new Map(Object.entries(nodes).map(([id, [x, y]]) => [Number(id), { x, y }])),
});
const dist = (p: { x: number; y: number }, q: { x: number; y: number }) => Math.hypot(p.x - q.x, p.y - q.y);

test('crossesRect only counts lines through the inside', () => {
  const r = { minX: 0, minY: 0, maxX: 10, maxY: 10 };
  expect(crossesRect({ x: -5, y: 5 }, { x: 15, y: 5 }, r)).toBe(true);
  expect(crossesRect({ x: -5, y: 5 }, { x: -1, y: 5 }, r)).toBe(false);
  expect(crossesRect({ x: -5, y: 10 }, { x: 15, y: 10 }, r)).toBe(false);
  expect(crossesRect({ x: -5, y: 8 }, { x: 3, y: 16 }, r)).toBe(false);
});

test('mirrors a piece so its linked person faces the other end, keeping room for the title', () => {
  const at = arrangePieces([piece(100, 100, { 0: [50, 50] }), piece(400, 100, { 1: [20, 30], 2: [380, 80] })], [[0, 2]], 10, true);
  expect(at.get(0)).toEqual({ x: 50, y: 50 });
  expect(dist(at.get(0)!, at.get(2)!)).toBeLessThan(dist(at.get(0)!, at.get(1)!));
  expect(dist(at.get(0)!, at.get(2)!)).toBeLessThan(130);
});

test('a line into a piece goes around the people in its way', () => {
  // 1 stands between the left edge and 2, and 3 mirrors it on the right.
  const at = arrangePieces([piece(300, 200, { 1: [60, 100], 2: [150, 100], 3: [240, 100] }), piece(60, 60, { 0: [30, 30] })], [[0, 2]], 10, true);
  for (const other of [1, 3]) expect(passesNear(at.get(0)!, at.get(2)!, at.get(other)!, 30)).toBe(false);
});

test('no pieces and one piece are fine', () => {
  expect(arrangePieces([], [], 10, false).size).toBe(0);
  expect(arrangePieces([piece(50, 50, { 0: [25, 25] })], [], 10, false).get(0)).toEqual({ x: 25, y: 25 });
});

// You with a big family, six circles, and people in no circle who know someone in one.
const ids = ['me', ...Array.from({ length: 25 }, (_, i) => `f${i}`)];
const edges: [string, string][] = ids.slice(1).map((id, i) => [i < 5 ? 'me' : `f${i % 5}`, id]);
const groupOf = new Map<string, string>();
for (let g = 0; g < 6; g++) {
  for (let i = 0; i < 4 + g * 2; i++) {
    ids.push(`g${g}-${i}`);
    groupOf.set(`g${g}-${i}`, `g${g}`);
    if (i % 3) edges.push([`g${g}-${i - 1}`, `g${g}-${i}`]);
  }
}
ids.push('rico', 'ev', 'casey', 'stranger');
const between: [string, string][] = [['rico', 'g0-1'], ['casey', 'g5-2'], ['g0-0', 'g4-3'], ['g1-2', 'g3-0']];
edges.push(['rico', 'ev'], ...between);
const options = { center: 'me', spacing: 110, groupOf };

test('linked groups, and linked people in no circle, sit near each other', () => {
  const points = layoutGraph(ids, edges, options);
  const boxes = groupBoxes(points, groupOf, 110);

  expect(points.get('me')).toEqual({ x: 0, y: 0 });
  for (const [a, b] of between) expect(dist(points.get(a)!, points.get(b)!)).toBeLessThan(900);
  for (const [a, b] of between) {
    for (const [group, box] of boxes) {
      if (group !== groupOf.get(a) && group !== groupOf.get(b)) expect(crossesRect(points.get(a)!, points.get(b)!, box)).toBe(false);
    }
  }
  for (const [group, box] of boxes) {
    expect(ids.filter((id) => touchesRect(box, points.get(id)!, points.get(id)!))).toEqual(ids.filter((id) => groupOf.get(id) === group));
    for (const [other, b] of boxes) {
      if (other !== group) expect(touchesRect(box, { x: b.minX, y: b.minY }, { x: b.maxX, y: b.maxY })).toBe(false);
    }
  }
});

test('unlinked people go below everyone else', () => {
  const points = layoutGraph(ids, edges, options);
  const lowest = Math.max(...ids.filter((id) => id !== 'stranger').map((id) => points.get(id)!.y));
  expect(points.get('stranger')!.y).toBeGreaterThan(lowest);
});

test('gives the same arrangement every time', () => {
  expect(layoutGraph(ids, edges, options)).toEqual(layoutGraph(ids, edges, options));
});
