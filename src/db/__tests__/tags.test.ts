import { mergeTag, setPersonTags } from '../tags';

const mockRuns: unknown[][] = [];

jest.mock('@/lib/events', () => ({ emitDataChanged: jest.fn() }));
jest.mock('../client', () => ({
  db: () => ({
    withTransactionAsync: async (fn: () => Promise<void>) => fn(),
    runAsync: async (...args: unknown[]) => {
      mockRuns.push(args);
    },
  }),
}));

beforeEach(() => {
  mockRuns.length = 0;
});

test('saves each circle with its role, blank roles as none', async () => {
  await setPersonTags('p1', [{ id: 'church', role: ' Pastor ' }, { id: 'gym', role: '' }, { id: 'work' }]);
  expect(mockRuns[0]).toEqual(['DELETE FROM person_tag WHERE person_id = ?', 'p1']);
  expect(mockRuns.slice(1).map((r) => r.slice(1))).toEqual([
    ['p1', 'church', 'Pastor'],
    ['p1', 'gym', null],
    ['p1', 'work', null],
  ]);
});

test('merging circles keeps roles', async () => {
  await mergeTag('old', 'new');
  expect(String(mockRuns[0][0])).toContain('SELECT person_id, ?, role FROM person_tag');
});
