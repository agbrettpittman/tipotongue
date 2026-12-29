import { updateInteraction } from '../people';
import { syncRuleToContacts } from '../reminders';
import type { Interaction } from '../types';

const mockRuns: unknown[][] = [];
let mockLast: (string | null)[] = [];

jest.mock('@/lib/events', () => ({ emitDataChanged: jest.fn() }));
jest.mock('../reminders', () => ({
  syncRuleToContacts: jest.fn(),
  lastContactDate: async () => mockLast.shift(),
}));
jest.mock('../client', () => ({
  db: () => ({
    runAsync: async (...args: unknown[]) => {
      mockRuns.push(args);
    },
  }),
}));

const entry: Interaction = { id: 'i1', person_id: 'p1', on_date: '2026-12-01', kind: 'text', note: null, counts_as_contact: 1 };

beforeEach(() => {
  mockRuns.length = 0;
  jest.mocked(syncRuleToContacts).mockClear();
});

test('editing a note saves it and leaves the reminder (and any snooze) alone', async () => {
  mockLast = ['2026-12-01', '2026-12-01'];
  await updateInteraction(entry, { on_date: '2026-12-01', kind: 'call', note: ' New job ', counts_as_contact: true });
  expect(mockRuns[0].slice(1)).toEqual(['2026-12-01', 'call', 'New job', 1, 'i1']);
  expect(syncRuleToContacts).not.toHaveBeenCalled();
});

test('an edit that changes the latest contact date moves the reminder', async () => {
  mockLast = ['2026-12-01', '2026-11-20'];
  await updateInteraction(entry, { on_date: '2026-11-20', kind: 'text', counts_as_contact: true });
  expect(syncRuleToContacts).toHaveBeenCalledWith('p1');
});
