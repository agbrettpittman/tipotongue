import { emitDataChanged } from '@/lib/events';
import { uuidv7 } from '@/lib/uuid';

import { db } from './client';
import type { FieldDef, FieldType } from './types';

export async function listFieldDefs(includeArchived = false): Promise<FieldDef[]> {
  return db().getAllAsync<FieldDef>(
    `SELECT * FROM field_def ${includeArchived ? '' : 'WHERE archived = 0'} ORDER BY sort_order, name COLLATE NOCASE`,
  );
}

export async function findFieldByName(name: string): Promise<FieldDef | null> {
  return db().getFirstAsync<FieldDef>('SELECT * FROM field_def WHERE name = ? COLLATE NOCASE', name.trim());
}

/** Returns the existing definition when the name is already taken (case-insensitive). */
export async function createFieldDef(name: string, type: FieldType, section?: string | null): Promise<FieldDef> {
  const existing = await findFieldByName(name);
  if (existing) {
    if (existing.archived) await updateFieldDef(existing.id, { archived: 0 });
    return { ...existing, archived: 0 };
  }
  const id = uuidv7();
  const max = await db().getFirstAsync<{ m: number | null }>('SELECT MAX(sort_order) AS m FROM field_def');
  await db().runAsync(
    'INSERT INTO field_def (id, name, type, options, section, sort_order, suggested, archived) VALUES (?, ?, ?, ?, ?, ?, 0, 0)',
    id,
    name.trim(),
    type,
    type === 'choice' || type === 'multi_choice' ? '[]' : null,
    section?.trim() || null,
    (max?.m ?? 0) + 1,
  );
  emitDataChanged();
  return (await db().getFirstAsync<FieldDef>('SELECT * FROM field_def WHERE id = ?', id))!;
}

export async function updateFieldDef(
  id: string,
  patch: Partial<Pick<FieldDef, 'name' | 'type' | 'section' | 'suggested' | 'archived' | 'options'>>,
): Promise<void> {
  const keys = Object.keys(patch) as (keyof typeof patch)[];
  if (keys.length === 0) return;
  await db().runAsync(
    `UPDATE field_def SET ${keys.map((k) => `${k} = ?`).join(', ')} WHERE id = ?`,
    [...keys.map((k) => (patch[k] ?? null) as string | number | null), id],
  );
  emitDataChanged();
}

export async function moveFieldDef(id: string, direction: -1 | 1): Promise<void> {
  const defs = await listFieldDefs(true);
  const index = defs.findIndex((d) => d.id === id);
  const swap = index + direction;
  if (index < 0 || swap < 0 || swap >= defs.length) return;
  [defs[index], defs[swap]] = [defs[swap], defs[index]];
  await db().withTransactionAsync(async () => {
    for (let i = 0; i < defs.length; i++) {
      await db().runAsync('UPDATE field_def SET sort_order = ? WHERE id = ?', i, defs[i].id);
    }
  });
  emitDataChanged();
}

export function parseOptions(def: Pick<FieldDef, 'options'>): string[] {
  try {
    const parsed = def.options ? JSON.parse(def.options) : [];
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}

export async function addFieldOption(def: FieldDef, option: string): Promise<void> {
  const value = option.trim();
  const options = parseOptions(def);
  if (!value || options.some((o) => o.toLowerCase() === value.toLowerCase())) return;
  await updateFieldDef(def.id, { options: JSON.stringify([...options, value]) });
}

/** Empty strings and empty arrays delete the value. */
export async function setFieldValue(personId: string, fieldId: string, value: string | string[] | null): Promise<void> {
  const stored = Array.isArray(value) ? (value.length ? JSON.stringify(value) : null) : value?.trim() || null;
  if (stored === null) {
    await db().runAsync('DELETE FROM field_value WHERE person_id = ? AND field_id = ?', personId, fieldId);
  } else {
    await db().runAsync(
      `INSERT INTO field_value (person_id, field_id, value) VALUES (?, ?, ?)
       ON CONFLICT(person_id, field_id) DO UPDATE SET value = excluded.value`,
      personId,
      fieldId,
      stored,
    );
  }
  await db().runAsync('UPDATE person SET updated_at = ? WHERE id = ?', new Date().toISOString(), personId);
  emitDataChanged();
}

export function parseListValue(value: string | null | undefined): string[] {
  if (!value) return [];
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed.map(String) : [value];
  } catch {
    return [value];
  }
}
