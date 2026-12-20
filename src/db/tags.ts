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
  const tag: Tag = { id: uuidv7(), name: trimmed, color: null };
  await db().runAsync('INSERT INTO tag (id, name, color) VALUES (?, ?, ?)', tag.id, tag.name, tag.color);
  emitDataChanged();
  return tag;
}

export async function setPersonTags(personId: string, circles: { id: string; role?: string | null }[]): Promise<void> {
  await db().withTransactionAsync(async () => {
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
