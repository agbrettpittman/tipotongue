import { addDays, type ISODate, todayISO } from '@/lib/dates';
import { emitDataChanged } from '@/lib/events';
import type { LinkKind } from '@/lib/links';
import { uuidv7 } from '@/lib/uuid';

import { db, nowIso } from './client';
import { lastContactDate, syncRuleToContacts } from './reminders';
import type {
  FieldValueRow,
  Interaction,
  InteractionKind,
  Link,
  Person,
  PersonCircle,
  PersonDetail,
  PersonListRow,
  ReminderRule,
} from './types';

export type PersonInput = Partial<
  Pick<
    Person,
    | 'name'
    | 'description'
    | 'met_on'
    | 'met_on_approx'
    | 'met_place'
    | 'met_lat'
    | 'met_lng'
    | 'notes'
    | 'photo_source'
    | 'photo_path'
    | 'photo_refreshed_at'
    | 'phone_contact_id'
    | 'archived'
  >
>;

const EDITABLE: (keyof PersonInput)[] = [
  'name',
  'description',
  'met_on',
  'met_on_approx',
  'met_place',
  'met_lat',
  'met_lng',
  'notes',
  'photo_source',
  'photo_path',
  'photo_refreshed_at',
  'phone_contact_id',
  'archived',
];

const blankToNull = (v: unknown) => (typeof v === 'string' && v.trim() === '' ? null : v);

async function insertPerson(input: PersonInput): Promise<string> {
  const id = uuidv7();
  const now = nowIso();
  const keys = EDITABLE.filter((k) => input[k] !== undefined);
  const cols = ['id', 'created_at', 'updated_at', ...keys];
  const values = [id, now, now, ...keys.map((k) => blankToNull(input[k]) as string | number | null)];
  await db().runAsync(`INSERT INTO person (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`, values);
  return id;
}

export async function createPerson(input: PersonInput, tagIds: string[] = []): Promise<string> {
  let id = '';
  await db().withTransactionAsync(async () => {
    id = await insertPerson(input);
    for (const tagId of tagIds) {
      await db().runAsync('INSERT OR IGNORE INTO person_tag (person_id, tag_id) VALUES (?, ?)', id, tagId);
    }
  });
  emitDataChanged();
  return id;
}

/** One transaction and one change notification, for bulk imports. */
export async function createPeople(inputs: PersonInput[]): Promise<void> {
  if (inputs.length === 0) return;
  await db().withTransactionAsync(async () => {
    for (const input of inputs) await insertPerson(input);
  });
  emitDataChanged();
}

export async function linkedContactIds(): Promise<Set<string>> {
  const rows = await db().getAllAsync<{ phone_contact_id: string }>(
    'SELECT phone_contact_id FROM person WHERE phone_contact_id IS NOT NULL',
  );
  return new Set(rows.map((r) => r.phone_contact_id));
}

export async function updatePerson(id: string, patch: PersonInput): Promise<void> {
  const keys = EDITABLE.filter((k) => patch[k] !== undefined);
  if (keys.length === 0) return;
  await db().runAsync(
    `UPDATE person SET ${keys.map((k) => `${k} = ?`).join(', ')}, updated_at = ? WHERE id = ?`,
    [...keys.map((k) => blankToNull(patch[k]) as string | number | null), nowIso(), id],
  );
  emitDataChanged();
}

// Stays well under SQLite's bound-parameter limit.
const DELETE_CHUNK = 200;

/** Deletes everyone in `ids` in one transaction and returns their photo paths for the caller to remove. */
export async function deletePeople(ids: string[]): Promise<string[]> {
  if (ids.length === 0) return [];
  const photos: string[] = [];
  await db().withTransactionAsync(async () => {
    for (let i = 0; i < ids.length; i += DELETE_CHUNK) {
      const chunk = ids.slice(i, i + DELETE_CHUNK);
      const marks = chunk.map(() => '?').join(', ');
      const rows = await db().getAllAsync<{ photo_path: string }>(
        `SELECT photo_path FROM person WHERE photo_path IS NOT NULL AND id IN (${marks})`,
        chunk,
      );
      photos.push(...rows.map((r) => r.photo_path));
      await db().runAsync(`DELETE FROM person WHERE id IN (${marks})`, chunk);
    }
  });
  emitDataChanged();
  return photos;
}

export async function getPerson(id: string): Promise<Person | null> {
  return db().getFirstAsync<Person>('SELECT * FROM person WHERE id = ?', id);
}

