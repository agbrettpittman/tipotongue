import { mergeTag, setPersonTags, setTagActive } from '../tags';

const mockRuns: unknown[][] = [];
let mockBefore: { id: string; name: string }[] = [];
const mockNames: Record<string, string> = { church: 'Church', gym: 'Gym', work: 'Work' };

jest.mock('@/lib/events', () => ({ emitDataChanged: jest.fn() }));
jest.mock('../client', () => ({
  db: () => ({
    withTransactionAsync: async (fn: () => Promise<void>) => fn(),
    runAsync: async (...args: unknown[]) => {
      mockRuns.push(args);
    },
    getAllAsync: async (sql: string, ...args: string[]) => {
      if (sql.includes('FROM person_tag')) return mockBefore;
      if (sql.includes('FROM tag WHERE id IN')) return args.map((id) => ({ id, name: mockNames[id] }));
      return [];
    },
  }),
}));

beforeEach(() => {
  mockRuns.length = 0;
  mockBefore = [];
});

const memberships = () => mockRuns.filter((r) => String(r[0]).includes('person_tag'));
const logged = () => mockRuns.filter((r) => String(r[0]).includes('INSERT INTO interaction')).map((r) => r[4]);

test('saves each circle with its role, blank roles as none', async () => {
  await setPersonTags('p1', [{ id: 'church', role: ' Pastor ' }, { id: 'gym', role: '' }, { id: 'work' }]);
  const rows = memberships();
  expect(rows[0]).toEqual(['DELETE FROM person_tag WHERE person_id = ?', 'p1']);
  expect(rows.slice(1).map((r) => r.slice(1))).toEqual([
    ['p1', 'church', 'Pastor'],
    ['p1', 'gym', null],
    ['p1', 'work', null],
  ]);
});

test('merging circles keeps roles', async () => {
  await mergeTag('old', 'new');
  expect(String(mockRuns[0][0])).toContain('SELECT person_id, ?, role FROM person_tag');
});

test('joining and leaving are logged on the timeline, not counted as contact', async () => {
  mockBefore = [{ id: 'church', name: 'Church' }];
  await setPersonTags('p1', [{ id: 'gym' }]);
  expect(logged()).toEqual(['Joined Gym', 'Left Church']);
  expect(String(mockRuns.find((r) => String(r[0]).includes('INSERT INTO interaction'))?.[0])).toContain("'circle', ?, 0)");
});

test('turning a circle inactive also stops suggesting it', async () => {
  await setTagActive('old', false);
  expect(mockRuns[0]).toEqual(['UPDATE tag SET active = 0, suggested = 0 WHERE id = ?', 'old']);
  await setTagActive('old', true);
  expect(mockRuns[1]).toEqual(['UPDATE tag SET active = 1 WHERE id = ?', 'old']);
});
