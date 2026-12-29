import { connectedTo, fitView, gestureTransform, groupBoxes, layoutGraph, needsRedraw, pickSubgraph, touchesRect, visibleRect } from '../graphLayout';

const dist = (p: { x: number; y: number }, q: { x: number; y: number }) => Math.hypot(p.x - q.x, p.y - q.y);

test('keeps the center fixed, spreads nodes out, and pulls linked ones together', () => {
  const ids = ['me', 'josh', 'ana', 'ben', 'cal', 'loner'];
  const edges: [string, string][] = [
    ['me', 'josh'],
    ['josh', 'ana'],
    ['josh', 'ben'],
    ['josh', 'cal'],
    ['ana', 'ben'],
  ];
  const pos = layoutGraph(ids, edges, { center: 'me', spacing: 100 });

  expect(pos.get('me')).toEqual({ x: 0, y: 0 });
  for (const p of pos.values()) {
    expect(Number.isFinite(p.x) && Number.isFinite(p.y)).toBe(true);
  }
  for (let i = 0; i < ids.length; i++) {
    for (let j = i + 1; j < ids.length; j++) {
      expect(dist(pos.get(ids[i])!, pos.get(ids[j])!)).toBeGreaterThan(30);
    }
  }
  expect(dist(pos.get('josh')!, pos.get('ana')!)).toBeLessThan(dist(pos.get('loner')!, pos.get('ana')!));
});

test('is deterministic and ignores unknown, self and repeated edges', () => {
  const ids = ['a', 'b', 'c'];
  const one = layoutGraph(ids, [['a', 'b'], ['b', 'a'], ['a', 'a'], ['a', 'zzz']], { center: 'a' });
  const two = layoutGraph(ids, [['a', 'b']], { center: 'a' });
  expect([...one.values()]).toEqual([...two.values()]);
});

test('fitView centers the points inside the view', () => {
  const v = fitView([{ x: -300, y: 0 }, { x: 300, y: 50 }], 400, 800, 10);
  expect(v.scale).toBeCloseTo(400 / 620);
  expect(v.x + 0 * v.scale).toBeCloseTo(200);
  expect(v.y + 25 * v.scale).toBeCloseTo(400);
  expect(fitView([{ x: 0, y: 0 }], 400, 800, 10).scale).toBe(1.5);
});

test('a circle shows its members, the links among them, and you only when linked', () => {
  const edges = [
    { a: 'me', b: 'liam' },
    { a: 'liam', b: 'ava' },
    { a: 'ava', b: 'cole' },
    { a: 'me', b: 'zed' },
  ];
  const people = ['liam', 'ava', 'cole', 'zed', 'maya'];
  const gym = pickSubgraph('me', people, edges, { members: new Set(['ava', 'cole', 'maya']) });
  expect(gym.ids).toEqual(['ava', 'cole', 'maya']);
  expect(gym.edges).toEqual([{ a: 'ava', b: 'cole' }]);
  const family = pickSubgraph('me', people, edges, { members: new Set(['liam', 'ava']) });
  expect(family.ids).toEqual(['me', 'liam', 'ava']);
  expect(family.edges).toHaveLength(2);
});

test('without a circle, you plus everyone linked, or everyone', () => {
  const edges = [{ a: 'me', b: 'liam' }];
  expect(pickSubgraph('me', ['liam', 'maya'], edges).ids).toEqual(['me', 'liam']);
  expect(pickSubgraph('me', ['liam', 'maya'], edges, { showAll: true }).ids).toEqual(['me', 'liam', 'maya']);
});

test('people with no links stay near everyone else', () => {
  const points = layoutGraph(['cole', 'zed', 'maya', 'ava'], [['cole', 'zed']], { spacing: 110 });
  const far = Math.max(...[...points.values()].map((p) => Math.hypot(p.x, p.y)));
  expect(far).toBeLessThan(110 * 3);
});

