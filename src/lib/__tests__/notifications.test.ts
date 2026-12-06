import { rescheduleDigests } from '../notifications';

const mockLog: string[] = [];
const mockTick = () => new Promise((r) => setTimeout(r, 0));

jest.mock('expo-notifications', () => ({
  AndroidImportance: { DEFAULT: 3 },
  SchedulableTriggerInputTypes: { DATE: 'date' },
  setNotificationChannelAsync: jest.fn(async () => {}),
  getPermissionsAsync: jest.fn(async () => ({ granted: true })),
  cancelAllScheduledNotificationsAsync: jest.fn(async () => {
    mockLog.push('cancel');
    await mockTick();
  }),
  scheduleNotificationAsync: jest.fn(async (req: { identifier: string }) => {
    mockLog.push(req.identifier);
    await mockTick();
  }),
}));

jest.mock('@/db/settings', () => ({
  getSetting: jest.fn(async () => '23:59'),
  setSetting: jest.fn(async () => {}),
}));

jest.mock('@/db/reminders', () => ({
  listActiveRules: jest.fn(async () => [
    { name: 'Marcus', description: null, met_place: null, met_on: null, first_tag: null, created_at: '2026-01-01', next_due: '2020-01-01', snoozed_until: null },
  ]),
}));

beforeEach(() => {
  mockLog.length = 0;
});

test('overlapping calls run one after another instead of interleaving', async () => {
  await Promise.all([rescheduleDigests(), rescheduleDigests(), rescheduleDigests()]);

  const cancels = mockLog.flatMap((e, i) => (e === 'cancel' ? [i] : []));
  // The first run, plus one rerun for the calls made while it was going.
  expect(cancels).toHaveLength(2);
  const firstRun = mockLog.slice(0, cancels[1]);
  const secondRun = mockLog.slice(cancels[1]);
  expect(secondRun).toEqual(firstRun);
});

test('each day and fallback has a stable identifier', async () => {
  await rescheduleDigests();
  const ids = mockLog.filter((e) => e !== 'cancel');
  expect(new Set(ids).size).toBe(ids.length);
  expect(ids.every((id) => /^(digest-\d{4}-\d{2}-\d{2}|fallback-\d)$/.test(id))).toBe(true);
  expect(ids.filter((id) => id.startsWith('fallback-'))).toHaveLength(8);
});
