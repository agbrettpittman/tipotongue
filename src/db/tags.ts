import { planCircleLog } from '@/lib/circles';
import { todayISO } from '@/lib/dates';
import { emitDataChanged } from '@/lib/events';
import { uuidv7 } from '@/lib/uuid';

import { db } from './client';
import type { Tag } from './types';

export type TagWithCount = Tag & { count: number };

export async function listTags(): Promise<TagWithCount[]> {
  return db().getAllAsync<TagWithCount>(
    `SELECT t.*, (SELECT COUNT(*) FROM person_tag pt JOIN person p ON p.id = pt.person_id
                  WHERE pt.tag_id = t.id AND p.archived = 0) AS count
     FROM tag t ORDER BY t.name COLLATE NOCASE`,
  );
}

export async function getOrCreateTag(name: string): Promise<Tag> {
  const trimmed = name.trim();
  const existing = await db().getFirstAsync<Tag>('SELECT * FROM tag WHERE name = ? COLLATE NOCASE', trimmed);
  if (existing) return existing;
  const tag: Tag = { id: uuidv7(), name: trimmed, color: null, active: 1, suggested: 1 };
  await db().runAsync('INSERT INTO tag (id, name, color) VALUES (?, ?, ?)', tag.id, tag.name, tag.color);
  emitDataChanged();
  return tag;
}

/** Saves someone's circles and logs who joined or left on their timeline (not counted as contact). */
export async function setPersonTags(personId: string, circles: { id: string; role?: string | null }[]): Promise<void> {
  const today = todayISO();
  await db().withTransactionAsync(async () => {
    const before = await db().getAllAsync<{ id: string; name: string }>(
      'SELECT t.id, t.name FROM person_tag pt JOIN tag t ON t.id = pt.tag_id WHERE pt.person_id = ?',
      personId,
    );
    const ids = circles.map((c) => c.id);
    const after = ids.length
      ? await db().getAllAsync<{ id: string; name: string }>(
          `SELECT id, name FROM tag WHERE id IN (${ids.map(() => '?').join(', ')})`,
          ...ids,
        )
      : [];
    const todayEntries = await db().getAllAsync<{ id: string; note: string | null }>(
      "SELECT id, note FROM interaction WHERE person_id = ? AND kind = 'circle' AND on_date = ?",
      personId,
      today,
    );
    const log = planCircleLog(before, after, todayEntries);
    for (const id of log.remove) await db().runAsync('DELETE FROM interaction WHERE id = ?', id);
    for (const note of log.add) {
      await db().runAsync(
        "INSERT INTO interaction (id, person_id, on_date, kind, note, counts_as_contact) VALUES (?, ?, ?, 'circle', ?, 0)",
        uuidv7(),
        personId,
        today,
        note,
      );
    }
    await db().runAsync('DELETE FROM person_tag WHERE person_id = ?', personId);
    for (const { id, role } of circles) {
      await db().runAsync(
        'INSERT OR IGNORE INTO person_tag (person_id, tag_id, role) VALUES (?, ?, ?)',
        personId,
        id,
        role?.trim() || null,
      );
    }
  });
  emitDataChanged();
}

/** Turning a circle inactive also stops suggesting it; turning it back on leaves that alone. */
export async function setTagActive(id: string, active: boolean): Promise<void> {
  await db().runAsync(
    active ? 'UPDATE tag SET active = 1 WHERE id = ?' : 'UPDATE tag SET active = 0, suggested = 0 WHERE id = ?',
    id,
  );
  emitDataChanged();
}

export async function setTagSuggested(id: string, suggested: boolean): Promise<void> {
  await db().runAsync('UPDATE tag SET suggested = ? WHERE id = ?', suggested ? 1 : 0, id);
  emitDataChanged();
}

export async function renameTag(id: string, name: string): Promise<void> {
  await db().runAsync('UPDATE tag SET name = ? WHERE id = ?', name.trim(), id);
  emitDataChanged();
}

export async function deleteTag(id: string): Promise<void> {
  await db().runAsync('DELETE FROM tag WHERE id = ?', id);
  emitDataChanged();
}

/** Moves every person from `fromId` to `intoId`, then deletes `fromId`. */
export async function mergeTag(fromId: string, intoId: string): Promise<void> {
  await db().withTransactionAsync(async () => {
    await db().runAsync(
      'INSERT OR IGNORE INTO person_tag (person_id, tag_id, role) SELECT person_id, ?, role FROM person_tag WHERE tag_id = ?',
      intoId,
      fromId,
    );
    await db().runAsync('DELETE FROM tag WHERE id = ?', fromId);
  });
  emitDataChanged();
}
