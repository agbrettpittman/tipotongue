import type { SQLiteDatabase } from 'expo-sqlite';

import type { FieldType } from './types';

type SeedField = [id: string, name: string, type: FieldType, section: string, options?: string[]];

const SEED_FIELDS: SeedField[] = [
  ['f-hair', 'Hair', 'choice', 'Appearance', ['Blonde', 'Brown', 'Black', 'Red', 'Gray', 'White', 'Bald', 'Dyed']],
  ['f-eyes', 'Eyes', 'choice', 'Appearance', ['Brown', 'Blue', 'Green', 'Hazel', 'Gray']],
  ['f-skin', 'Skin', 'choice', 'Appearance', ['Fair', 'Light', 'Medium', 'Olive', 'Tan', 'Brown', 'Dark']],
  ['f-build', 'Height / build', 'text', 'Appearance'],
  [
    'f-style',
    'Clothing style',
    'multi_choice',
    'Appearance',
    ['Alternative', 'Athletic', 'Business', 'Casual', 'Preppy', 'Outdoorsy', 'Trendy', 'Vintage'],
  ],
  ['f-features', 'Distinguishing features', 'long_text', 'Appearance'],
  ['f-job', 'Job', 'long_text', 'Life'],
  ['f-hobbies', 'Hobbies', 'list', 'Life'],
  ['f-family', 'Family', 'long_text', 'Life'],
  ['f-food-likes', 'Food likes', 'list', 'Preferences'],
  ['f-food-dislikes', 'Food dislikes', 'list', 'Preferences'],
];

const esc = (s: string) => `'${s.replace(/'/g, "''")}'`;

const seedSql = SEED_FIELDS.map(
  ([id, name, type, section, options], i) =>
    `INSERT INTO field_def (id, name, type, options, section, sort_order, suggested, archived)
     VALUES (${esc(id)}, ${esc(name)}, ${esc(type)}, ${options ? esc(JSON.stringify(options)) : 'NULL'}, ${esc(section)}, ${i}, 1, 0);`,
).join('\n');

// [id, name, pair id]; a label with no pair defaults to itself on the other side.
const SEED_LABELS: [string, string, string?][] = [
  ['rl-friend', 'Friend'],
  ['rl-partner', 'Partner'],
  ['rl-spouse', 'Spouse'],
  ['rl-sibling', 'Sibling'],
  ['rl-parent', 'Parent', 'rl-child'],
  ['rl-child', 'Child', 'rl-parent'],
  ['rl-relative', 'Relative'],
  ['rl-coworker', 'Coworker'],
  ['rl-boss', 'Boss', 'rl-employee'],
  ['rl-employee', 'Employee', 'rl-boss'],
  ['rl-roommate', 'Roommate'],
  ['rl-neighbor', 'Neighbor'],
];

const seedLabelsSql = [
  ...SEED_LABELS.map(([id, name]) => `INSERT INTO relation_label (id, name) VALUES (${esc(id)}, ${esc(name)});`),
  ...SEED_LABELS.filter(([, , pair]) => pair).map(
    ([id, , pair]) => `UPDATE relation_label SET pair_id = ${esc(pair!)} WHERE id = ${esc(id)};`,
  ),
].join('\n');