test('gestureTransform moves the drawn layer to where the live view would draw it', () => {
  const drawn = { scale: 1.5, x: 40, y: -20 };
  const live = { scale: 0.75, x: 100, y: 60 };
  const margin = { x: 200, y: 300 };
  const t = gestureTransform(drawn, live, margin);
  for (const w of [{ x: 0, y: 0 }, { x: 120, y: -80 }]) {
    // Layer-local position of w (the layer's top-left sits at -margin), transformed about that corner.
    const lx = drawn.x + w.x * drawn.scale + margin.x;
    const ly = drawn.y + w.y * drawn.scale + margin.y;
    expect(t.translateX + lx * t.scale - margin.x).toBeCloseTo(live.x + w.x * live.scale);
    expect(t.translateY + ly * t.scale - margin.y).toBeCloseTo(live.y + w.y * live.scale);
  }
  expect(gestureTransform(drawn, drawn, margin)).toEqual({ scale: 1, translateX: 0, translateY: 0 });
});

test('visibleRect and touchesRect keep what is on screen and skip what is far off', () => {
  const rect = visibleRect({ scale: 2, x: 100, y: 20 }, 400, 800, { x: 100, y: 0 });
  expect(rect).toEqual({ minX: -100, minY: -10, maxX: 200, maxY: 390 });
  expect(touchesRect(rect, { x: 0, y: 0 }, { x: 0, y: 0 })).toBe(true);
  expect(touchesRect(rect, { x: 500, y: 50 }, { x: 600, y: 50 })).toBe(false);
  expect(touchesRect(rect, { x: 225, y: 50 }, { x: 225, y: 50 }, 30)).toBe(true);
  // A line crossing the view with both ends off screen still counts.
  expect(touchesRect(rect, { x: -500, y: 200 }, { x: 500, y: 200 })).toBe(true);
});

test('needsRedraw after a zoom or when a pan brings undrawn parts of the graph near the screen', () => {
  const drawn = { scale: 1, x: 0, y: 0 };
  const margin = { x: 100, y: 200 };
  const big = { minX: -5000, minY: -5000, maxX: 5000, maxY: 5000 };
  const check = (view: { scale: number; x: number; y: number }, bounds = big) =>
    needsRedraw(drawn, view, 400, 800, margin, bounds);
  expect(check({ scale: 1, x: 40, y: -90 })).toBe(false);
  expect(check({ scale: 1, x: 60, y: 0 })).toBe(true);
  expect(check({ scale: 1, x: 0, y: 110 })).toBe(true);
  expect(check({ scale: 1.1, x: 0, y: 0 })).toBe(true);
  // Everything in the graph is already drawn, so even a long pan keeps the drawing.
  expect(check({ scale: 1, x: 300, y: 500 }, { minX: 50, minY: 50, maxX: 350, maxY: 700 })).toBe(false);
});

test('connectedTo follows links through other people', () => {
  const edges = [{ a: 'me', b: 'liam' }, { a: 'ava', b: 'liam' }, { a: 'cole', b: 'zed' }];
  expect([...connectedTo('me', edges)].sort()).toEqual(['ava', 'liam', 'me']);
});

test('groups sit in separate boxes that hold only their own people', () => {
  const gym = Array.from({ length: 12 }, (_, i) => `g${i}`);
  const work = ['w0', 'w1'];
  const groupOf = new Map([...gym.map((id) => [id, 'gym'] as const), ...work.map((id) => [id, 'work'] as const), ['solo', 'club'] as const]);
  const ids = ['me', 'liam', 'stray', ...gym, ...work, 'solo'];
  // g0 and w0 know each other but stay in their own groups.
  const points = layoutGraph(ids, [['me', 'liam'], ['g0', 'g1'], ['g0', 'w0']], { center: 'me', spacing: 110, groupOf });
  const boxes = groupBoxes(points, groupOf, 110);

  expect(points.get('me')).toEqual({ x: 0, y: 0 });
  expect([...boxes.keys()].sort()).toEqual(['club', 'gym', 'work']);
  for (const [group, box] of boxes) {
    const inside = ids.filter((id) => touchesRect(box, points.get(id)!, points.get(id)!));
    expect(inside).toEqual(ids.filter((id) => groupOf.get(id) === group));
    for (const [other, b] of boxes) {
      if (other !== group) expect(touchesRect(box, { x: b.minX, y: b.minY }, { x: b.maxX, y: b.maxY })).toBe(false);
    }
  }
});
