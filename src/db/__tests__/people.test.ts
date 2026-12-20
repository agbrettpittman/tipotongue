import { deletePeople } from '../people';

const mockPeople = new Map<string, string | null>();
const mockStatements: string[] = [];
let mockInTransaction = false;

jest.mock('@/lib/events', () => ({ emitDataChanged: jest.fn() }));
jest.mock('../reminders', () => ({ syncRuleToContacts: jest.fn() }));
jest.mock('../client', () => ({
  nowIso: () => '2026-12-19T00:00:00.000Z',
  db: () => ({
    withTransactionAsync: async (fn: () => Promise<void>) => {
      mockInTransaction = true;
      await fn();
      mockInTransaction = false;
    },
    getAllAsync: async (_sql: string, ids: string[]) =>
      ids.filter((id) => mockPeople.get(id)).map((id) => ({ photo_path: mockPeople.get(id) })),
    runAsync: async (sql: string, ids: string[]) => {
      if (!mockInTransaction) throw new Error('outside transaction');
      mockStatements.push(sql);
      for (const id of ids) mockPeople.delete(id);
    },
  }),
}));

beforeEach(() => {
  mockPeople.clear();
  mockStatements.length = 0;
});

test('deletes hundreds of people in batches and returns their photos', async () => {
  const ids = Array.from({ length: 450 }, (_, i) => `p${i}`);
  for (const id of ids) mockPeople.set(id, id === 'p7' || id === 'p300' ? `file:///photos/${id}.jpg` : null);
  mockPeople.set('keep', null);

  const photos = await deletePeople(ids);

  expect([...mockPeople.keys()]).toEqual(['keep']);
  expect(mockStatements).toHaveLength(3);
  expect(photos).toEqual(['file:///photos/p7.jpg', 'file:///photos/p300.jpg']);
});

test('deleting nobody does nothing', async () => {
  expect(await deletePeople([])).toEqual([]);
  expect(mockStatements).toHaveLength(0);
});
