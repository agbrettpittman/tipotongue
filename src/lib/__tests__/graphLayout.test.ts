import { fitView, layoutGraph } from '../graphLayout';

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
