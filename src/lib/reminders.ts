import { addDays, addMonths, diffDays, type ISODate, maxDate, parts } from './dates';

export type IntervalUnit = 'day' | 'week' | 'month';

export type Rng = () => number;

export const INTERVAL_UNITS: IntervalUnit[] = ['day', 'week', 'month'];

export function intervalDays(value: number, unit: IntervalUnit): number {
  if (unit === 'week') return value * 7;
  if (unit === 'month') return value * 30;
  return value;
}

/** Variation is capped at 40% of the interval so consecutive dates never overlap. */
export function maxJitter(value: number, unit: IntervalUnit): number {
  return Math.floor(0.4 * intervalDays(value, unit));
}

export function clampJitter(jitter: number, value: number, unit: IntervalUnit): number {
  return Math.max(0, Math.min(Math.floor(jitter), maxJitter(value, unit)));
}

export function addInterval(anchor: ISODate, value: number, unit: IntervalUnit): ISODate {
  if (unit === 'month') return addMonths(anchor, value);
  return addDays(anchor, intervalDays(value, unit));
}

function randInt(min: number, max: number, rng: Rng): number {
  return min + Math.floor(rng() * (max - min + 1));
}

export type RollInput = {
  anchor: ISODate;
  value: number;
  unit: IntervalUnit;
  jitter: number;
  previousDue?: ISODate | null;
  rng?: Rng;
};

export function rollNextDue({ anchor, value, unit, jitter, previousDue, rng = Math.random }: RollInput): ISODate {
  const j = clampJitter(jitter, Math.max(1, value), unit);
  const base = addInterval(anchor, Math.max(1, value), unit);
  const earliest = addDays(anchor, 1);
  const avoidDay = j >= 3 && previousDue ? parts(previousDue).d : null;

  let candidate = base;
  for (let attempt = 0; attempt < 4; attempt++) {
    candidate = maxDate(addDays(base, randInt(-j, j, rng)), earliest);
    if (avoidDay === null || parts(candidate).d !== avoidDay) break;
  }
  return candidate;
}

/** Snoozing pushes the due date out without changing next_due. */
export function effectiveDue(nextDue: ISODate, snoozedUntil?: ISODate | null): ISODate {
  return snoozedUntil && snoozedUntil > nextDue ? snoozedUntil : nextDue;
}

export type DueBucket = 'overdue' | 'today' | 'week' | 'upcoming';

export function dueBucket(due: ISODate, today: ISODate): DueBucket {
  const diff = diffDays(today, due);
  if (diff < 0) return 'overdue';
  if (diff === 0) return 'today';
  if (diff <= 7) return 'week';
  return 'upcoming';
}

export function describeRule(value: number, unit: IntervalUnit, jitter: number): string {
  const unitLabel = value === 1 ? unit : `${unit}s`;
  const every = value === 1 ? `Every ${unitLabel}` : `Every ${value} ${unitLabel}`;
  return jitter > 0 ? `${every} ± ${jitter} day${jitter === 1 ? '' : 's'}` : every;
}
