import { addDays, type ISODate } from './dates';

export type DueItem = { name: string; due: ISODate };

export type DigestDay = {
  date: ISODate;
  names: string[];
  overdueCount: number;
};

/**
 * One digest per day for `days` days starting at `start`, assuming nothing gets done:
 * anything due on or before a day appears in that day's digest. Days with nothing due are skipped.
 */
export function planDigests(items: DueItem[], start: ISODate, days = 30): DigestDay[] {
  const sorted = [...items].sort((a, b) => (a.due < b.due ? -1 : a.due > b.due ? 1 : 0));
  const plan: DigestDay[] = [];
  for (let i = 0; i < days; i++) {
    const date = addDays(start, i);
    const due = sorted.filter((item) => item.due <= date);
    if (due.length === 0) continue;
    plan.push({
      date,
      names: due.map((item) => item.name),
      overdueCount: due.filter((item) => item.due < date).length,
    });
  }
  return plan;
}

export function digestTitle(day: DigestDay): string {
  const n = day.names.length;
  return n === 1 ? '1 person to reach out to' : `${n} people to reach out to`;
}

export function digestBody(day: DigestDay, maxNames = 3): string {
  const shown = day.names.slice(0, maxNames).join(' · ');
  const more = day.names.length - maxNames;
  const extra: string[] = [];
  if (more > 0) extra.push(`+${more} more`);
  if (day.overdueCount > 0) extra.push(`${day.overdueCount} overdue`);
  return extra.length ? `${shown} (${extra.join(', ')})` : shown;
}
