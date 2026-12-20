import { emitDataChanged } from '@/lib/events';
import { type PartyId, planRelationships, sideOf } from '@/lib/relationships';
import { uuidv7 } from '@/lib/uuid';

import { db, nowIso } from './client';
import type { Person, RelationLabel, Relationship } from './types';

export type LabelWithCount = RelationLabel & { count: number };

export async function listLabels(): Promise<LabelWithCount[]> {
  return db().getAllAsync<LabelWithCount>(
    `SELECT l.*, (SELECT COUNT(*) FROM relationship r WHERE r.a_label_id = l.id OR r.b_label_id = l.id) AS count
     FROM relation_label l ORDER BY l.name COLLATE NOCASE`,
  );
}

export async function getOrCreateLabel(name: string): Promise<RelationLabel> {
  const trimmed = name.trim();
  const existing = await db().getFirstAsync<RelationLabel>('SELECT * FROM relation_label WHERE name = ? COLLATE NOCASE', trimmed);
  if (existing) return existing;
  const label: RelationLabel = { id: uuidv7(), name: trimmed, pair_id: null };
  await db().runAsync('INSERT INTO relation_label (id, name) VALUES (?, ?)', label.id, label.name);
  emitDataChanged();
  return label;
}

export async function renameLabel(id: string, name: string): Promise<void> {
  await db().runAsync('UPDATE relation_label SET name = ? WHERE id = ?', name.trim(), id);
  emitDataChanged();
}

/** Deletes the label and every relationship that uses it. */
export async function deleteLabel(id: string): Promise<void> {
  await db().runAsync('DELETE FROM relation_label WHERE id = ?', id);
  emitDataChanged();
}

/** Points every use of `fromId` at `intoId`, then deletes `fromId`. */
export async function mergeLabel(fromId: string, intoId: string): Promise<void> {
  await db().withTransactionAsync(async () => {
    await db().runAsync('UPDATE relationship SET a_label_id = ? WHERE a_label_id = ?', intoId, fromId);
    await db().runAsync('UPDATE relationship SET b_label_id = ? WHERE b_label_id = ?', intoId, fromId);
    await db().runAsync('UPDATE relation_label SET pair_id = ? WHERE pair_id = ?', intoId, fromId);
    await db().runAsync('DELETE FROM relation_label WHERE id = ?', fromId);
  });
  emitDataChanged();
}

/** One relationship seen from one person's side. `other_*` is null for "Me". */
export type Relation = {
  id: string;
  note: string | null;
  other_id: string | null;
  self_label_id: string;
  other_label_id: string;
  self_label: string;
  other_label: string;
  other_name: string | null;
  other_description: string | null;
  other_photo_path: string | null;
  other_created_at: string | null;
};

export async function listRelations(person: PartyId): Promise<Relation[]> {
  const rows = await db().getAllAsync<Relationship>(
    person === null ? 'SELECT * FROM relationship WHERE a_id IS NULL' : 'SELECT * FROM relationship WHERE a_id = ?1 OR b_id = ?1',
    person === null ? [] : [person],
  );
  if (rows.length === 0) return [];
  const labels = new Map(
    (await db().getAllAsync<RelationLabel>('SELECT * FROM relation_label')).map((l) => [l.id, l.name]),
  );
  const ids = [...new Set(rows.map((r) => sideOf(r, person).other).filter((id): id is string => id !== null))];
  const people = new Map(
    (
      await db().getAllAsync<Person>(
        `SELECT * FROM person WHERE id IN (${ids.map(() => '?').join(', ') || "''"})`,
        ids,
      )
    ).map((p) => [p.id, p]),
  );

  return rows
    .map((r) => {
      const side = sideOf(r, person);
      const p = side.other ? people.get(side.other) : null;
      return {
        id: r.id,
        note: r.note,
        other_id: side.other,
        self_label_id: side.selfLabel,
        other_label_id: side.otherLabel,
        self_label: labels.get(side.selfLabel) ?? '',
        other_label: labels.get(side.otherLabel) ?? '',
        other_name: p?.name ?? null,
        other_description: p?.description ?? null,
        other_photo_path: p?.photo_path ?? null,
        other_created_at: p?.created_at ?? null,
      };
    })
    .sort((x, y) => {
      if (x.other_id === null) return -1;
      if (y.other_id === null) return 1;
      return x.other_label.localeCompare(y.other_label) || (x.other_name ?? '').localeCompare(y.other_name ?? '');
    });
}

