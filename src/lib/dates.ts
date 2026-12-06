/** Calendar date without time, `YYYY-MM-DD`. */
export type ISODate = string;

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAY_MS = 86_400_000;

const pad = (n: number) => String(n).padStart(2, '0');

export function isISODate(value: unknown): value is ISODate {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);
}

export function parts(date: ISODate): { y: number; m: number; d: number } {
  const [y, m, d] = date.split('-').map(Number);
  return { y, m, d };
}

export function fromParts(y: number, m: number, d: number): ISODate {
  return `${y}-${pad(m)}-${pad(d)}`;
}

export function toISODate(date: Date): ISODate {
  return fromParts(date.getFullYear(), date.getMonth() + 1, date.getDate());
}

export function todayISO(now: Date = new Date()): ISODate {
  return toISODate(now);
}

/** Local midnight for the date. */
export function toLocalDate(date: ISODate): Date {
  const { y, m, d } = parts(date);
  return new Date(y, m - 1, d);
}

// UTC arithmetic avoids DST shifts when adding days.
function toUTC(date: ISODate): number {
  const { y, m, d } = parts(date);
  return Date.UTC(y, m - 1, d);
}

export function addDays(date: ISODate, days: number): ISODate {
  const t = new Date(toUTC(date) + days * DAY_MS);
  return fromParts(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate());
}

function daysInMonth(y: number, m: number): number {
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

/** Adds calendar months, clamping to the last day of the target month (Jan 31 + 1 → Feb 28). */
export function addMonths(date: ISODate, months: number): ISODate {
  const { y, m, d } = parts(date);
  const index = y * 12 + (m - 1) + months;
  const ny = Math.floor(index / 12);
  const nm = (index % 12) + 1;
  return fromParts(ny, nm, Math.min(d, daysInMonth(ny, nm)));
}

/** Whole days from `a` to `b` (positive when b is later). */
export function diffDays(a: ISODate, b: ISODate): number {
  return Math.round((toUTC(b) - toUTC(a)) / DAY_MS);
}

export function maxDate(a: ISODate, b: ISODate): ISODate {
  return a >= b ? a : b;
}

export function formatDate(date: ISODate, opts: { approx?: boolean; withYear?: boolean } = {}): string {
  const { y, m, d } = parts(date);
  if (opts.approx) return `~${MONTHS[m - 1]} ${y}`;
  const showYear = opts.withYear ?? true;
  return showYear ? `${MONTHS[m - 1]} ${d}, ${y}` : `${MONTHS[m - 1]} ${d}`;
}

/** "Dec 5" in the current year, "Dec 5, 2024" otherwise. */
export function formatShort(date: ISODate, today: ISODate = todayISO()): string {
  return formatDate(date, { withYear: parts(date).y !== parts(today).y });
}

export function relativeDue(due: ISODate, today: ISODate = todayISO()): string {
  const diff = diffDays(today, due);
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Tomorrow';
  if (diff === -1) return 'Overdue 1 day';
  if (diff < 0) return `Overdue ${-diff} days`;
  if (diff < 7) return `In ${diff} days`;
  return `Around ${formatShort(due, today)}`;
}
