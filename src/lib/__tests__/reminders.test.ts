import { addDays, addMonths, diffDays, parts } from '../dates';
import { clampJitter, describeRule, dueBucket, effectiveDue, maxJitter, rollNextDue } from '../reminders';

const fixed = (n: number) => () => n;
const sequence = (...values: number[]) => {
  let i = 0;
  return () => values[Math.min(i++, values.length - 1)];
};

describe('dates', () => {
  it('clamps month-end when adding months', () => {
    expect(addMonths('2026-01-31', 1)).toBe('2026-02-28');
    expect(addMonths('2028-01-31', 1)).toBe('2028-02-29');
    expect(addMonths('2026-11-15', 2)).toBe('2027-01-15');
  });

  it('adds days across DST and year boundaries', () => {
    expect(addDays('2026-03-07', 2)).toBe('2026-03-09');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(diffDays('2026-12-31', '2027-01-02')).toBe(2);
  });
});

describe('variation cap', () => {
  it('is 40% of the interval in days', () => {
    expect(maxJitter(7, 'day')).toBe(2);
    expect(maxJitter(1, 'week')).toBe(2);
    expect(maxJitter(1, 'month')).toBe(12);
  });

  it('clamps requested variation', () => {
    expect(clampJitter(10, 1, 'week')).toBe(2);
    expect(clampJitter(-3, 1, 'month')).toBe(0);
  });
});

describe('rollNextDue', () => {
  it('lands on the base date with zero variation', () => {
    expect(rollNextDue({ anchor: '2026-01-31', value: 1, unit: 'month', jitter: 0 })).toBe('2026-02-28');
  });

  it('stays within ± variation of the base date', () => {
    for (let i = 0; i < 200; i++) {
      const due = rollNextDue({ anchor: '2026-01-01', value: 1, unit: 'month', jitter: 5 });
      expect(Math.abs(diffDays('2026-02-01', due))).toBeLessThanOrEqual(5);
    }
  });

  it('uses the extremes of the range', () => {
    expect(rollNextDue({ anchor: '2026-01-01', value: 1, unit: 'month', jitter: 5, rng: fixed(0) })).toBe('2026-01-27');
    expect(rollNextDue({ anchor: '2026-01-01', value: 1, unit: 'month', jitter: 5, rng: fixed(0.9999) })).toBe(
      '2026-02-06',
    );
  });

  it('never lands on or before the anchor', () => {
    const due = rollNextDue({ anchor: '2026-05-10', value: 1, unit: 'day', jitter: 5, rng: fixed(0) });
    expect(due).toBe('2026-05-11');
  });

  it('caps oversized variation', () => {
    const due = rollNextDue({ anchor: '2026-05-10', value: 1, unit: 'week', jitter: 30, rng: fixed(0) });
    expect(due).toBe('2026-05-15');
  });

  it('re-rolls to avoid repeating the previous day of month', () => {
    // First roll lands on the 1st (same as previousDue), second roll lands elsewhere.
    const rng = sequence(0.5, 0.0);
    const due = rollNextDue({
      anchor: '2026-01-01',
      value: 1,
      unit: 'month',
      jitter: 5,
      previousDue: '2026-01-01',
      rng,
    });
    expect(parts(due).d).not.toBe(1);
  });

  it('logging early moves the anchor and therefore the next date', () => {
    const scheduled = rollNextDue({ anchor: '2026-01-01', value: 1, unit: 'month', jitter: 0 });
    const afterEarlyContact = rollNextDue({ anchor: '2026-01-20', value: 1, unit: 'month', jitter: 0 });
    expect(scheduled).toBe('2026-02-01');
    expect(afterEarlyContact).toBe('2026-02-20');
  });
});

describe('effectiveDue and buckets', () => {
  it('uses snooze only when later than next_due', () => {
    expect(effectiveDue('2026-02-01', '2026-02-04')).toBe('2026-02-04');
    expect(effectiveDue('2026-02-10', '2026-02-04')).toBe('2026-02-10');
    expect(effectiveDue('2026-02-10', null)).toBe('2026-02-10');
  });

  it('buckets by distance from today', () => {
    expect(dueBucket('2026-02-01', '2026-02-03')).toBe('overdue');
    expect(dueBucket('2026-02-03', '2026-02-03')).toBe('today');
    expect(dueBucket('2026-02-10', '2026-02-03')).toBe('week');
    expect(dueBucket('2026-02-11', '2026-02-03')).toBe('upcoming');
  });

  it('describes rules', () => {
    expect(describeRule(1, 'month', 5)).toBe('Every month ± 5 days');
    expect(describeRule(2, 'week', 0)).toBe('Every 2 weeks');
  });
});
