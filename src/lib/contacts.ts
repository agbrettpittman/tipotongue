import { Contact, ContactField, requestPermissionsAsync } from 'expo-contacts';
import { Linking } from 'react-native';

import {
  createPeople,
  linkedContactIds,
  listPeople,
  type PersonInput,
  phoneAndEmailLinks,
  updatePerson,
} from '@/db/people';
import type { Link, Person, PersonListRow } from '@/db/types';

import PhoneContacts, { type ContactCopy, type CopyEdit } from '../../modules/phone-contacts';
import { storePhoto } from './photos';

export type LinkedContactInfo = {
  fullName: string | null;
  phones: { label: string | null; number: string }[];
  emails: { label: string | null; address: string }[];
  image: string | null;
};

export type ImportableContact = {
  id: string;
  name: string | null;
  detail: string | null;
};

const lastDigits = (n: string) => n.replace(/\D/g, '').slice(-10);
const emailKey = (e: string) => e.trim().toLowerCase();
const uniqueBy = <V>(values: V[], key: (v: V) => string) =>
  values.filter((v, i) => values.findIndex((x) => key(x) === key(v)) === i);

const PHOTO_REFRESH_MS = 7 * 86_400_000;
const IMPORT_CHUNK = 50;

export async function ensureContactsPermission(): Promise<boolean> {
  const { granted } = await requestPermissionsAsync();
  return granted;
}

/**
 * Deletes contacts from the phone (and so from whatever account they sync with).
 * Returns how many could not be deleted; ones already gone count as deleted.
 */
export async function deletePhoneContacts(ids: string[]): Promise<number> {
  if (ids.length === 0) return 0;
  if (!(await ensureContactsPermission())) return ids.length;
  let failed = 0;
  for (const id of ids) {
    try {
      await new Contact(id).delete();
    } catch {
      if (await getContactInfo(id)) failed++;
    }
  }
  return failed;
}

/** Null when the contact no longer exists or permission is missing. */
export async function getContactInfo(contactId: string): Promise<LinkedContactInfo | null> {
  try {
    const details = await new Contact(contactId).getDetails([
      ContactField.FULL_NAME,
      ContactField.PHONES,
      ContactField.EMAILS,
      ContactField.IMAGE,
    ] as const);
    // Each linked copy of the contact can hold the same number or email.
    return {
      fullName: details.fullName ?? null,
      phones: uniqueBy(
        (details.phones ?? []).filter((p) => p.number).map((p) => ({ label: p.label ?? null, number: p.number! })),
        (p) => lastDigits(p.number) || p.number,
      ),
      emails: uniqueBy(
        (details.emails ?? []).filter((e) => e.address).map((e) => ({ label: e.label ?? null, address: e.address! })),
        (e) => emailKey(e.address),
      ),
      image: details.image ?? null,
    };
  } catch {
    return null;
  }
}

/** Opens the system picker and links the chosen contact. Returns false if cancelled. */
export async function pickAndLinkContact(person: Person): Promise<boolean> {
  if (!(await ensureContactsPermission())) return false;
  const picked = await Contact.presentPicker();
  if (!picked) return false;
  await linkContact(person, picked.id);
  return true;
}

/** Links the contact, taking its name and photo when the person has none. */
async function linkContact(person: Person, contactId: string): Promise<void> {
  const info = await getContactInfo(contactId);
  const patch: Parameters<typeof updatePerson>[1] = { phone_contact_id: contactId };
  const name = info && contactName(info.fullName, info.phones, info.emails);
  if (!person.name?.trim() && name) patch.name = name;
  if (info?.image && (person.photo_source === 'none' || !person.photo_path)) {
    patch.photo_path = await storePhoto(info.image, person.id, person.photo_path);
    patch.photo_source = 'phone_contact';
    patch.photo_refreshed_at = new Date().toISOString();
  }
  await updatePerson(person.id, patch);
}

/** Android falls back to the number or email as a nameless contact's display name. */
export function contactName(
  fullName: string | null | undefined,
  phones: { number?: string | null }[] = [],
  emails: { address?: string | null }[] = [],
): string | null {
  const name = fullName?.trim();
  if (!name) return null;
  const fallbacks = [...phones.map((p) => p.number?.trim()), ...emails.map((e) => e.address?.trim())];
  return fallbacks.includes(name) ? null : name;
}

