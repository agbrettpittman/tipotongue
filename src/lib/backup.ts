import { Directory, File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

import { db } from '@/db/client';
import { MIGRATIONS } from '@/db/migrations';
import { getSettings, setSetting } from '@/db/settings';

import { emitDataChanged } from './events';
import { photosDir } from './photos';

const FORMAT = 'tipotongue-backup';
const PREFIX = 'tipotongue-backup-';
const KEEP = 14;
const AUTO_INTERVAL_MS = 24 * 3_600_000;

// Child tables last so restore can insert in this order and delete in reverse.
const TABLES = [
  'person',
  'field_def',
  'tag',
  'relation_label',
  'field_value',
  'person_tag',
  'link',
  'interaction',
  'reminder_rule',
  'relationship',
  'setting',
];
// Device-specific settings that shouldn't travel with a backup.
const LOCAL_SETTINGS = ['backup_dir_uri', 'last_backup_at', 'notifications_asked', 'update_checked_at', 'update_latest'];

type Row = Record<string, string | number | null>;

export type BackupFile = {
  format: typeof FORMAT;
  version: 1;
  schema_version: number;
  exported_at: string;
  tables: Record<string, Row[]>;
  photos: Record<string, string>;
};

const fileName = (uri: string) => decodeURIComponent(uri).split('/').pop() ?? uri;

export async function buildBackup(): Promise<BackupFile> {
  const tables: Record<string, Row[]> = {};
  for (const table of TABLES) {
    tables[table] = await db().getAllAsync<Row>(`SELECT * FROM ${table}`);
  }
  tables.setting = tables.setting.filter((r) => !LOCAL_SETTINGS.includes(String(r.key)));

  const photos: Record<string, string> = {};
  for (const person of tables.person) {
    const path = person.photo_path ? String(person.photo_path) : null;
    if (!path) continue;
    const file = new File(path);
    if (!file.exists) {
      person.photo_path = null;
      continue;
    }
    const name = fileName(path);
    photos[name] = await file.base64();
    person.photo_path = name;
  }

  return {
    format: FORMAT,
    version: 1,
    schema_version: MIGRATIONS.length,
    exported_at: new Date().toISOString(),
    tables,
    photos,
  };
}

function backupName(date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${PREFIX}${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}.json`;
}

/** Writes a backup into the user's chosen folder and keeps the newest KEEP files. */
export async function writeBackupToFolder(dirUri: string): Promise<string> {
  const dir = new Directory(dirUri);
  const name = backupName();
  // SAF names a second file "… (1).json" instead of replacing one from the same minute.
  for (const e of dir.list()) if (e instanceof File && e.name === name) e.delete();
  const file = dir.createFile(name, 'application/json');
  await file.write(JSON.stringify(await buildBackup()));
  await setSetting('last_backup_at', new Date().toISOString());

  const old = dir
    .list()
    .filter((e): e is File => e instanceof File && e.name.startsWith(PREFIX))
    .sort((a, b) => (a.name < b.name ? 1 : -1))
    .slice(KEEP);
  for (const f of old) {
    try {
      f.delete();
    } catch {
      // Leave files we can't delete.
    }
  }
  return name;
}

export async function pickBackupFolder(): Promise<string | null> {
  try {
    const dir = await Directory.pickDirectoryAsync();
    await setSetting('backup_dir_uri', dir.uri);
    emitDataChanged();
    return dir.uri;
  } catch {
    return null;
  }
}

let autoRun: Promise<void> | null = null;

/** Runs on app open; silently skips if no folder is set or the last backup is recent. */
export function autoBackupIfDue(): Promise<void> {
  autoRun ??= runAutoBackup().finally(() => {
    autoRun = null;
  });
  return autoRun;
}

async function runAutoBackup(): Promise<void> {
  const settings = await getSettings();
  if (!settings.backup_dir_uri) return;
  const last = settings.last_backup_at ? Date.parse(settings.last_backup_at) : 0;
  if (Date.now() - last < AUTO_INTERVAL_MS) return;
  try {
    await writeBackupToFolder(settings.backup_dir_uri);
  } catch (e) {
    console.warn('Automatic backup failed', e);
  }
}

export async function shareBackup(): Promise<void> {
  const file = new File(Paths.cache, backupName());
  if (file.exists) file.delete();
  file.create();
  await file.write(JSON.stringify(await buildBackup()));
  await Sharing.shareAsync(file.uri, { mimeType: 'application/json', dialogTitle: 'Export Tipotongue backup' });
}

export function validateBackup(data: unknown): BackupFile {
  const b = data as BackupFile;
  if (!b || b.format !== FORMAT || typeof b.tables !== 'object' || !Array.isArray(b.tables.person)) {
    throw new Error('This file is not a Tipotongue backup.');
  }
  if (b.schema_version > MIGRATIONS.length) {
    throw new Error('This backup is from a newer version of the app. Update the app first.');
  }
  return b;
}

export async function pickBackupFile(): Promise<BackupFile | null> {
  const picked = await File.pickFileAsync({ mimeTypes: ['application/json', 'application/octet-stream', '*/*'] });
  if (picked.canceled || !picked.result) return null;
  return validateBackup(JSON.parse(await picked.result.text()));
}

/** Replaces all data. Writes a safety backup of the current data first. */
export async function restoreBackup(backup: BackupFile): Promise<void> {
  const settings = await getSettings();
  const safety = new File(Paths.cache, `${PREFIX}before-restore.json`);
  if (safety.exists) safety.delete();
  safety.create();
  await safety.write(JSON.stringify(await buildBackup()));
  if (settings.backup_dir_uri) {
    try {
      await writeBackupToFolder(settings.backup_dir_uri);
    } catch {
      // The cache copy still exists.
    }
  }

  const dir = photosDir();
  const photoUris: Record<string, string> = {};
  for (const [name, b64] of Object.entries(backup.photos ?? {})) {
    const file = new File(dir, name);
    if (file.exists) file.delete();
    file.create();
    await file.write(b64, { encoding: 'base64' });
    photoUris[name] = file.uri;
  }

  const database = db();
  await database.withTransactionAsync(async () => {
    // relation_label.pair_id can point at a label inserted after it.
    await database.execAsync('PRAGMA defer_foreign_keys = ON');
    for (const table of [...TABLES].reverse()) {
      // A backup from before a table existed keeps what's here (e.g. the starter relationship labels).
      if (!backup.tables[table]) continue;
      if (table === 'setting') {
        await database.runAsync(
          `DELETE FROM setting WHERE key NOT IN (${LOCAL_SETTINGS.map(() => '?').join(', ')})`,
          LOCAL_SETTINGS,
        );
      } else {
        await database.runAsync(`DELETE FROM ${table}`);
      }
    }
    for (const table of TABLES) {
      const columns = (await database.getAllAsync<{ name: string }>(`PRAGMA table_info(${table})`)).map((c) => c.name);
      for (const raw of backup.tables[table] ?? []) {
        const row = { ...raw };
        if (table === 'person' && row.photo_path) row.photo_path = photoUris[String(row.photo_path)] ?? null;
        if (table === 'setting' && LOCAL_SETTINGS.includes(String(row.key))) continue;
        const keys = Object.keys(row).filter((k) => columns.includes(k));
        await database.runAsync(
          `INSERT OR REPLACE INTO ${table} (${keys.join(', ')}) VALUES (${keys.map(() => '?').join(', ')})`,
          keys.map((k) => row[k]),
        );
      }
    }
  });

  const keep = new Set(Object.values(photoUris).map(fileName));
  for (const entry of dir.list()) {
    if (entry instanceof File && !keep.has(entry.name)) entry.delete();
  }
  emitDataChanged();
}
