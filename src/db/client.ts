import { openDatabaseSync, type SQLiteDatabase } from 'expo-sqlite';

import { migrate } from './migrations';

export const DB_NAME = 'tipotongue.db';

let instance: SQLiteDatabase | null = null;
let ready: Promise<SQLiteDatabase> | null = null;

export function db(): SQLiteDatabase {
  if (!instance) instance = openDatabaseSync(DB_NAME);
  return instance;
}

export function initDb(): Promise<SQLiteDatabase> {
  if (!ready) ready = migrate(db()).then(() => db());
  return ready;
}

export const nowIso = () => new Date().toISOString();
