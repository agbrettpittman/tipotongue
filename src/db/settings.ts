import { db } from './client';

export type SettingKey =
  | 'digest_time'
  | 'default_interval_value'
  | 'default_interval_unit'
  | 'default_jitter'
  | 'last_place'
  | 'last_tags'
  | 'backup_dir_uri'
  | 'last_backup_at'
  | 'notifications_asked'
  | 'update_checked_at'
  | 'update_latest'
  | 'subtitle_config';

export const DEFAULTS: Record<SettingKey, string | null> = {
  digest_time: '09:00',
  default_interval_value: '1',
  default_interval_unit: 'month',
  default_jitter: '5',
  last_place: null,
  last_tags: '[]',
  backup_dir_uri: null,
  last_backup_at: null,
  notifications_asked: null,
  update_checked_at: null,
  update_latest: null,
  subtitle_config: null,
};

export async function getSetting(key: SettingKey): Promise<string | null> {
  const row = await db().getFirstAsync<{ value: string | null }>('SELECT value FROM setting WHERE key = ?', key);
  return row ? row.value : DEFAULTS[key];
}

export async function getSettings(): Promise<Record<SettingKey, string | null>> {
  const rows = await db().getAllAsync<{ key: SettingKey; value: string | null }>('SELECT key, value FROM setting');
  const result = { ...DEFAULTS };
  for (const r of rows) if (r.key in result) result[r.key] = r.value;
  return result;
}

export async function setSetting(key: SettingKey, value: string | null): Promise<void> {
  await db().runAsync(
    'INSERT INTO setting (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
    key,
    value,
  );
}
