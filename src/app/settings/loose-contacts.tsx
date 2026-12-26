import { useMemo, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Linking, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { PersonListRow } from '@/db/types';
import {
  accountLabel,
  accountSummary,
  ensureContactsPermission,
  listLooseContacts,
  type LooseMatch,
  openInContacts,
  tieContact,
} from '@/lib/contacts';
import { todayISO } from '@/lib/dates';
import { displayTitle } from '@/lib/display';
import { Avatar, Button, Empty, Input, Row, Section, Sheet, T } from '@/ui/components';
import { useTheme } from '@/ui/theme';
import { useData } from '@/ui/useData';
import { useKeyboardHeight } from '@/ui/useKeyboardHeight';

const PEOPLE_SHOWN = 30;

type Loaded = Awaited<ReturnType<typeof listLooseContacts>> | { denied: true } | { error: string };

async function loadLoose(): Promise<Loaded> {
  try {
    if (!(await ensureContactsPermission())) return { denied: true };
    return await listLooseContacts();
  } catch (e) {
    return { error: e instanceof Error ? e.message : String(e) };
  }
}

const looseTitle = (x: LooseMatch) => x.name ?? x.phones[0] ?? x.emails[0] ?? 'Blank contact';

function matchesSearch(x: LooseMatch, q: string): boolean {
  return [x.name, ...x.phones, ...x.emails].some((v) => v?.toLowerCase().includes(q));
}

export default function LooseContactsScreen() {
  const c = useTheme();
  const insets = useSafeAreaInsets();
  const keyboard = useKeyboardHeight();
  const { data: loaded, reload } = useData(loadLoose, []);
  const ready = loaded && 'contacts' in loaded ? loaded : null;
  const [search, setSearch] = useState('');
  const [open, setOpen] = useState<LooseMatch | null>(null);

  const today = todayISO();
  const titles = useMemo(
    () => new Map(ready?.people.map((p) => [p.id, displayTitle(p, today).title]) ?? []),
    [ready, today],
  );
  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    return ready?.contacts.filter((x) => !q || matchesSearch(x, q)) ?? [];
  }, [ready, search]);

  if (loaded && !ready) {
    return (
      <View style={{ padding: 16, gap: 12 }}>
        {'denied' in loaded ? (
          <Empty title="No access to contacts" body="Allow Contacts for Tipotongue to look through your phone." />
        ) : (
          <Empty title="Could not read contacts" body={'error' in loaded ? loaded.error : undefined} />
        )}
        <Button title="Try again" onPress={reload} />
        <Button title="Open app system settings" kind="secondary" onPress={() => Linking.openSettings()} />
      </View>
    );
  }

  if (!ready) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator color={c.primary} />
      </View>
    );
  }

  if (ready.contacts.length === 0) {
    return <Empty title="No loose contacts" body="Every phone contact belongs to someone here." />;
  }

  return (
    <View style={{ flex: 1, paddingBottom: keyboard }}>
      <View style={{ paddingHorizontal: 16, paddingVertical: 8, gap: 8 }}>
        <T variant="muted">
          {ready.contacts.length} on this phone {ready.contacts.length === 1 ? 'isn’t' : 'aren’t'} tied to anyone. Likely
          matches come first.
        </T>
        <Input placeholder="Search loose contacts" value={search} onChangeText={setSearch} autoCorrect={false} />
      </View>
      <FlatList
        data={shown}
        keyExtractor={(x) => x.id}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingBottom: insets.bottom + 16 }}
        ListEmptyComponent={<Empty title="No matches" />}
        renderItem={({ item }) => {
          const title = looseTitle(item);
          const detail = [...item.phones, ...item.emails].find((v) => v !== title);
          return (
            <Row
              title={title}
              subtitle={[accountSummary(item.copies), detail].filter(Boolean).join(' · ')}
              right={
                item.matches.length ? (
                  <T style={{ color: c.primary, fontSize: 14, maxWidth: 130 }} numberOfLines={1}>
                    {titles.get(item.matches[0].personId)}?
                  </T>
                ) : null
              }
              onPress={() => setOpen(item)}
            />
          );
        }}
      />
      <Sheet visible={!!open} onClose={() => setOpen(null)} title={open ? looseTitle(open) : ''}>
        {open ? (
          <TieForm key={open.id} contact={open} people={ready.people} titles={titles} onDone={() => setOpen(null)} />
        ) : null}
      </Sheet>
    </View>
  );
}

function TieForm({
  contact,
  people,
  titles,
  onDone,
}: {
  contact: LooseMatch;
  people: PersonListRow[];
  titles: Map<string, string>;
  onDone: () => void;
}) {
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState(false);

  const tie = async (person: PersonListRow) => {
    setBusy(true);
    try {
      await tieContact(person, contact.id);
      onDone();
    } catch (e) {
      setBusy(false);
      Alert.alert('Could not tie the contact', e instanceof Error ? e.message : String(e));
    }
  };

  const confirmTie = (person: PersonListRow) =>
    Alert.alert(
      `Tie to ${titles.get(person.id)}?`,
      person.phone_contact_id
        ? 'Your phone will show this and their contact as one. Nothing is deleted, and you can unlink them in Contacts.'
        : 'It becomes their phone contact.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Tie', onPress: () => tie(person) },
      ],
      { cancelable: true },
    );

  const personRow = (person: PersonListRow, subtitle?: string | null) => (
    <View key={person.id} style={{ marginHorizontal: -16 }}>
      <Row
        title={titles.get(person.id) ?? ''}
        subtitle={subtitle ?? (person.archived ? 'Archived' : null)}
        left={<Avatar name={person.name} path={person.photo_path} seed={person.id} size={36} />}
        onPress={busy ? undefined : () => confirmTie(person)}
      />
    </View>
  );

  const q = query.trim().toLowerCase();
  const found = people.filter((p) => !q || titles.get(p.id)?.toLowerCase().includes(q));
  const details = [...contact.phones, ...contact.emails];

  return (
    <>
      <View style={{ gap: 2 }}>
        {details.map((v) => (
          <T key={v}>{v}</T>
        ))}
        {details.length === 0 ? <T variant="muted">No phone number or email.</T> : null}
        {contact.other.length ? <T variant="muted">Also has: {contact.other.join(', ')}</T> : null}
        {contact.copies.map((copy) => (
          <T key={copy.id} variant="small">
            Stored in {accountLabel(copy.accountType)}
            {copy.accountType && copy.accountName ? ` (${copy.accountName})` : ''}
          </T>
        ))}
      </View>
      <Button title="Open in Contacts" kind="secondary" small onPress={() => openInContacts(contact.id)} />
      {contact.matches.length ? (
        <Section title="Likely">
          {contact.matches.map((m) => {
            const person = people.find((p) => p.id === m.personId);
            return person ? personRow(person, m.reason) : null;
          })}
        </Section>
      ) : null}
      <Section title="Who is this?">
        <Input placeholder="Search people" value={query} onChangeText={setQuery} autoCorrect={false} />
        {found.slice(0, PEOPLE_SHOWN).map((p) => personRow(p))}
        {found.length === 0 ? <T variant="muted">No one matches “{query.trim()}”.</T> : null}
        {found.length > PEOPLE_SHOWN ? (
          <T variant="small">{found.length - PEOPLE_SHOWN} more. Search to narrow it down.</T>
        ) : null}
      </Section>
    </>
  );
}
