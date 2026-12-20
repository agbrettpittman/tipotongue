import { Contact, ContactField, requestPermissionsAsync } from 'expo-contacts';
import { Linking } from 'react-native';

import { createPeople, linkedContactIds, type PersonInput, updatePerson } from '@/db/people';
import type { Link, Person } from '@/db/types';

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
    return {
      fullName: details.fullName ?? null,
      phones: (details.phones ?? []).filter((p) => p.number).map((p) => ({ label: p.label ?? null, number: p.number! })),
      emails: (details.emails ?? [])
        .filter((e) => e.address)
        .map((e) => ({ label: e.label ?? null, address: e.address! })),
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
  const info = await getContactInfo(picked.id);
  const patch: Parameters<typeof updatePerson>[1] = { phone_contact_id: picked.id };
  const name = info && contactName(info.fullName, info.phones, info.emails);
  if (!person.name?.trim() && name) patch.name = name;
  if (info?.image && (person.photo_source === 'none' || !person.photo_path)) {
    patch.photo_path = await storePhoto(info.image, person.id, person.photo_path);
    patch.photo_source = 'phone_contact';
    patch.photo_refreshed_at = new Date().toISOString();
  }
  await updatePerson(person.id, patch);
  return true;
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

/** Opens the system "new contact" form pre-filled from the person. Returns true if a contact was saved. */
export async function createPhoneContact(person: Person, links: Link[]): Promise<boolean> {
  if (!(await ensureContactsPermission())) return false;
  const [givenName, ...rest] = (person.name ?? '').trim().split(/\s+/);
  return Contact.presentCreateForm({
    givenName: givenName || undefined,
    familyName: rest.join(' ') || undefined,
    phones: links.filter((l) => l.kind === 'phone').map((l) => ({ label: l.label ?? 'mobile', number: l.value })),
    emails: links.filter((l) => l.kind === 'email').map((l) => ({ label: l.label ?? 'home', address: l.value })),
  });
}