/** Contacts not yet linked to anyone, sorted by name with nameless ones last. */
export function importableContacts(all: ImportableContact[], linked: Set<string>): ImportableContact[] {
  return all
    .filter((c) => !linked.has(c.id))
    .sort((a, b) => {
      if (!a.name || !b.name) return a.name ? -1 : b.name ? 1 : 0;
      return a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
    });
}

/** Search over name and number/email; nameless contacts only when asked for. */
export function filterContacts(contacts: ImportableContact[], search: string, showUnnamed: boolean): ImportableContact[] {
  const q = search.trim().toLowerCase();
  return contacts.filter(
    (x) =>
      (showUnnamed || x.name) &&
      (!q || x.name?.toLowerCase().includes(q) || x.detail?.toLowerCase().includes(q)),
  );
}

export async function listImportableContacts(): Promise<ImportableContact[]> {
  const [all, linked] = await Promise.all([
    Contact.getAllDetails([ContactField.FULL_NAME, ContactField.PHONES, ContactField.EMAILS] as const),
    linkedContactIds(),
  ]);
  return importableContacts(
    all.map((c) => ({
      id: c.id,
      name: contactName(c.fullName, c.phones, c.emails),
      detail: c.phones?.find((p) => p.number)?.number ?? c.emails?.find((e) => e.address)?.address ?? null,
    })),
    linked,
  );
}

/**
 * Creates a linked person for each contact, with its name and photo. Saves in chunks so a long
 * import keeps what it finished. Skips contacts already linked or no longer on the phone.
 */
export async function importContacts(ids: string[], onProgress?: (done: number) => void): Promise<number> {
  const linked = await linkedContactIds();
  let pending: PersonInput[] = [];
  let created = 0;
  const flush = async () => {
    await createPeople(pending);
    created += pending.length;
    pending = [];
  };

  for (const [i, id] of ids.entries()) {
    const info = linked.has(id) ? null : await getContactInfo(id);
    if (info) {
      linked.add(id);
      const input: PersonInput = { name: contactName(info.fullName, info.phones, info.emails), phone_contact_id: id };
      if (info.image) {
        try {
          input.photo_path = await storePhoto(info.image, `contact-${id}`);
          input.photo_source = 'phone_contact';
          input.photo_refreshed_at = new Date().toISOString();
        } catch {
          // Import without the photo.
        }
      }
      pending.push(input);
      if (pending.length >= IMPORT_CHUNK) await flush();
    }
    onProgress?.(i + 1);
  }
  await flush();
  return created;
}

export async function unlinkContact(person: Person): Promise<void> {
  await updatePerson(person.id, {
    phone_contact_id: null,
    ...(person.photo_source === 'phone_contact' ? { photo_source: 'local' as const } : {}),
  });
}

/** Copies the contact's current photo. Returns false when the contact has none. */
export async function applyContactPhoto(person: Person): Promise<boolean> {
  if (!person.phone_contact_id) return false;
  const info = await getContactInfo(person.phone_contact_id);
  if (!info?.image) return false;
  await updatePerson(person.id, {
    photo_path: await storePhoto(info.image, person.id, person.photo_path),
    photo_source: 'phone_contact',
    photo_refreshed_at: new Date().toISOString(),
  });
  return true;
}

export async function refreshContactPhotoIfStale(person: Person): Promise<void> {
  if (person.photo_source !== 'phone_contact' || !person.phone_contact_id) return;
  const last = person.photo_refreshed_at ? Date.parse(person.photo_refreshed_at) : 0;
  if (Date.now() - last < PHOTO_REFRESH_MS) return;
  await applyContactPhoto(person);
}

export async function openInContacts(contactId: string): Promise<void> {
  try {
    await Linking.openURL(`content://com.android.contacts/contacts/${contactId}`);
  } catch {
    await new Contact(contactId).editWithForm();
  }
}

/** "Liam J Okafor" → given "Liam J", family "Okafor", so contacts sort by surname. One word is a given name. */
export function splitName(name: string | null): { givenName: string | null; familyName: string | null } {
  const words = (name ?? '').trim().split(/\s+/).filter(Boolean);
  if (words.length < 2) return { givenName: words[0] ?? null, familyName: null };
  return { givenName: words.slice(0, -1).join(' '), familyName: words[words.length - 1] };
}

