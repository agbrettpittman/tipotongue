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
