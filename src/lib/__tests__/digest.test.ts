import { digestBody, digestTitle, planDigests } from '../digest';

describe('planDigests', () => {
  it('skips days with nothing due', () => {
    const plan = planDigests([{ name: 'John', due: '2026-01-05' }], '2026-01-01', 7);
    expect(plan.map((d) => d.date)).toEqual(['2026-01-05', '2026-01-06', '2026-01-07']);
  });

  it('carries overdue items forward', () => {
    const plan = planDigests(
      [
        { name: 'Veronika', due: '2026-01-01' },
        { name: 'John', due: '2026-01-02' },
      ],
      '2026-01-01',
      3,
    );
    expect(plan).toEqual([
      { date: '2026-01-01', names: ['Veronika'], overdueCount: 0 },
      { date: '2026-01-02', names: ['Veronika', 'John'], overdueCount: 1 },
      { date: '2026-01-03', names: ['Veronika', 'John'], overdueCount: 2 },
    ]);
  });

  it('includes items already overdue at the start', () => {
    const [first] = planDigests([{ name: 'A', due: '2025-12-20' }], '2026-01-01', 1);
    expect(first.overdueCount).toBe(1);
  });
});

describe('digest text', () => {
  it('pluralizes the title', () => {
    expect(digestTitle({ date: '2026-01-01', names: ['A'], overdueCount: 0 })).toBe('1 person to reach out to');
    expect(digestTitle({ date: '2026-01-01', names: ['A', 'B'], overdueCount: 0 })).toBe('2 people to reach out to');
  });

  it('truncates names and notes overdue', () => {
    const body = digestBody({ date: '2026-01-01', names: ['A', 'B', 'C', 'D'], overdueCount: 2 });
    expect(body).toBe('A · B · C (+1 more, 2 overdue)');
  });
});
