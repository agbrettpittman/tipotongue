import { requireNativeModule } from 'expo';

/** One account's stored copy of a contact (Android calls it a raw contact). */
export type ContactCopy = {
  id: string;
  contactId: string;
  accountType: string | null;
  accountName: string | null;
  /** The account doesn't take edits (WhatsApp, SIM). */
  readOnly: boolean;
  displayName: string | null;
  givenName: string | null;
  middleName: string | null;
  familyName: string | null;
  phones: string[];
  emails: string[];
  /** MIME types of anything else it holds: photo, note, address… */
  otherTypes: string[];
};

export type CopyEdit = {
  id: string;
  setName: boolean;
  setPhoto: boolean;
  phones: { value: string; label: string | null }[];
  emails: { value: string; label: string | null }[];
};

type PhoneContactsModule = {
  /** Copies behind one contact, or every copy on the phone when `contactId` is null. */
  getCopies(contactId: string | null): Promise<ContactCopy[]>;
  /** Applies the edits, keeping the contact's copies linked. Returns the contact's ID afterwards, which can differ. */
  updateCopies(
    contactId: string,
    edits: CopyEdit[],
    name: { givenName: string; familyName: string | null } | null,
    photoUri: string | null,
  ): Promise<string>;
  /** Links every copy of these contacts into one contact and returns its ID. */
  joinContacts(contactIds: string[]): Promise<string>;
};

export default requireNativeModule<PhoneContactsModule>('PhoneContacts');
