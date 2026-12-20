import { fitView, layoutGraph, pickSubgraph } from '../graphLayout';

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