/** Makes each of `others` `person`'s `otherLabelId`, with `person` as their `selfLabelId`. Returns how many were added. */
export async function addRelationships(
  person: PartyId,
  others: PartyId[],
  selfLabelId: string,
  otherLabelId: string,
  note?: string | null,
): Promise<number> {
  let added = 0;
  await db().withTransactionAsync(async () => {
    const existing = await db().getAllAsync<Relationship>('SELECT * FROM relationship');
    const rows = planRelationships(person, others, selfLabelId, otherLabelId, existing);
    const now = nowIso();
    for (const r of rows) {
      await db().runAsync(
        'INSERT INTO relationship (id, a_id, b_id, a_label_id, b_label_id, note, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
        uuidv7(),
        r.a_id,
        r.b_id,
        r.a_label_id,
        r.b_label_id,
        note?.trim() || null,
        now,
      );
    }
    await rememberPair(selfLabelId, otherLabelId);
    added = rows.length;
  });
  emitDataChanged();
  return added;
}

/** Updates labels and note, seen from `person`'s side. */
export async function updateRelationship(
  id: string,
  person: PartyId,
  selfLabelId: string,
  otherLabelId: string,
  note: string | null,
): Promise<void> {
  const r = await db().getFirstAsync<Relationship>('SELECT * FROM relationship WHERE id = ?', id);
  if (!r) return;
  const isA = r.a_id === person;
  await db().withTransactionAsync(async () => {
    await db().runAsync(
      'UPDATE relationship SET a_label_id = ?, b_label_id = ?, note = ? WHERE id = ?',
      isA ? selfLabelId : otherLabelId,
      isA ? otherLabelId : selfLabelId,
      note?.trim() || null,
      id,
    );
    await rememberPair(selfLabelId, otherLabelId);
  });
  emitDataChanged();
}

export async function deleteRelationship(id: string): Promise<void> {
  await db().runAsync('DELETE FROM relationship WHERE id = ?', id);
  emitDataChanged();
}

/** The next time either label is picked, the other is suggested for the other side. */
async function rememberPair(x: string, y: string): Promise<void> {
  await db().runAsync('UPDATE relation_label SET pair_id = ? WHERE id = ?', y, x);
  await db().runAsync('UPDATE relation_label SET pair_id = ? WHERE id = ?', x, y);
}

export type GraphData = {
  people: Pick<Person, 'id' | 'name' | 'description' | 'photo_path' | 'created_at'>[];
  relationships: Relationship[];
  labels: Map<string, string>;
  /** `roles` maps a member to what they are in the circle ("Pastor"). */
  circles: { id: string; name: string; active: number; suggested: number; members: Set<string>; roles: Map<string, string> }[];
};

/** Non-archived people and the relationships between them (and Me). */
export async function getGraph(): Promise<GraphData> {
  const [people, relationships, labels, memberships] = await Promise.all([
    db().getAllAsync<GraphData['people'][number]>(
      'SELECT id, name, description, photo_path, created_at FROM person WHERE archived = 0',
    ),
    db().getAllAsync<Relationship>(
      `SELECT r.* FROM relationship r JOIN person b ON b.id = r.b_id AND b.archived = 0
       LEFT JOIN person a ON a.id = r.a_id
       WHERE r.a_id IS NULL OR a.archived = 0`,
    ),
    db().getAllAsync<RelationLabel>('SELECT * FROM relation_label'),
    db().getAllAsync<{ id: string; name: string; active: number; suggested: number; person_id: string; role: string | null }>(
      `SELECT t.id, t.name, t.active, t.suggested, pt.person_id, pt.role FROM tag t
       JOIN person_tag pt ON pt.tag_id = t.id JOIN person p ON p.id = pt.person_id AND p.archived = 0
       ORDER BY t.name COLLATE NOCASE`,
    ),
  ]);
  const circles = new Map<string, GraphData['circles'][number]>();
  for (const m of memberships) {
    const circle = circles.get(m.id) ?? { id: m.id, name: m.name, active: m.active, suggested: m.suggested, members: new Set<string>(), roles: new Map() };
    circle.members.add(m.person_id);
    if (m.role?.trim()) circle.roles.set(m.person_id, m.role.trim());
    circles.set(m.id, circle);
  }
  return {
    people,
    relationships,
    labels: new Map(labels.map((l) => [l.id, l.name])),
    circles: [...circles.values()],
  };
}
