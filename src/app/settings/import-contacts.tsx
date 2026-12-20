import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Linking, Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  ensureContactsPermission,
  filterContacts,
  type ImportableContact,
  importContacts,
  listImportableContacts,
} from '@/lib/contacts';
import { Button, Check, Empty, Input, Row, T } from '@/ui/components';
import { useTheme } from '@/ui/theme';
import { useData } from '@/ui/useData';
import { useKeyboardHeight } from '@/ui/useKeyboardHeight';

// Above this, ask first: there's no bulk delete to undo an accidental "select all".
const CONFIRM_OVER = 20;

const plural = (n: number) => `${n} ${n === 1 ? 'person' : 'people'}`;

type Loaded = { contacts: ImportableContact[] } | { denied: true } | { error: string };

async function loadContacts(): Promise<Loaded> {
  try {
    if (!(await ensureContactsPermission())) return { denied: true };
    return { contacts: await listImportableContacts() };
  } catch (e) {
    return { error: e instanceof Error ? e.message : String(e) };
  }
}

export default function ImportContactsScreen() {
  const c = useTheme();
  const insets = useSafeAreaInsets();
  const keyboard = useKeyboardHeight();
  const { data: loaded, reload } = useData(loadContacts, []);
  const contacts = loaded && 'contacts' in loaded ? loaded.contacts : null;
  const [search, setSearch] = useState('');
  const [showUnnamed, setShowUnnamed] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [progress, setProgress] = useState<number | null>(null);

  const unnamedCount = useMemo(() => contacts?.filter((x) => !x.name).length ?? 0, [contacts]);
  const shown = useMemo(() => filterContacts(contacts ?? [], search, showUnnamed), [contacts, search, showUnnamed]);
  // Hidden unnamed contacts stay out of the import even if they were picked while shown.
  const toImport = useMemo(
    () => filterContacts(contacts ?? [], '', showUnnamed).filter((x) => selected.has(x.id)).map((x) => x.id),
    [contacts, showUnnamed, selected],
  );

  const allShownSelected = shown.length > 0 && shown.every((x) => selected.has(x.id));

  const toggle = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const toggleShown = () =>
    setSelected((prev) => {
      const next = new Set(prev);
      for (const x of shown) {
        if (allShownSelected) next.delete(x.id);
        else next.add(x.id);
      }
      return next;
    });

  const runImport = async (ids: string[]) => {
    setProgress(0);
    try {
      const count = await importContacts(ids, setProgress);
      Alert.alert('Imported', `${plural(count)} added.`);
      router.back();
    } catch (e) {
      Alert.alert('Import stopped', `${e instanceof Error ? e.message : String(e)}\n\nPeople imported so far were kept.`);
      setSelected(new Set());
    } finally {
      setProgress(null);
    }
  };

  const importing = progress !== null;

  const confirmImport = () => {
    const ids = toImport;
    if (ids.length <= CONFIRM_OVER) {
      runImport(ids);
      return;
    }
    Alert.alert(`Import ${plural(ids.length)}?`, 'Each one gets their own page, linked to the phone contact.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Import', onPress: () => runImport(ids) },
    ], { cancelable: true });
  };

  if (loaded && !contacts) {
    return (
      <View style={{ padding: 16, gap: 12 }}>
        {'denied' in loaded ? (
          <Empty title="No access to contacts" body="Allow Contacts for Tipotongue to import from your phone." />
        ) : (
          <Empty title="Could not read contacts" body={'error' in loaded ? loaded.error : undefined} />
        )}
        <Button title="Try again" onPress={reload} />
        <Button title="Open app system settings" kind="secondary" onPress={() => Linking.openSettings()} />
      </View>
    );
  }

  if (!contacts) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator color={c.primary} />
      </View>
    );
  }

  // The list reloads as chunks save, so it can empty out mid-import.
  if (contacts.length === 0 && !importing) {
    return <Empty title="Nothing to import" body="Every phone contact is already linked to someone here." />;
  }

  return (
    <View style={{ flex: 1, paddingBottom: keyboard }}>
      <View style={{ paddingHorizontal: 16, paddingTop: 8, gap: 4 }}>
        <Input placeholder="Search contacts" value={search} onChangeText={setSearch} autoCorrect={false} />
        <Pressable
          onPress={toggleShown}
          disabled={importing || shown.length === 0}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 }}
        >
          <Check on={allShownSelected} />
          <T variant="label">
            {search.trim() ? `Select all ${shown.length} matching` : `Select all ${shown.length}`}
          </T>
        </Pressable>
        {unnamedCount ? (
          <Pressable
            onPress={() => setShowUnnamed((v) => !v)}
            disabled={importing}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingBottom: 10 }}
          >
            <Check on={showUnnamed} />
            <T variant="label">Show {unnamedCount} without a name</T>
          </Pressable>
        ) : null}
      </View>
      <FlatList
        data={shown}
        keyExtractor={(x) => x.id}
        keyboardShouldPersistTaps="handled"
        ListEmptyComponent={<Empty title="No matches" />}
        renderItem={({ item }) => (
          <Row
            title={item.name ?? item.detail ?? 'No name'}
            subtitle={item.name ? item.detail : null}
            left={<Check on={selected.has(item.id)} />}
            onPress={importing ? undefined : () => toggle(item.id)}
          />
        )}
      />
      <View
        style={{
          gap: 6,
          paddingHorizontal: 16,
          paddingTop: 10,
          paddingBottom: 10 + (keyboard ? 0 : insets.bottom),
          borderTopWidth: 1,
          borderTopColor: c.border,
          backgroundColor: c.bg,
        }}
      >
        {importing ? (
          <T variant="muted" style={{ textAlign: 'center' }}>
            Importing {progress} of {toImport.length}…
          </T>
        ) : null}
        <Button
          title={toImport.length ? `Import ${plural(toImport.length)}` : 'Select people to import'}
          onPress={confirmImport}
          disabled={!toImport.length || importing}
        />
      </View>
    </View>
  );
}
