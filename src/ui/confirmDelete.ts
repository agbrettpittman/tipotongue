import { Alert } from 'react-native';

import { deletePeople } from '@/db/people';
import { deletePhoneContacts } from '@/lib/contacts';
import { deletePhoto } from '@/lib/photos';

type Deletable = { id: string; phone_contact_id: string | null };

async function removePeople(people: Deletable[], alsoPhone: boolean) {
  const phoneIds = alsoPhone ? people.flatMap((p) => (p.phone_contact_id ? [p.phone_contact_id] : [])) : [];
  const failed = await deletePhoneContacts(phoneIds);
  for (const path of await deletePeople(people.map((p) => p.id))) deletePhoto(path);
  if (failed) {
    Alert.alert(
      'Some phone contacts were kept',
      `${failed} of ${phoneIds.length} couldn’t be deleted from your phone. Delete them in your Contacts app.`,
    );
  }
}

/**
 * Asks before deleting people. When any are linked to phone contacts, offers to delete those too,
 * which also deletes them from the account they sync with.
 */
export function confirmDeletePeople(people: Deletable[], title: string, message: string, onDone?: () => void) {
  const linked = people.filter((p) => p.phone_contact_id).length;
  const run = (alsoPhone: boolean) => removePeople(people, alsoPhone).then(onDone);
  if (!linked) {
    Alert.alert(title, message, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => run(false) },
    ], { cancelable: true });
    return;
  }
  const contacts = linked === 1 ? 'its phone contact' : `their ${linked} phone contacts`;
  Alert.alert(
    title,
    `${message}\n\n“Here and phone” also deletes ${contacts}, including from any account they sync with (Google, Exchange).`,
    [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Only here', style: 'destructive', onPress: () => run(false) },
      { text: 'Here and phone', style: 'destructive', onPress: () => run(true) },
    ], { cancelable: true },
  );
}
