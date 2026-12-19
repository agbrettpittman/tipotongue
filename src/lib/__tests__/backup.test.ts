import { autoBackupIfDue, type BackupFile, restoreBackup, writeBackupToFolder } from '../backup';

const mockFolder: string[] = [];
let mockWrites = 0;
const mockSql: string[] = [];
const mockSettings: Record<string, string | null> = {};

jest.mock('expo-file-system', () => {
  class File {
    name: string;
    constructor(fileName: string) {
      this.name = fileName;
    }
    get exists() {
      return mockFolder.includes(this.name);
    }
    async write() {
      mockWrites++;
      await new Promise((r) => setTimeout(r, 0));
    }
    delete() {
      mockFolder.splice(mockFolder.indexOf(this.name), 1);
    }
    create() {}
  }
  class Directory {
    list() {
      return mockFolder.map((n) => new File(n));
    }
    createFile(name: string) {
      // Mirrors SAF: an existing name gets a " (1)" suffix rather than being replaced.
      const unique = mockFolder.includes(name) ? name.replace('.json', ' (1).json') : name;
      mockFolder.push(unique);
      return new File(unique);
    }
  }
  return { File, Directory, Paths: { cache: 'cache' } };
});
jest.mock('expo-sharing', () => ({}));
jest.mock('../photos', () => ({ photosDir: () => ({ list: () => [] }) }));
jest.mock('@/db/migrations', () => ({ MIGRATIONS: [1] }));
jest.mock('@/db/client', () => ({
  db: () => ({
    getAllAsync: jest.fn(async () => []),
    execAsync: jest.fn(async () => {}),
    runAsync: jest.fn(async (sql: string) => {
      mockSql.push(sql);
    }),
    withTransactionAsync: (fn: () => Promise<void>) => fn(),
  }),
}));
jest.mock('@/db/settings', () => ({
  getSettings: jest.fn(async () => ({ ...mockSettings })),
  setSetting: jest.fn(async (key: string, value: string | null) => {
    mockSettings[key] = value;
  }),
}));

beforeEach(() => {
  mockFolder.length = 0;
  mockWrites = 0;
  mockSql.length = 0;
  for (const k of Object.keys(mockSettings)) delete mockSettings[k];
  mockSettings.backup_dir_uri = 'content://folder';
});

test('a second backup in the same minute replaces the first', async () => {
  jest.useFakeTimers({ now: new Date(2026, 11, 6, 18, 9, 30), doNotFake: ['setTimeout'] });
  const first = await writeBackupToFolder('content://folder');
  const second = await writeBackupToFolder('content://folder');
  expect(second).toBe(first);
  expect(mockFolder).toEqual([first]);
  jest.useRealTimers();
});

test('overlapping automatic backups write once', async () => {
  await Promise.all([autoBackupIfDue(), autoBackupIfDue(), autoBackupIfDue()]);
  expect(mockWrites).toBe(1);
  await autoBackupIfDue();
  expect(mockWrites).toBe(1);
});

test('restoring a backup from before a table existed leaves that table alone', async () => {
  delete mockSettings.backup_dir_uri;
  const v1Tables = ['person', 'field_def', 'tag', 'field_value', 'person_tag', 'link', 'interaction', 'reminder_rule', 'setting'];
  const old: BackupFile = {
    format: 'tipotongue-backup',
    version: 1,
    schema_version: 1,
    exported_at: '',
    photos: {},
    tables: Object.fromEntries(v1Tables.map((t) => [t, []])),
  };
  await restoreBackup(old);
  expect(mockSql).toContain('DELETE FROM person');
  expect(mockSql.some((q) => q.includes('relation_label') || q.includes('relationship'))).toBe(false);
});