export async function getPersonDetail(id: string): Promise<PersonDetail | null> {
  const person = await getPerson(id);
  if (!person) return null;
  const [tags, fields, links, interactions, rule] = await Promise.all([
    db().getAllAsync<PersonCircle>(
      'SELECT t.*, pt.role FROM tag t JOIN person_tag pt ON pt.tag_id = t.id WHERE pt.person_id = ? ORDER BY t.active DESC, t.name COLLATE NOCASE',
      id,
    ),
    db().getAllAsync<FieldValueRow>(
      `SELECT f.*, v.field_id, v.value FROM field_value v JOIN field_def f ON f.id = v.field_id
       WHERE v.person_id = ? ORDER BY f.sort_order, f.name COLLATE NOCASE`,
      id,
    ),
    db().getAllAsync<Link>('SELECT * FROM link WHERE person_id = ? ORDER BY rowid', id),
    db().getAllAsync<Interaction>(
      'SELECT * FROM interaction WHERE person_id = ? ORDER BY on_date DESC, id DESC',
      id,
    ),
    db().getFirstAsync<ReminderRule>('SELECT * FROM reminder_rule WHERE person_id = ?', id),
  ]);
  return { person, tags, fields, links, interactions, rule };
}

export type ListSort = 'added' | 'contacted' | 'met' | 'name';

export type ListQuery = {
  search?: string;
  tagId?: string | null;
  hasReminder?: boolean;
  metRecently?: boolean;
  noName?: boolean;
  archived?: boolean;
  sort?: ListSort;
  /** Field values to load into each row's `fields`, for subtitles. */
  fieldIds?: string[];
};

const ORDER: Record<ListSort, string> = {
  added: 'p.created_at DESC',
  contacted: 'last_contact IS NULL, last_contact DESC, p.created_at DESC',
  met: 'p.met_on IS NULL, p.met_on DESC, p.created_at DESC',
  name: "COALESCE(NULLIF(p.name, ''), p.description, '') COLLATE NOCASE, p.created_at DESC",
};

