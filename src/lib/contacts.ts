import { Contact, ContactField, requestPermissionsAsync } from 'expo-contacts';
import { Linking } from 'react-native';

import { updatePerson } from '@/db/people';
import type { Link, Person } from '@/db/types';

import { storePhoto } from './photos';

export type LinkedContactInfo = {
  fullName: string | null;
  phones: { label: string | null; number: string }[];
  emails: { label: string | null; address: string }[];
  image: string | null;
};

const PHOTO_REFRESH_MS = 7 * 86_400_000;

export async function ensureContactsPermission(): Promise<boolean> {
  const { granted } = await requestPermissionsAsync();
  return granted;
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
  if (!person.name?.trim() && info?.fullName) patch.name = info.fullName;
  if (info?.image && (person.photo_source === 'none' || !person.photo_path)) {
    patch.photo_path = await storePhoto(info.image, person.id, person.photo_path);
    patch.photo_source = 'phone_contact';
    patch.photo_refreshed_at = new Date().toISOString();
  }
  await updatePerson(person.id, patch);
  return true;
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
