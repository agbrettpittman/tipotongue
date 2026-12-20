import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { FlatList, Pressable, View } from 'react-native';

import { listFieldDefs } from '@/db/fields';
import { type ListSort, listPeople, logContactToday, updatePerson } from '@/db/people';
import { getSetting } from '@/db/settings';
import { listTags } from '@/db/tags';
import { pickerCircles } from '@/lib/circles';
import type { PersonListRow } from '@/db/types';
import { todayISO } from '@/lib/dates';
import { displayTitle } from '@/lib/display';
import { type FieldInfo, listTitles, parseSubtitleConfig } from '@/lib/subtitle';
import { dueBucket, effectiveDue } from '@/lib/reminders';
import { CircleSearch } from '@/ui/CircleSearch';
import { Avatar, Button, Chip, ChipRow, Divider, Empty, Fab, Input, Row, T } from '@/ui/components';
import { confirmDeletePeople } from '@/ui/confirmDelete';
import { showMenu } from '@/ui/menu';
import { useTheme } from '@/ui/theme';
import { useData } from '@/ui/useData';

const SORTS: { key: ListSort; label: string }[] = [
  { key: 'added', label: 'Recently added' },
  { key: 'contacted', label: 'Recently contacted' },
  { key: 'met', label: 'Met date' },
  { key: 'name', label: 'Name' },
];

const plural = (n: number) => `${n} ${n === 1 ? 'person' : 'people'}`;

type Filter = 'reminder' | 'due' | 'recent' | 'noname' | 'archived';

const FILTERS: { key: Filter; label: string }[] = [
  { key: 'due', label: 'Due' },
  { key: 'reminder', label: 'Has reminder' },
  { key: 'recent', label: 'Met last 30 days' },
  { key: 'noname', label: 'No name' },
  { key: 'archived', label: 'Archived' },
];

export default function PeopleScreen() {
  const c = useTheme();
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState<ListSort>('added');
  const [tagId, setTagId] = useState<string | null>(null);
  const [filters, setFilters] = useState<Set<Filter>>(new Set());
  const today = todayISO();

  const { data: tags } = useData(listTags, []);
  const circlePicker = pickerCircles(tags ?? [], tagId ? [tagId] : []);
  const { data: subtitle } = useData(async () => {
    const config = parseSubtitleConfig(await getSetting('subtitle_config'));
    const defs = await listFieldDefs(true);
    const fields = new Map<string, FieldInfo>(defs.map((d) => [d.id, { name: d.name, type: d.type }]));
    const fieldIds = config.items.flatMap((i) => (i.on && i.key.startsWith('field:') ? [i.key.slice(6)] : []));
    return { config, fields, fieldIds };
  }, []);
  const { data: people } = useData(
    () =>
      listPeople({
        search,
        sort,
        tagId,
        hasReminder: filters.has('reminder') || filters.has('due'),
        metRecently: filters.has('recent'),
        noName: filters.has('noname'),
        archived: filters.has('archived'),
        fieldIds: subtitle?.fieldIds,
      }),
    [search, sort, tagId, filters, subtitle],
  );

  const shown = useMemo(() => {
    if (!people || !filters.has('due')) return people;
    return people.filter((p) => p.next_due && p.rule_active && effectiveDue(p.next_due, p.snoozed_until) <= today);
  }, [people, filters, today]);

  const toggleFilter = (key: Filter) =>
    setFilters((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  const cycleSort = () => setSort(SORTS[(SORTS.findIndex((s) => s.key === sort) + 1) % SORTS.length].key);

  const narrowed = Boolean(search.trim() || filters.size || tagId);
  const deleteAllShown = () => {
    if (!shown?.length) return;
    confirmDeletePeople(
      shown,
      `Delete ${plural(shown.length)}?`,
      'Everyone in these results and everything about them will be deleted from Tipotongue. This can’t be undone.',
    );
  };

  const onLongPress = (p: PersonListRow) => {
    const title = displayTitle(p, today).title;
    showMenu(title, [
      { text: 'Log contact today', onPress: () => logContactToday(p.id) },
      {
        text: p.archived ? 'Unarchive' : 'Archive',
        onPress: () => updatePerson(p.id, { archived: p.archived ? 0 : 1 }),
      },
      {
        text: 'Delete',
        destructive: true,
        onPress: () =>
          confirmDeletePeople([p], 'Delete permanently?', `${title} and everything about them will be deleted.`),
      },
    ]);
  };

  const renderItem = ({ item }: { item: PersonListRow }) => {
    const { title, subtitle: line } = subtitle
      ? listTitles(item, subtitle.config, subtitle.fields, today)
      : displayTitle(item, today);
    const due = item.next_due && item.rule_active ? effectiveDue(item.next_due, item.snoozed_until) : null;
    const bucket = due ? dueBucket(due, today) : null;
    const dot = bucket === 'overdue' ? c.danger : bucket === 'today' ? c.warn : null;
    return (
      <Row
        title={title}
        subtitle={line}
        left={<Avatar name={item.name} path={item.photo_path} seed={item.id} />}
        right={dot ? <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: dot }} /> : null}
        onPress={() => router.push(`/person/${item.id}`)}
        onLongPress={() => onLongPress(item)}
      />
    );
  };

  return (
    <View style={{ flex: 1 }}>
      <View style={{ paddingHorizontal: 16, paddingTop: 8, gap: 8 }}>
        <Input value={search} onChangeText={setSearch} placeholder="Search names, traits, places, notes…" returnKeyType="search" />
      </View>
      <View style={{ paddingVertical: 10 }}>
        <ChipRow scroll>
          {FILTERS.map((f) => (
            <Chip key={f.key} label={f.label} active={filters.has(f.key)} onPress={() => toggleFilter(f.key)} />
          ))}
          {circlePicker.shown.map((t) => (
            <Chip key={t.id} label={t.name} active={tagId === t.id} onPress={() => setTagId(tagId === t.id ? null : t.id)} />
          ))}
          <CircleSearch
            circles={tags ?? []}
            selected={tagId ? [tagId] : []}
            hidden={circlePicker.hidden}
            onPick={(id) => setTagId(tagId === id ? null : id)}
          />
        </ChipRow>
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingBottom: 6 }}>
        <Pressable onPress={cycleSort} style={{ flex: 1 }}>
          <T variant="small">
            {shown ? `${plural(shown.length)} · ` : ''}Sort: {SORTS.find((s) => s.key === sort)?.label} ▾
          </T>
        </Pressable>
        {narrowed && shown?.length ? <Button title="Delete all" kind="danger" small onPress={deleteAllShown} /> : null}
      </View>
      <FlatList
        data={shown ?? []}
        keyExtractor={(p) => p.id}
        renderItem={renderItem}
        ItemSeparatorComponent={Divider}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingBottom: 100 }}
        ListEmptyComponent={
          shown ? (
            search || filters.size || tagId ? (
              <Empty title="No matches" body="Try a different search or clear the filters." />
            ) : (
              <Empty title="No one yet" body="Tap + after you meet someone. A short description is enough." />
            )
          ) : undefined
        }
      />
      <Fab onPress={() => router.push('/add')} />
    </View>
  );
}