export async function listPeople(q: ListQuery = {}): Promise<PersonListRow[]> {
  const where: string[] = [q.archived ? 'p.archived = 1' : 'p.archived = 0'];
  const params: (string | number)[] = [];

  const search = q.search?.trim();
  if (search) {
    const like = `%${search.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
    where.push(`(
      p.name LIKE ?1 ESCAPE '\\' OR p.description LIKE ?1 ESCAPE '\\' OR p.met_place LIKE ?1 ESCAPE '\\'
      OR p.notes LIKE ?1 ESCAPE '\\'
      OR EXISTS (SELECT 1 FROM field_value v WHERE v.person_id = p.id AND v.value LIKE ?1 ESCAPE '\\')
      OR EXISTS (SELECT 1 FROM link l WHERE l.person_id = p.id AND (l.value LIKE ?1 ESCAPE '\\' OR l.label LIKE ?1 ESCAPE '\\'))
      OR EXISTS (SELECT 1 FROM person_tag pt JOIN tag t ON t.id = pt.tag_id WHERE pt.person_id = p.id AND (t.name LIKE ?1 ESCAPE '\\' OR pt.role LIKE ?1 ESCAPE '\\'))
      OR EXISTS (SELECT 1 FROM interaction i WHERE i.person_id = p.id AND i.note LIKE ?1 ESCAPE '\\')
    )`);
    params.push(like);
  }
  const n = () => `?${params.length + 1}`;
  if (q.tagId) {
    where.push(`EXISTS (SELECT 1 FROM person_tag pt WHERE pt.person_id = p.id AND pt.tag_id = ${n()})`);
    params.push(q.tagId);
  }
  if (q.hasReminder) where.push('r.active = 1');
  if (q.metRecently) {
    where.push(`p.met_on >= ${n()}`);
    params.push(addDays(todayISO(), -30));
  }
  if (q.noName) where.push("(p.name IS NULL OR TRIM(p.name) = '')");

  const rows = await db().getAllAsync<PersonListRow>(
    `SELECT p.*,
       (SELECT t.name FROM person_tag pt JOIN tag t ON t.id = pt.tag_id WHERE pt.person_id = p.id ORDER BY t.active DESC, pt.role IS NULL, t.name LIMIT 1) AS first_tag,
       (SELECT pt.role FROM person_tag pt JOIN tag t ON t.id = pt.tag_id WHERE pt.person_id = p.id ORDER BY t.active DESC, pt.role IS NULL, t.name LIMIT 1) AS first_tag_role,
       (SELECT MAX(i.on_date) FROM interaction i WHERE i.person_id = p.id AND i.counts_as_contact = 1) AS last_contact,
       r.next_due, r.snoozed_until, r.active AS rule_active,
       (SELECT l.name FROM relationship rel JOIN relation_label l ON l.id = rel.b_label_id
        WHERE rel.a_id IS NULL AND rel.b_id = p.id ORDER BY rel.created_at DESC LIMIT 1) AS rel_me,
       (SELECT o.name || char(31) || l.name FROM relationship rel
        JOIN person o ON o.id = CASE WHEN rel.a_id = p.id THEN rel.b_id ELSE rel.a_id END
        JOIN relation_label l ON l.id = CASE WHEN rel.a_id = p.id THEN rel.a_label_id ELSE rel.b_label_id END
        WHERE (rel.a_id = p.id OR (rel.b_id = p.id AND rel.a_id IS NOT NULL)) AND TRIM(COALESCE(o.name, '')) <> ''
        ORDER BY rel.created_at DESC LIMIT 1) AS rel_other,
       (SELECT k.value FROM link k WHERE k.person_id = p.id AND k.kind = 'phone' ORDER BY k.rowid LIMIT 1) AS phone
     FROM person p LEFT JOIN reminder_rule r ON r.person_id = p.id
     WHERE ${where.join(' AND ')}
     ORDER BY ${ORDER[q.sort ?? 'added']}`,
    params,
  );
  if (rows.length && q.fieldIds?.length) {
    const values = await db().getAllAsync<{ person_id: string; field_id: string; value: string }>(
      `SELECT person_id, field_id, value FROM field_value WHERE field_id IN (${q.fieldIds.map(() => '?').join(', ')})`,
      q.fieldIds,
    );
    const byPerson = new Map<string, Record<string, string>>();
    for (const v of values) byPerson.set(v.person_id, { ...byPerson.get(v.person_id), [v.field_id]: v.value });
    for (const row of rows) row.fields = byPerson.get(row.id);
  }
  return rows;
}

// Links

export async function phoneAndEmailLinks(): Promise<Pick<Link, 'person_id' | 'kind' | 'value'>[]> {
  return db().getAllAsync("SELECT person_id, kind, value FROM link WHERE kind IN ('phone', 'email')");
}

export async function addLink(personId: string, kind: LinkKind, value: string, label?: string | null): Promise<void> {
  await db().runAsync(
    'INSERT INTO link (id, person_id, kind, value, label) VALUES (?, ?, ?, ?, ?)',
    uuidv7(),
    personId,
    kind,
    value.trim(),
    label?.trim() || null,
  );
  emitDataChanged();
}

export async function updateLink(id: string, kind: LinkKind, value: string, label?: string | null): Promise<void> {
  await db().runAsync(
    'UPDATE link SET kind = ?, value = ?, label = ? WHERE id = ?',
    kind,
    value.trim(),
    label?.trim() || null,
    id,
  );
  emitDataChanged();
}

export async function deleteLink(id: string): Promise<void> {
  await db().runAsync('DELETE FROM link WHERE id = ?', id);
  emitDataChanged();
}

// Interactions

export type InteractionInput = {
  on_date: ISODate;
  kind: InteractionKind;
  note?: string | null;
  counts_as_contact?: boolean;
};

export async function addInteraction(personId: string, input: InteractionInput): Promise<void> {
  await db().runAsync(
    'INSERT INTO interaction (id, person_id, on_date, kind, note, counts_as_contact) VALUES (?, ?, ?, ?, ?, ?)',
    uuidv7(),
    personId,
    input.on_date,
    input.kind,
    input.note?.trim() || null,
    input.counts_as_contact === false ? 0 : 1,
  );
  await syncRuleToContacts(personId);
  emitDataChanged();
}

/** Saves an edited entry. The reminder only moves when the edit changes the latest contact date. */
export async function updateInteraction(interaction: Interaction, input: InteractionInput): Promise<void> {
  const before = await lastContactDate(interaction.person_id);
  await db().runAsync(
    'UPDATE interaction SET on_date = ?, kind = ?, note = ?, counts_as_contact = ? WHERE id = ?',
    input.on_date,
    input.kind,
    input.note?.trim() || null,
    input.counts_as_contact === false ? 0 : 1,
    interaction.id,
  );
  if ((await lastContactDate(interaction.person_id)) !== before) await syncRuleToContacts(interaction.person_id);
  emitDataChanged();
}

export async function deleteInteraction(interaction: Interaction): Promise<void> {
  await db().runAsync('DELETE FROM interaction WHERE id = ?', interaction.id);
  await syncRuleToContacts(interaction.person_id);
  emitDataChanged();
}

export function logContactToday(personId: string, kind: InteractionKind = 'other'): Promise<void> {
  return addInteraction(personId, { on_date: todayISO(), kind, counts_as_contact: true });
}
