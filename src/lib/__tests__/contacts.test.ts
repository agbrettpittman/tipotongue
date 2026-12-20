import {
  contactName,
  deletePhoneContacts,
  describeContactPush,
  filterContacts,
  importableContacts,
  importContacts,
  isEmptyPush,
  planContactPush,
  splitName,
} from '../contacts';

const mockPhone: Record<string, { fullName?: string; image?: string; phones?: { number: string }[] }> = {};
const mockCreated: Record<string, unknown>[][] = [];
const mockLinked = new Set<string>();
const mockLocked = new Set<string>();

jest.mock('expo-contacts', () => ({
  requestPermissionsAsync: jest.fn(async () => ({ granted: true })),
  ContactField: { FULL_NAME: 'fullName', PHONES: 'phones', EMAILS: 'emails', IMAGE: 'image' },
  Contact: class {
    id: string;
    constructor(id: string) {
      this.id = id;
    }
    async delete() {
      if (!mockPhone[this.id] || mockLocked.has(this.id)) throw new Error('cannot delete');
      delete mockPhone[this.id];
    }
    async getDetails() {
      const c = mockPhone[this.id];
      if (!c) throw new Error('missing');
      return { phones: [], emails: [], ...c };
    }
  },
}));
jest.mock('../photos', () => ({
  storePhoto: jest.fn(async (_uri: string, seed: string) => `file:///photos/${seed}.jpg`),
}));
jest.mock('@/db/people', () => ({
  linkedContactIds: jest.fn(async () => new Set(mockLinked)),
  createPeople: jest.fn(async (inputs: Record<string, unknown>[]) => {
    if (inputs.length) mockCreated.push(inputs);
  }),
  updatePerson: jest.fn(),
}));

beforeEach(() => {
  for (const k of Object.keys(mockPhone)) delete mockPhone[k];
  mockCreated.length = 0;
  mockLinked.clear();
  mockLocked.clear();
});

test('importable contacts leave out linked ones and sort nameless last', () => {
  const list = importableContacts(
    [
      { id: '1', name: null, detail: '555-0100' },
      { id: '2', name: 'bea', detail: null },
      { id: '3', name: 'Al', detail: null },
      { id: '4', name: 'Cy', detail: null },
    ],
    new Set(['4']),
  );
  expect(list.map((c) => c.id)).toEqual(['3', '2', '1']);
});

test('importing creates linked people with names and contact photos', async () => {
  mockPhone.a = { fullName: 'Ann Lee', image: 'content://a/photo' };
  mockPhone.b = { fullName: 'Bo' };
  const progress: number[] = [];

  expect(await importContacts(['a', 'b'], (n) => progress.push(n))).toBe(2);
  expect(mockCreated.flat()).toEqual([
    {
      name: 'Ann Lee',
      phone_contact_id: 'a',
      photo_path: 'file:///photos/contact-a.jpg',
      photo_source: 'phone_contact',
      photo_refreshed_at: expect.any(String),
    },
    { name: 'Bo', phone_contact_id: 'b' },
  ]);
  expect(progress).toEqual([1, 2]);
});

test('a display name that is only the number or email counts as no name', () => {
  expect(contactName('555-0199', [{ number: '555-0199' }])).toBeNull();
  expect(contactName('a@b.co', [], [{ address: 'a@b.co' }])).toBeNull();
  expect(contactName('  Ann ', [{ number: '555-0100' }])).toBe('Ann');
  expect(contactName('', [])).toBeNull();
});

test('nameless contacts import without a name', async () => {
  mockPhone.n = { fullName: '555-0199', phones: [{ number: '555-0199' }] };
  await importContacts(['n']);
  expect(mockCreated.flat()).toEqual([{ name: null, phone_contact_id: 'n' }]);
});

test('importing skips linked, duplicate and deleted contacts', async () => {
  mockPhone.a = { fullName: 'Ann' };
  mockPhone.b = { fullName: 'Bo' };
  mockLinked.add('a');

  expect(await importContacts(['a', 'b', 'b', 'gone'])).toBe(1);
  expect(mockCreated.flat().map((p) => p.phone_contact_id)).toEqual(['b']);
});

