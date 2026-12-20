import { DEFAULT_SUBTITLE, type FieldInfo, listTitles, parseSubtitleConfig, type SubtitleConfig } from '../subtitle';

jest.mock('@/db/client', () => ({ db: jest.fn() }));

const today = '2026-12-20';
const base = { created_at: '2026-12-01T10:00:00.000Z' };
const only = (...keys: SubtitleConfig['items'][number]['key'][]): SubtitleConfig => ({
  circle: false,
  items: keys.map((key) => ({ key, on: true })),
});

test('circle first, then the first source the person has', () => {
  const p = { ...base, name: 'Ava Lee', first_tag: 'Gym', rel_other: 'Liam Okafor\u001fGirlfriend', met_place: 'RLC' };
  expect(listTitles(p, DEFAULT_SUBTITLE, new Map(), today)).toEqual({ title: 'Ava Lee', subtitle: 'Gym · Liam’s girlfriend' });
  expect(listTitles({ ...p, description: 'Red hair' }, DEFAULT_SUBTITLE, new Map(), today).subtitle).toBe('Gym · Red hair');
  expect(listTitles({ ...base, name: 'Zed' }, DEFAULT_SUBTITLE, new Map(), today).subtitle).toBeNull();
});

test('each source reads naturally', () => {
  const p = {
    ...base,
    name: 'Liam',
    rel_me: 'Brother',
    met_on: '2025-04-10',
    met_on_approx: 1,
    met_place: 'RLC',
    last_contact: '2026-12-03',
    next_due: '2027-01-12',
    rule_active: 1,
    phone: '555-0101',
    notes: '- Loves sailing\n- Two kids',
  };
  const read = (key: SubtitleConfig['items'][number]['key']) => listTitles(p, only(key), new Map(), today).subtitle;
  expect(read('rel_me')).toBe('My brother');
  expect(read('met_place')).toBe('Met at RLC');
  expect(read('met_date')).toBe('Met ~Apr 2025');
  expect(read('last_contact')).toBe('Talked Dec 3');
  expect(read('next_reminder')).toBe('Reach out ~Jan 12, 2027');
  expect(read('phone')).toBe('555-0101');
  expect(read('notes')).toBe('Loves sailing');
  expect(listTitles({ ...p, rel_me: 'BFF' }, only('rel_me'), new Map(), today).subtitle).toBe('My BFF');
  expect(listTitles({ ...p, next_due: '2026-12-01' }, only('next_reminder'), new Map(), today).subtitle).toBe(
    'Reach out now',
  );
});

test('custom fields show their name and value', () => {
  const fields = new Map<string, FieldInfo>([
    ['hair', { name: 'Hair', type: 'multi_choice' }],
    ['job', { name: 'Job', type: 'text' }],
  ]);
  const p = { ...base, name: 'Ava', fields: { hair: '["Brown","Long"]', job: 'Nurse' } };
  expect(listTitles(p, only('field:hair'), fields, today).subtitle).toBe('Hair: Brown, Long');
  expect(listTitles(p, only('field:missing', 'field:job'), fields, today).subtitle).toBe('Job: Nurse');
});

test('turned-off sources are skipped, and nothing repeats the title', () => {
  const config: SubtitleConfig = {
    circle: true,
    items: [
      { key: 'description', on: false },
      { key: 'met_place', on: true },
      { key: 'phone', on: true },
    ],
  };
  const p = { ...base, name: 'Ava', description: 'Red hair', met_place: 'RLC', phone: '555' };
  expect(listTitles(p, config, new Map(), today).subtitle).toBe('Met at RLC');
  const unnamed = { ...base, description: 'Red hair', phone: '555' };
  expect(listTitles(unnamed, only('description', 'phone'), new Map(), today)).toEqual({ title: 'Red hair', subtitle: '555' });
  const byCircle = { ...base, first_tag: 'Gym' };
  expect(listTitles(byCircle, DEFAULT_SUBTITLE, new Map(), today).subtitle).toBeNull();
});

test('saved settings keep their order, drop junk, and pick up new sources', () => {
  const saved = JSON.stringify({ circle: false, items: [{ key: 'phone', on: false }, { key: 'bogus' }, { key: 'field:x' }] });
  const config = parseSubtitleConfig(saved);
  expect(config.circle).toBe(false);
  expect(config.items.slice(0, 2)).toEqual([
    { key: 'phone', on: false },
    { key: 'field:x', on: true },
  ]);
  expect(config.items).toHaveLength(DEFAULT_SUBTITLE.items.length + 1);
  expect(parseSubtitleConfig('not json')).toBe(DEFAULT_SUBTITLE);
  expect(parseSubtitleConfig(null)).toBe(DEFAULT_SUBTITLE);
});

test('a role in the circle reads as "Pastor at Church"', () => {
  const p = { ...base, name: 'Dan', first_tag: 'Church', first_tag_role: 'Pastor', rel_me: 'Friend' };
  expect(listTitles(p, DEFAULT_SUBTITLE, new Map(), today).subtitle).toBe('Pastor at Church · My friend');
  expect(listTitles({ ...p, first_tag_role: '  ' }, DEFAULT_SUBTITLE, new Map(), today).subtitle).toBe('Church · My friend');
});
