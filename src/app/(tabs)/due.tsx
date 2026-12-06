import { router } from 'expo-router';
import { useState } from 'react';
import { SectionList, View } from 'react-native';

import { logContactToday } from '@/db/people';
import { type DueRow, listActiveRules, snoozeRule } from '@/db/reminders';
import { addDays, type ISODate, relativeDue, todayISO } from '@/lib/dates';
import { displayTitle } from '@/lib/display';
import { type DueBucket, dueBucket, effectiveDue } from '@/lib/reminders';
import { Avatar, Button, Chip, ChipRow, Divider, Empty, Row, T } from '@/ui/components';
import { pickDate } from '@/ui/pickers';
import { useTheme } from '@/ui/theme';
import { useData } from '@/ui/useData';

const TITLES: Record<DueBucket, string> = {
  overdue: 'Overdue',
  today: 'Today',
  week: 'This week',
  upcoming: 'Upcoming',
};

type Item = DueRow & { due: ISODate };

export default function DueScreen() {
  const c = useTheme();
  const today = todayISO();
  const [snoozing, setSnoozing] = useState<string | null>(null);

  const { data: sections } = useData(async () => {
    const rules = await listActiveRules();
    const items: Item[] = rules
      .map((r) => ({ ...r, due: effectiveDue(r.next_due, r.snoozed_until) }))
      .sort((a, b) => (a.due < b.due ? -1 : 1));
    const order: DueBucket[] = ['overdue', 'today', 'week', 'upcoming'];
    return order
      .map((bucket) => ({ bucket, title: TITLES[bucket], data: items.filter((i) => dueBucket(i.due, today) === bucket) }))
      .filter((s) => s.data.length > 0);
  }, [today]);

  const snooze = async (item: Item, until: ISODate | null) => {
    setSnoozing(null);
    if (until) await snoozeRule(item.person_id, until);
  };

  return (
    <SectionList
      sections={sections ?? []}
      keyExtractor={(i) => i.person_id}
      ItemSeparatorComponent={Divider}
      stickySectionHeadersEnabled={false}
      contentContainerStyle={{ paddingBottom: 40 }}
      renderSectionHeader={({ section }) => (
        <T
          variant="heading"
          style={{
            paddingHorizontal: 16,
            paddingTop: 18,
            paddingBottom: 6,
            color: section.bucket === 'overdue' ? c.danger : section.bucket === 'today' ? c.warn : c.muted,
          }}
        >
          {section.title}
        </T>
      )}
      renderItem={({ item, section }) => {
        const actionable = section.bucket === 'overdue' || section.bucket === 'today';
        return (
          <View>
            <Row
              title={displayTitle(item, today).title}
              subtitle={`${relativeDue(item.due, today)}${item.snoozed_until && item.snoozed_until > item.next_due ? ' · snoozed' : ''}`}
              left={<Avatar name={item.name} path={item.photo_path} seed={item.person_id} />}
              onPress={() => router.push(`/person/${item.person_id}`)}
            />
            {actionable ? (
              <View style={{ flexDirection: 'row', gap: 8, paddingLeft: 72, paddingRight: 16, paddingBottom: 10 }}>
                <Button title="✓ Done" small onPress={() => logContactToday(item.person_id)} />
                <Button
                  title="Snooze"
                  small
                  kind="secondary"
                  onPress={() => setSnoozing(snoozing === item.person_id ? null : item.person_id)}
                />
              </View>
            ) : null}
            {snoozing === item.person_id ? (
              <View style={{ paddingLeft: 72, paddingRight: 16, paddingBottom: 12 }}>
                <ChipRow>
                  <Chip label="1 day" onPress={() => snooze(item, addDays(today, 1))} />
                  <Chip label="3 days" onPress={() => snooze(item, addDays(today, 3))} />
                  <Chip label="1 week" onPress={() => snooze(item, addDays(today, 7))} />
                  <Chip label="Pick date…" onPress={async () => snooze(item, await pickDate(addDays(today, 1)))} />
                </ChipRow>
              </View>
            ) : null}
          </View>
        );
      }}
      ListEmptyComponent={
        sections ? (
          <Empty
            title="Nobody to reach out to"
            body="Open a person and tap “Set reminder” to get nudged every so often, at slightly different times."
          />
        ) : undefined
      }
    />
  );
}
