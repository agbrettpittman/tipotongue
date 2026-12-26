import type { ContactCopy } from '../../../modules/phone-contacts';
import {
  accountSummary,
  applyContactPush,
  contactName,
  deletePhoneContacts,
  describeContactPush,
  filterContacts,
  getContactInfo,
  importableContacts,
  importContacts,
  isEmptyPush,
  looseContacts,
  personMatcher,
  planContactPush,
  sortLoose,
  splitName,
  tieContact,
} from '../contacts';

const mockPhone: Record<string, { fullName?: string; image?: string; phones?: { number: string }[] }> = {};
const mockCreated: Record<string, unknown>[][] = [];
const mockLinked = new Set<string>();
const mockLocked = new Set<string>();
const mockGetCopies = jest.fn();
const mockUpdateCopies = jest.fn();
const mockJoinContacts = jest.fn();
const mockUpdatePerson = jest.fn();

jest.mock('../../../modules/phone-contacts', () => ({
  __esModule: true,
  default: {
    getCopies: (...args: unknown[]) => mockGetCopies(...args),
    updateCopies: (...args: unknown[]) => mockUpdateCopies(...args),
    joinContacts: (...args: unknown[]) => mockJoinContacts(...args),
  },
}));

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
  updatePerson: (...args: unknown[]) => mockUpdatePerson(...args),
  listPeople: jest.fn(async () => []),
  phoneAndEmailLinks: jest.fn(async () => []),
}));

beforeEach(() => {
  for (const k of Object.keys(mockPhone)) delete mockPhone[k];
  mockCreated.length = 0;
  mockLinked.clear();
  mockLocked.clear();
  jest.clearAllMocks();
});

const copy = (id: string, over: Partial<ContactCopy> = {}): ContactCopy => ({
  id,
  contactId: '1',
  accountType: 'com.google',
  accountName: 'me',
  readOnly: false,
  displayName: null,
  givenName: null,
  middleName: null,
  familyName: null,
  phones: [],
  emails: [],
  otherTypes: [],
  ...over,
});
const named = (id: string, givenName: string, familyName: string, over: Partial<ContactCopy> = {}) =>
  copy(id, { givenName, familyName, displayName: `${givenName} ${familyName}`, ...over });
const person = (over: object) => ({ id: 'p', name: null, photo_path: null, photo_source: 'none', phone_contact_id: null, ...over }) as Parameters<typeof tieContact>[0];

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