test('large imports save in chunks', async () => {
  const ids = Array.from({ length: 120 }, (_, i) => `c${i}`);
  for (const id of ids) mockPhone[id] = { fullName: id };

  expect(await importContacts(ids)).toBe(120);
  expect(mockCreated.map((chunk) => chunk.length)).toEqual([50, 50, 20]);
});

test('unnamed contacts are hidden unless asked for, and search covers name and number', () => {
  const list = [
    { id: '1', name: 'Ava Lee', detail: '555-0101' },
    { id: '2', name: null, detail: '555-0199' },
    { id: '3', name: null, detail: null },
  ];
  expect(filterContacts(list, '', false).map((x) => x.id)).toEqual(['1']);
  expect(filterContacts(list, '', true).map((x) => x.id)).toEqual(['1', '2', '3']);
  expect(filterContacts(list, '0199', false)).toEqual([]);
  expect(filterContacts(list, '0199', true).map((x) => x.id)).toEqual(['2']);
  expect(filterContacts(list, 'ava', false).map((x) => x.id)).toEqual(['1']);
});

test('deleting phone contacts counts only the ones still there afterwards', async () => {
  mockPhone.a = { fullName: 'A' };
  mockPhone.b = { fullName: 'B' };
  mockPhone.c = { fullName: 'C' };
  mockLocked.add('c');
  expect(await deletePhoneContacts(['a', 'b', 'c', 'gone'])).toBe(1);
  expect(Object.keys(mockPhone)).toEqual(['c']);
  expect(await deletePhoneContacts([])).toBe(0);
});

test('pushing to a contact renames it and adds only missing numbers and emails', () => {
  const links = [
    { kind: 'phone' as const, value: '(555) 010-1234', label: null },
    { kind: 'phone' as const, value: '555-0199', label: 'work' },
    { kind: 'email' as const, value: 'Ava@Example.com', label: null },
    { kind: 'email' as const, value: 'new@example.com', label: null },
    { kind: 'instagram' as const, value: '@ava', label: null },
  ];
  const plan = planContactPush({ name: 'Ava  Marie Lee', photo_path: 'file:///photos/ava.jpg', photo_source: 'local' }, links, {
    givenName: 'Ava',
    familyName: null,
    phones: [{ number: '+1 555 010 1234' }],
    emails: [{ address: 'ava@example.com' }],
  });
  expect(plan.name).toEqual({ givenName: 'Ava Marie', familyName: 'Lee', from: 'Ava', to: 'Ava Marie Lee' });
  expect(plan.photo).toBe('file:///photos/ava.jpg');
  expect(plan.phones).toEqual([{ label: 'work', number: '555-0199' }]);
  expect(plan.emails).toEqual([{ label: 'home', address: 'new@example.com' }]);
  expect(describeContactPush(plan)).toEqual([
    'Name: Ava → Ava Marie Lee',
    'Photo: use the one from here',
    'Add phone 555-0199',
    'Add email new@example.com',
  ]);
});

test('nothing to push when the contact already matches', () => {
  // A photo that came from the contact isn't sent back.
  const person = { name: 'Liam Okafor', photo_path: 'file:///photos/liam.jpg', photo_source: 'phone_contact' as const };
  const plan = planContactPush(person, [{ kind: 'phone', value: '555-0101', label: null }], {
    givenName: 'Liam',
    familyName: 'Okafor',
    phones: [{ number: '5550101' }],
    emails: [],
  });
  expect(isEmptyPush(plan)).toBe(true);
  expect(isEmptyPush(planContactPush({ name: null, photo_path: null, photo_source: 'none' }, [], { phones: [], emails: [] }))).toBe(true);
});

test('splitName puts the last word in the family name', () => {
  expect(splitName('Liam J Okafor')).toEqual({ givenName: 'Liam J', familyName: 'Okafor' });
  expect(splitName(' Cher ')).toEqual({ givenName: 'Cher', familyName: null });
  expect(splitName(null)).toEqual({ givenName: null, familyName: null });
});