/** Ordered; never edit one that has shipped. Index + 1 = user_version after it runs. */
export const MIGRATIONS: string[] = [
  `
  CREATE TABLE person (
    id TEXT PRIMARY KEY NOT NULL,
    name TEXT,
    description TEXT,
    met_on TEXT,
    met_on_approx INTEGER NOT NULL DEFAULT 0,
    met_place TEXT,
    met_lat REAL,
    met_lng REAL,
    notes TEXT,
    photo_source TEXT NOT NULL DEFAULT 'none',
    photo_path TEXT,
    photo_refreshed_at TEXT,
    phone_contact_id TEXT,
    archived INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE field_def (
    id TEXT PRIMARY KEY NOT NULL,
    name TEXT NOT NULL COLLATE NOCASE UNIQUE,
    type TEXT NOT NULL,
    options TEXT,
    section TEXT,
    sort_order INTEGER NOT NULL DEFAULT 0,
    suggested INTEGER NOT NULL DEFAULT 0,
    archived INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE field_value (
    person_id TEXT NOT NULL REFERENCES person(id) ON DELETE CASCADE,
    field_id TEXT NOT NULL REFERENCES field_def(id) ON DELETE CASCADE,
    value TEXT NOT NULL,
    PRIMARY KEY (person_id, field_id)
  );

  CREATE TABLE tag (
    id TEXT PRIMARY KEY NOT NULL,
    name TEXT NOT NULL COLLATE NOCASE UNIQUE,
    color TEXT
  );

  CREATE TABLE person_tag (
    person_id TEXT NOT NULL REFERENCES person(id) ON DELETE CASCADE,
    tag_id TEXT NOT NULL REFERENCES tag(id) ON DELETE CASCADE,
    PRIMARY KEY (person_id, tag_id)
  );

  CREATE TABLE link (
    id TEXT PRIMARY KEY NOT NULL,
    person_id TEXT NOT NULL REFERENCES person(id) ON DELETE CASCADE,
    kind TEXT NOT NULL,
    value TEXT NOT NULL,
    label TEXT
  );

  CREATE TABLE interaction (
    id TEXT PRIMARY KEY NOT NULL,
    person_id TEXT NOT NULL REFERENCES person(id) ON DELETE CASCADE,
    on_date TEXT NOT NULL,
    kind TEXT NOT NULL,
    note TEXT,
    counts_as_contact INTEGER NOT NULL DEFAULT 1
  );

  CREATE TABLE reminder_rule (
    person_id TEXT PRIMARY KEY NOT NULL REFERENCES person(id) ON DELETE CASCADE,
    interval_value INTEGER NOT NULL,
    interval_unit TEXT NOT NULL,
    jitter_days INTEGER NOT NULL DEFAULT 0,
    anchor_date TEXT NOT NULL,
    next_due TEXT NOT NULL,
    snoozed_until TEXT,
    active INTEGER NOT NULL DEFAULT 1
  );

  CREATE TABLE setting (
    key TEXT PRIMARY KEY NOT NULL,
    value TEXT
  );

  CREATE INDEX idx_field_value_field ON field_value(field_id);
  CREATE INDEX idx_person_tag_tag ON person_tag(tag_id);
  CREATE INDEX idx_link_person ON link(person_id);
  CREATE INDEX idx_interaction_person ON interaction(person_id, on_date);

  ${seedSql}
  `,
  `
  CREATE TABLE relation_label (
    id TEXT PRIMARY KEY NOT NULL,
    name TEXT NOT NULL COLLATE NOCASE UNIQUE,
    pair_id TEXT REFERENCES relation_label(id) ON DELETE SET NULL
  );

  CREATE TABLE relationship (
    id TEXT PRIMARY KEY NOT NULL,
    a_id TEXT REFERENCES person(id) ON DELETE CASCADE,
    b_id TEXT NOT NULL REFERENCES person(id) ON DELETE CASCADE,
    a_label_id TEXT NOT NULL REFERENCES relation_label(id) ON DELETE CASCADE,
    b_label_id TEXT NOT NULL REFERENCES relation_label(id) ON DELETE CASCADE,
    note TEXT,
    created_at TEXT NOT NULL,
    CHECK (a_id IS NULL OR a_id <> b_id)
  );

  CREATE INDEX idx_relationship_a ON relationship(a_id);
  CREATE INDEX idx_relationship_b ON relationship(b_id);
  CREATE INDEX idx_relationship_a_label ON relationship(a_label_id);
  CREATE INDEX idx_relationship_b_label ON relationship(b_label_id);

  ${seedLabelsSql}
  `,
  `
  ALTER TABLE person_tag ADD COLUMN role TEXT;
  `,
  `
  ALTER TABLE tag ADD COLUMN active INTEGER NOT NULL DEFAULT 1;
  ALTER TABLE tag ADD COLUMN suggested INTEGER NOT NULL DEFAULT 1;
  `,
];

export async function migrate(db: SQLiteDatabase): Promise<void> {
  await db.execAsync('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
  const row = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  let version = row?.user_version ?? 0;
  while (version < MIGRATIONS.length) {
    const sql = MIGRATIONS[version];
    const next = version + 1;
    await db.withTransactionAsync(async () => {
      await db.execAsync(sql);
      await db.execAsync(`PRAGMA user_version = ${next}`);
    });
    version = next;
  }
}