/** Opens the system "new contact" form pre-filled from the person. Returns true if a contact was saved. */
export async function createPhoneContact(person: Person, links: Link[]): Promise<boolean> {
  if (!(await ensureContactsPermission())) return false;
  const { givenName, familyName } = splitName(person.name);
  return Contact.presentCreateForm({
    givenName: givenName ?? undefined,
    familyName: familyName ?? undefined,
    phones: links.filter((l) => l.kind === 'phone').map((l) => ({ label: l.label ?? 'mobile', number: l.value })),
    emails: links.filter((l) => l.kind === 'email').map((l) => ({ label: l.label ?? 'home', address: l.value })),
  });
}

const ACCOUNT_LABELS: [RegExp, string][] = [
  [/\bsim\d*\b/i, 'SIM'],
  [/^com\.google$/, 'Google'],
  [/^vnd\.sec\.contact\.phone$/, 'Phone'],
  [/^com\.osp\.app\.signin$/, 'Samsung account'],
  [/whatsapp/i, 'WhatsApp'],
  [/telegram/i, 'Telegram'],
  [/securesms/i, 'Signal'],
  [/exchange/i, 'Exchange'],
  [/outlook/i, 'Outlook'],
];

/** Where a copy is stored, as people know it. */
export function accountLabel(type: string | null): string {
  if (!type) return 'Phone';
  return ACCOUNT_LABELS.find(([pattern]) => pattern.test(type))?.[1] ?? type;
}

/** "Google ×2, Samsung account" */
export function accountSummary(copies: Pick<ContactCopy, 'accountType'>[]): string {
  const counts = new Map<string, number>();
  for (const copy of copies) {
    const label = accountLabel(copy.accountType);
    counts.set(label, (counts.get(label) ?? 0) + 1);
  }
  return [...counts].map(([label, n]) => (n > 1 ? `${label} ×${n}` : label)).join(', ');
}

/**
 * What "Update phone contact" would change. One contact is often several linked copies, one per
 * account, and each is brought up to date. It only adds numbers and emails, never removes them.
 */
export type ContactPush = {
  name: { givenName: string; familyName: string | null; from: string[]; to: string } | null;
  /** A photo set in the app (not one that came from the contact). */
  photo: string | null;
  phones: string[];
  emails: string[];
  edits: CopyEdit[];
  /** Where the copies being changed are stored, and the ones that can't be. */
  changes: string;
  skipped: string;
  editable: number;
};

const tidy = (s: string | null | undefined) => s?.trim().replace(/\s+/g, ' ') || null;
const joinName = (...parts: (string | null)[]) => tidy(parts.filter(Boolean).join(' '));

/** A middle name or title only the phone has doesn't count as a different name. */
const hasName = (copy: ContactCopy, wanted: string) =>
  [
    tidy(copy.displayName),
    joinName(copy.givenName, copy.middleName, copy.familyName),
    joinName(copy.givenName, copy.familyName),
  ].includes(wanted);

export function planContactPush(
  person: Pick<Person, 'name' | 'photo_path' | 'photo_source'>,
  links: Pick<Link, 'kind' | 'value' | 'label'>[],
  copies: ContactCopy[],
): ContactPush {
  const editable = copies.filter((copy) => !copy.readOnly);
  const wanted = tidy(person.name);
  const photo = person.photo_source === 'local' && person.photo_path ? person.photo_path : null;

  const missing = (kind: 'phone' | 'email', has: string[], key: (v: string) => string) => {
    const seen = new Set(has.map(key));
    return links
      .filter((l) => l.kind === kind)
      .map((l) => ({ value: l.value.trim(), label: l.label }))
      .filter(({ value }) => {
        const k = key(value);
        if (!k || seen.has(k)) return false;
        seen.add(k);
        return true;
      });
  };

  const edits = editable
    .map((copy) => ({
      id: copy.id,
      setName: !!wanted && !hasName(copy, wanted),
      setPhoto: !!photo,
      phones: missing('phone', copy.phones, lastDigits),
      emails: missing('email', copy.emails, emailKey),
    }))
    .filter((e) => e.setName || e.setPhoto || e.phones.length || e.emails.length);

  const editing = new Set(edits.map((e) => e.id));
  const renaming = new Set(edits.filter((e) => e.setName).map((e) => e.id));
  const oldNames = editable
    .filter((copy) => renaming.has(copy.id))
    .map((copy) => tidy(copy.displayName) ?? joinName(copy.givenName, copy.middleName, copy.familyName));
  return {
    name: renaming.size
      ? {
          givenName: splitName(wanted).givenName!,
          familyName: splitName(wanted).familyName,
          from: [...new Set(oldNames.filter((n) => n !== null))],
          to: wanted!,
        }
      : null,
    photo: edits.length ? photo : null,
    phones: [...new Set(edits.flatMap((e) => e.phones.map((p) => p.value)))],
    emails: [...new Set(edits.flatMap((e) => e.emails.map((x) => x.value)))],
    edits,
    changes: accountSummary(editable.filter((copy) => editing.has(copy.id))),
    skipped: accountSummary(copies.filter((copy) => copy.readOnly)),
    editable: editable.length,
  };
}