test('a number stored in several copies of a contact is listed once', async () => {
  mockPhone.a = { fullName: 'Ann', phones: [{ number: '555-010-1234' }, { number: '+1 5550101234' }, { number: '555-0199' }] };
  expect((await getContactInfo('a'))?.phones.map((p) => p.number)).toEqual(['555-010-1234', '555-0199']);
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

test('an update covers every copy, each with only what it is missing', () => {
  const links = [
    { kind: 'phone' as const, value: '(555) 010-1234', label: null },
    { kind: 'phone' as const, value: '555-0199', label: 'work' },
    { kind: 'email' as const, value: 'Ava@Example.com', label: null },
    { kind: 'instagram' as const, value: '@ava', label: null },
  ];
  const plan = planContactPush(person({ name: 'Ava  Marie Lee' }), links, [
    named('g', 'Ava', 'Smith', { phones: ['+1 555 010 1234'], emails: ['ava@example.com'] }),
    named('s', 'Ava Marie', 'Lee', { accountType: 'com.osp.app.signin', phones: ['555-0199'] }),
    copy('blank', { accountType: null }),
    named('w', 'Ava', 'Smith', { accountType: 'com.whatsapp', readOnly: true }),
  ]);
  expect(plan.name).toEqual({ givenName: 'Ava Marie', familyName: 'Lee', from: ['Ava Smith'], to: 'Ava Marie Lee' });
  const phone = { value: '(555) 010-1234', label: null };
  const work = { value: '555-0199', label: 'work' };
  const email = { value: 'Ava@Example.com', label: null };
  expect(plan.edits).toEqual([
    { id: 'g', setName: true, setPhoto: false, phones: [work], emails: [] },
    { id: 's', setName: false, setPhoto: false, phones: [phone], emails: [email] },
    { id: 'blank', setName: true, setPhoto: false, phones: [phone, work], emails: [email] },
  ]);
  expect(describeContactPush(plan)).toEqual([
    'Name: Ava Smith → Ava Marie Lee',
    'Add phone 555-0199',
    'Add phone (555) 010-1234',
    'Add email Ava@Example.com',
    '',
    'Changes all 3 copies: Google, Samsung account, Phone',
    'Can’t be edited, left as is: WhatsApp',
  ]);
});

test('a photo set here goes to every copy', () => {
  const plan = planContactPush(person({ name: 'Bo Li', photo_path: 'file:///bo.jpg', photo_source: 'local' }), [], [
    named('a', 'Bo', 'Li'),
    named('b', 'Bo', 'Li'),
  ]);
  expect(plan.name).toBeNull();
  expect(plan.photo).toBe('file:///bo.jpg');
  expect(plan.edits.map((e) => e.setPhoto)).toEqual([true, true]);
});

test('nothing to push when every copy already matches', () => {
  // A photo that came from the contact isn't sent back.
  const liam = person({ name: 'Liam Okafor', photo_path: 'file:///photos/liam.jpg', photo_source: 'phone_contact' });
  const links = [{ kind: 'phone' as const, value: '555-0101', label: null }];
  const same = [
    named('a', 'Liam', 'Okafor', { phones: ['5550101'] }),
    // A middle name or title only the phone has is kept.
    copy('b', { displayName: 'Dr. Liam J Okafor', givenName: 'Liam', middleName: 'J', familyName: 'Okafor', phones: ['555 0101'] }),
  ];
  expect(isEmptyPush(planContactPush(liam, links, same))).toBe(true);
  expect(isEmptyPush(planContactPush(person({}), [], [copy('a')]))).toBe(true);
  const readOnly = planContactPush(liam, links, [copy('w', { accountType: 'com.whatsapp', readOnly: true })]);
  expect([isEmptyPush(readOnly), readOnly.editable, readOnly.skipped]).toEqual([true, 0, 'WhatsApp']);
});

test('the link follows the contact when its ID changes', async () => {
  const who = person({ name: 'Ava Lee', phone_contact_id: '1' });
  const plan = planContactPush(who, [], [copy('a')]);
  mockUpdateCopies.mockResolvedValue('9');
  await applyContactPush(who, '1', plan);
  expect(mockUpdateCopies).toHaveBeenCalledWith('1', plan.edits, { givenName: 'Ava', familyName: 'Lee' }, null);
  expect(mockUpdatePerson).toHaveBeenCalledWith('p', { phone_contact_id: '9' });
});

test('loose contacts are the ones no person is linked to, with their copies grouped', () => {
  const list = looseContacts(
    [
      named('a', 'Ava', 'Lee'),
      copy('b', { contactId: '2', phones: ['555-010-1234'], otherTypes: ['vnd.android.cursor.item/photo', 'vnd.com.whatsapp.profile'] }),
      named('c', 'Bo', 'Li', { contactId: '2', phones: ['+1 555 010 1234'], emails: ['bo@x.co'] }),
      copy('d', { contactId: '3' }),
    ],
    new Set(['1']),
  );
  expect(list.map(({ copies, ...rest }) => ({ ...rest, copies: copies.map((x) => x.id) }))).toEqual([
    { id: '2', name: 'Bo Li', phones: ['555-010-1234'], emails: ['bo@x.co'], other: ['photo'], copies: ['b', 'c'] },
    { id: '3', name: null, phones: [], emails: [], other: [], copies: ['d'] },
  ]);
});

test('likely people are matched by number, email, then name', () => {
  const people = [
    { id: 'same', name: 'José Díaz', phones: [], emails: [] },
    { id: 'similar', name: 'Jose Luis Diaz', phones: [], emails: [] },
    { id: 'phone', name: 'Pepe', phones: ['(555) 010-1234'], emails: [] },
    { id: 'none', name: 'Ann', phones: ['911'], emails: ['ann@x.co'] },
  ];
  expect(personMatcher(people)({ name: 'Jose Diaz', phones: ['+15550101234', '911'], emails: [] })).toEqual([
    { personId: 'phone', reason: 'same number' },
    { personId: 'same', reason: 'same name' },
    { personId: 'similar', reason: 'similar name' },
  ]);
  expect(personMatcher([{ id: 'x', name: null, phones: [], emails: [] }])({ name: null, phones: [], emails: [] })).toEqual([]);
});

test('loose contacts with a likely match come first and nameless ones last', () => {
  const loose = (id: string, name: string | null, matched = false) => ({
    id, name, phones: [], emails: [], other: [], copies: [], matches: matched ? [{ personId: 'p', reason: 'same name' }] : [],
  });
  const sorted = sortLoose([loose('1', null), loose('2', 'Zed'), loose('3', 'al'), loose('4', 'Yan', true)]);
  expect(sorted.map((x) => x.id)).toEqual(['4', '3', '2', '1']);
});

test('tying joins to the linked contact, or links when there is none or it is gone', async () => {
  mockPhone.loose = { fullName: 'Ava Lee' };
  mockGetCopies.mockResolvedValue([copy('a')]);
  mockJoinContacts.mockResolvedValue('7');
  await tieContact(person({ name: 'Ava', phone_contact_id: '1' }), 'loose');
  expect(mockJoinContacts).toHaveBeenCalledWith(['1', 'loose']);
  expect(mockUpdatePerson).toHaveBeenLastCalledWith('p', { phone_contact_id: '7' });

  mockGetCopies.mockResolvedValue([]);
  await tieContact(person({ name: 'Ava', phone_contact_id: 'gone' }), 'loose');
  await tieContact(person({}), 'loose');
  expect(mockJoinContacts).toHaveBeenCalledTimes(1);
  expect(mockUpdatePerson.mock.calls.slice(1)).toEqual([
    ['p', { phone_contact_id: 'loose' }],
    ['p', { phone_contact_id: 'loose', name: 'Ava Lee' }],
  ]);
});

test('copies are summed up by where they are stored', () => {
  const types = ['com.google', 'com.google', null, 'vnd.sec.contact.sim2', 'com.odd.app'];
  expect(accountSummary(types.map((accountType) => ({ accountType })))).toBe('Google ×2, Phone, SIM, com.odd.app');
});

test('splitName puts the last word in the family name', () => {
  expect(splitName('Liam J Okafor')).toEqual({ givenName: 'Liam J', familyName: 'Okafor' });
  expect(splitName(' Cher ')).toEqual({ givenName: 'Cher', familyName: null });
  expect(splitName(null)).toEqual({ givenName: null, familyName: null });
});
