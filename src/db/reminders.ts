import { emitDataChanged } from '@/lib/events';
import { type ISODate, todayISO } from '@/lib/dates';
import { clampJitter, type IntervalUnit, rollNextDue } from '@/lib/reminders';

import { db } from './client';
import type { ReminderRule } from './types';

export async function getRule(personId: string): Promise<ReminderRule | null> {
  return db().getFirstAsync<ReminderRule>('SELECT * FROM reminder_rule WHERE person_id = ?', personId);
}

export async function lastContactDate(personId: string): Promise<ISODate | null> {
  const row = await db().getFirstAsync<{ d: ISODate | null }>(
    'SELECT MAX(on_date) AS d FROM interaction WHERE person_id = ? AND counts_as_contact = 1',
    personId,
  );
  return row?.d ?? null;
}

export type RuleInput = { value: number; unit: IntervalUnit; jitter: number; active: boolean };

export async function saveRule(personId: string, input: RuleInput): Promise<ReminderRule> {
  const existing = await getRule(personId);
  const anchor = (await lastContactDate(personId)) ?? existing?.anchor_date ?? todayISO();
  const value = Math.max(1, Math.floor(input.value));
  const jitter = clampJitter(input.jitter, value, input.unit);
  const nextDue = rollNextDue({ anchor, value, unit: input.unit, jitter, previousDue: existing?.next_due });
  await db().runAsync(
    `INSERT INTO reminder_rule (person_id, interval_value, interval_unit, jitter_days, anchor_date, next_due, snoozed_until, active)
     VALUES (?, ?, ?, ?, ?, ?, NULL, ?)
     ON CONFLICT(person_id) DO UPDATE SET
       interval_value = excluded.interval_value, interval_unit = excluded.interval_unit,
       jitter_days = excluded.jitter_days, anchor_date = excluded.anchor_date,
       next_due = excluded.next_due, snoozed_until = NULL, active = excluded.active`,
    personId,
    value,
    input.unit,
    jitter,
    anchor,
    nextDue,
    input.active ? 1 : 0,
  );
  emitDataChanged();
  return (await getRule(personId))!;
}

/** Call after interactions change: moves the anchor to the latest contact and re-picks the date. */
export async function syncRuleToContacts(personId: string): Promise<void> {
  const rule = await getRule(personId);
  if (!rule) return;
  const last = await lastContactDate(personId);
  const anchor = last ?? rule.anchor_date;
  if (anchor === rule.anchor_date && !rule.snoozed_until && rule.next_due > anchor) return;
  const nextDue = rollNextDue({
    anchor,
    value: rule.interval_value,
    unit: rule.interval_unit,
    jitter: rule.jitter_days,
    previousDue: rule.next_due,
  });
  await db().runAsync(
    'UPDATE reminder_rule SET anchor_date = ?, next_due = ?, snoozed_until = NULL WHERE person_id = ?',
    anchor,
    nextDue,
    personId,
  );
}

export async function rerollRule(personId: string): Promise<void> {
  const rule = await getRule(personId);
  if (!rule) return;
  const nextDue = rollNextDue({
    anchor: rule.anchor_date,
    value: rule.interval_value,
    unit: rule.interval_unit,
    jitter: rule.jitter_days,
    previousDue: rule.next_due,
  });
  await db().runAsync('UPDATE reminder_rule SET next_due = ? WHERE person_id = ?', nextDue, personId);
  emitDataChanged();
}

export async function snoozeRule(personId: string, until: ISODate): Promise<void> {
  await db().runAsync('UPDATE reminder_rule SET snoozed_until = ? WHERE person_id = ?', until, personId);
  emitDataChanged();
}

export async function deleteRule(personId: string): Promise<void> {
  await db().runAsync('DELETE FROM reminder_rule WHERE person_id = ?', personId);
  emitDataChanged();
}

export type DueRow = ReminderRule & {
  name: string | null;
  description: string | null;
  met_on: ISODate | null;
  met_on_approx: number;
  met_place: string | null;
  photo_path: string | null;
  created_at: string;
  first_tag: string | null;
};

export async function listActiveRules(): Promise<DueRow[]> {
  return db().getAllAsync<DueRow>(
    `SELECT r.*, p.name, p.description, p.met_on, p.met_on_approx, p.met_place, p.photo_path, p.created_at,
       (SELECT t.name FROM person_tag pt JOIN tag t ON t.id = pt.tag_id WHERE pt.person_id = p.id ORDER BY t.active DESC, t.name LIMIT 1) AS first_tag
     FROM reminder_rule r JOIN person p ON p.id = r.person_id
     WHERE r.active = 1 AND p.archived = 0`,
  );
}