export const isEmptyPush = (p: ContactPush) => p.edits.length === 0;

function pushScope(changing: number, editable: number): string {
  if (editable === 1) return 'Stored in';
  return changing === editable ? `Changes all ${editable} copies` : `Changes ${changing} of ${editable} copies`;
}

export function describeContactPush(p: ContactPush): string[] {
  const n = p.edits.length;
  return [
    ...(p.name ? [p.name.from.length ? `Name: ${p.name.from.join(' / ')} → ${p.name.to}` : `Name: ${p.name.to}`] : []),
    ...(p.photo ? ['Photo: use the one from here'] : []),
    ...p.phones.map((x) => `Add phone ${x}`),
    ...p.emails.map((x) => `Add email ${x}`),
    ...(n ? ['', `${pushScope(n, p.editable)}: ${p.changes}`] : []),
    ...(p.skipped ? [`Can’t be edited, left as is: ${p.skipped}`] : []),
  ];
}

/** Reads every copy of the linked contact and works out what to send. Null when the contact can't be read. */
export async function prepareContactPush(contactId: string, person: Person, links: Link[]): Promise<ContactPush | null> {
  if (!(await ensureContactsPermission())) return null;
  try {
    const copies = await PhoneContacts.getCopies(contactId);
    return copies.length ? planContactPush(person, links, copies) : null;
  } catch {
    return null;
  }
}

export async function applyContactPush(person: Person, contactId: string, p: ContactPush): Promise<void> {
  const name = p.name && { givenName: p.name.givenName, familyName: p.name.familyName };
  const newId = await PhoneContacts.updateCopies(contactId, p.edits, name, p.photo);
  await updatePerson(person.id, {
    ...(newId === contactId ? {} : { phone_contact_id: newId }),
    // The two now match, so the next update doesn't offer the photo again.
    ...(p.photo ? { photo_source: 'phone_contact' as const, photo_refreshed_at: new Date().toISOString() } : {}),
  });
}

/** A phone contact no person is linked to, with all its copies. */
export type LooseContact = {
  id: string;
  name: string | null;
  phones: string[];
  emails: string[];
  /** Other things it holds, in words: "photo", "note". */
  other: string[];
  copies: ContactCopy[];
};

const OTHER_LABELS: Record<string, string> = {
  'vnd.android.cursor.item/photo': 'photo',
  'vnd.android.cursor.item/note': 'note',
  'vnd.android.cursor.item/postal-address_v2': 'address',
  'vnd.android.cursor.item/organization': 'work',
  'vnd.android.cursor.item/website': 'website',
  'vnd.android.cursor.item/contact_event': 'dates',
  'vnd.android.cursor.item/nickname': 'nickname',
  'vnd.android.cursor.item/relation': 'relation',
  'vnd.android.cursor.item/im': 'chat name',
};

export function looseContacts(copies: ContactCopy[], linked: Set<string>): LooseContact[] {
  const byContact = new Map<string, ContactCopy[]>();
  for (const copy of copies) {
    if (linked.has(copy.contactId)) continue;
    byContact.set(copy.contactId, [...(byContact.get(copy.contactId) ?? []), copy]);
  }
  return [...byContact].map(([id, own]) => ({
    id,
    name: own.map((copy) => tidy(copy.displayName)).find(Boolean) ?? null,
    phones: uniqueBy(own.flatMap((copy) => copy.phones), lastDigits),
    emails: uniqueBy(own.flatMap((copy) => copy.emails), emailKey),
    other: [...new Set(own.flatMap((copy) => copy.otherTypes.flatMap((t) => OTHER_LABELS[t] ?? [])))],
    copies: own,
  }));
}

export type MatchablePerson = { id: string; name: string | null; phones: string[]; emails: string[] };
export type PersonMatch = { personId: string; reason: string };

const MATCH_LIMIT = 3;
const nameKey = (n: string | null) => tidy(n)?.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '') ?? '';

/**
 * Finds the people a contact probably belongs to, best first: same number or email, same name, then
 * same first and last name. Indexes everyone once, since a phone can hold thousands of contacts.
 */
export function personMatcher(people: MatchablePerson[]) {
  const index = new Map<string, Set<string>>();
  const add = (key: string, id: string) => index.set(key, (index.get(key) ?? new Set()).add(id));
  const phoneKeys = (phones: string[]) => phones.map(lastDigits).filter((d) => d.length >= 7).map((d) => `phone:${d}`);
  const emailKeys = (emails: string[]) => emails.map((e) => `email:${emailKey(e)}`);
  const nameKeys = (name: string | null) => {
    const key = nameKey(name);
    const words = key.split(' ');
    return { same: key && `name:${key}`, similar: words.length > 1 ? `ends:${words[0]} ${words.at(-1)}` : '' };
  };
  for (const p of people) {
    const { same, similar } = nameKeys(p.name);
    for (const key of [...phoneKeys(p.phones), ...emailKeys(p.emails), same, similar]) if (key) add(key, p.id);
  }

  return (contact: Pick<LooseContact, 'name' | 'phones' | 'emails'>): PersonMatch[] => {
    const { same, similar } = nameKeys(contact.name);
    const found = new Map<string, { score: number; reasons: string[] }>();
    const collect = (keys: string[], score: number, reason: string) => {
      for (const id of new Set(keys.flatMap((key) => [...(index.get(key) ?? [])]))) {
        const match = found.get(id) ?? { score: 0, reasons: [] };
        if (reason === 'similar name' && match.reasons.includes('same name')) continue;
        found.set(id, { score: match.score + score, reasons: [...match.reasons, reason] });
      }
    };
    collect(phoneKeys(contact.phones), 4, 'same number');
    collect(emailKeys(contact.emails), 4, 'same email');
    collect([same], 2, 'same name');
    collect([similar], 1, 'similar name');
    return [...found]
      .sort(([, a], [, b]) => b.score - a.score)
      .slice(0, MATCH_LIMIT)
      .map(([personId, { reasons }]) => ({ personId, reason: reasons.join(', ') }));
  };
}

export type LooseMatch = LooseContact & { matches: PersonMatch[] };

/** Likely matches first, then by name, with nameless ones last. */
export function sortLoose(list: LooseMatch[]): LooseMatch[] {
  return [...list].sort(
    (a, b) =>
      Number(!a.matches.length) - Number(!b.matches.length) ||
      Number(!a.name) - Number(!b.name) ||
      (a.name ?? '').localeCompare(b.name ?? '', undefined, { sensitivity: 'base' }),
  );
}

export async function listLooseContacts(): Promise<{ contacts: LooseMatch[]; people: PersonListRow[] }> {
  const [copies, linked, active, archived, links] = await Promise.all([
    PhoneContacts.getCopies(null),
    linkedContactIds(),
    listPeople({ sort: 'name' }),
    listPeople({ sort: 'name', archived: true }),
    phoneAndEmailLinks(),
  ]);
  const people = [...active, ...archived];
  const byContact = new Map<string, ContactCopy[]>();
  for (const copy of copies) {
    if (linked.has(copy.contactId)) byContact.set(copy.contactId, [...(byContact.get(copy.contactId) ?? []), copy]);
  }
  const byPerson = new Map<string, typeof links>();
  for (const l of links) byPerson.set(l.person_id, [...(byPerson.get(l.person_id) ?? []), l]);
  const matchable = people.map((p) => {
    const own = (p.phone_contact_id && byContact.get(p.phone_contact_id)) || [];
    const values = (kind: string) => (byPerson.get(p.id) ?? []).filter((l) => l.kind === kind).map((l) => l.value);
    return {
      id: p.id,
      name: p.name,
      phones: [...values('phone'), ...own.flatMap((copy) => copy.phones)],
      emails: [...values('email'), ...own.flatMap((copy) => copy.emails)],
    };
  });
  const match = personMatcher(matchable);
  const contacts = looseContacts(copies, linked).map((x) => ({ ...x, matches: match(x) }));
  return { contacts: sortLoose(contacts), people };
}

/**
 * Makes a loose contact part of the person: joins it to their linked contact, so Android shows one
 * contact, or links it when they have none (or theirs is gone).
 */
export async function tieContact(person: Person, looseId: string): Promise<void> {
  const own = person.phone_contact_id;
  if (!own || (await PhoneContacts.getCopies(own)).length === 0) return linkContact(person, looseId);
  await updatePerson(person.id, { phone_contact_id: await PhoneContacts.joinContacts([own, looseId]) });
}
