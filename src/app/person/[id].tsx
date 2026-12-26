import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Alert, Linking, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { listFieldDefs } from '@/db/fields';
import { deleteInteraction, getPersonDetail, updatePerson } from '@/db/people';
import { snoozeRule } from '@/db/reminders';
import { listRelations, type Relation } from '@/db/relationships';
import { listTags } from '@/db/tags';
import type { FieldDef, Interaction, Link } from '@/db/types';
import {
  applyContactPush,
  createPhoneContact,
  describeContactPush,
  getContactInfo,
  isEmptyPush,
  type LinkedContactInfo,
  openInContacts,
  pickAndLinkContact,
  prepareContactPush,
  refreshContactPhotoIfStale,
  unlinkContact,
  applyContactPhoto,
} from '@/lib/contacts';
import { addDays, formatDate, formatShort, todayISO } from '@/lib/dates';
import { formatFieldValue, hasNothingToShow, metText } from '@/lib/details';
import { displayTitle } from '@/lib/display';
import { LINK_LABELS, linkUrl } from '@/lib/links';
import { deletePhoto, pickPhoto, storePhoto } from '@/lib/photos';
import { describeRule, dueBucket, effectiveDue } from '@/lib/reminders';
import { FieldEditor } from '@/person/FieldEditor';
import { FieldPickerSheet } from '@/person/FieldPickerSheet';
import { AddRelationshipSheet, EditRelationshipSheet, relationTitle } from '@/person/RelationshipSheets';
import { LinkSheet, LogContactSheet, ReminderSheet, TagSheet } from '@/person/Sheets';
import { Avatar, Button, Card, Chip, ChipRow, Input, Row, Section, T } from '@/ui/components';
import { confirmDeletePeople } from '@/ui/confirmDelete';
import { showMenu } from '@/ui/menu';
import { pickDate } from '@/ui/pickers';
import { useTheme } from '@/ui/theme';
import { useAutosave } from '@/ui/useAutosave';
import { useData } from '@/ui/useData';
import { useKeyboardHeight } from '@/ui/useKeyboardHeight';

type SheetName = 'log' | 'reminder' | 'link' | 'tags' | 'field' | 'relationship' | null;

function InlineText({
  value,
  placeholder,
  onSave,
  big,
  multiline,
}: {
  value: string | null;
  placeholder: string;
  onSave: (v: string) => void;
  big?: boolean;
  multiline?: boolean;
}) {
  const { text, change, flush } = useAutosave(value ?? '', onSave);
  return (
    <Input
      value={text}
      onChangeText={change}
      onBlur={flush}
      placeholder={placeholder}
      multiline={multiline}
      style={[
        big ? { fontSize: 20, fontWeight: '700' } : {},
        multiline ? { minHeight: 90 } : {},
      ]}
    />
  );
}

/** A label over its value, for the read-only view. */
function InfoRow({ label, value, onPress }: { label: string; value: string; onPress?: () => void }) {
  const c = useTheme();
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => ({
        paddingVertical: 8,
        paddingHorizontal: 16,
        gap: 2,
        backgroundColor: pressed && onPress ? c.chip : 'transparent',
      })}
    >
      <T variant="small">{label}</T>
      <T>{value}</T>
    </Pressable>
  );
}

const TIMELINE_PREVIEW = 3;

export default function PersonScreen() {
  const { id, edit } = useLocalSearchParams<{ id: string; edit?: string }>();
  const c = useTheme();
  const insets = useSafeAreaInsets();
  const keyboard = useKeyboardHeight();
  const today = todayISO();
  const [sheet, setSheet] = useState<SheetName>(null);
  const [editingLink, setEditingLink] = useState<Link | null>(null);
  const [editingRelation, setEditingRelation] = useState<Relation | null>(null);
  const [pendingFields, setPendingFields] = useState<string[]>([]);
  const [focusField, setFocusField] = useState<string | null>(null);
  const [contactLookup, setContactLookup] = useState<{ id: string; info: LinkedContactInfo | null } | null>(null);
  const [contactVersion, setContactVersion] = useState(0);
  const [mode, setMode] = useState<'view' | 'edit' | null>(edit ? 'edit' : null);
  const [fullTimeline, setFullTimeline] = useState(false);

  const { data: detail } = useData(() => getPersonDetail(id), [id]);
  const { data: defs } = useData(() => listFieldDefs(true), []);
  const { data: allTags } = useData(listTags, []);
  const { data: relations } = useData(() => listRelations(id), [id]);

  const person = detail?.person;

  useEffect(() => {
    if (!person) return;
    refreshContactPhotoIfStale(person).catch(() => {});
    // Only on open, not on every edit.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [person?.id]);

  const contactId = person?.phone_contact_id ?? null;
  useEffect(() => {
    if (!contactId) return;
    getContactInfo(contactId).then((info) => setContactLookup({ id: contactId, info }));
  }, [contactId, contactVersion]);
  // null while loading or unlinked; 'missing' when the linked contact can't be read.
  const contact: LinkedContactInfo | null | 'missing' =
    contactId && contactLookup?.id === contactId ? (contactLookup.info ?? 'missing') : null;

  const filledIds = useMemo(() => new Set(detail?.fields.map((f) => f.field_id) ?? []), [detail]);
  const shownFields = useMemo(() => {
    if (!detail || !defs) return [];
    const values = new Map(detail.fields.map((f) => [f.field_id, f.value]));
    const ids = new Set([...values.keys(), ...pendingFields]);
    return defs.filter((d) => ids.has(d.id)).map((def) => ({ def, value: values.get(def.id) ?? null }));
  }, [detail, defs, pendingFields]);

  const sections = useMemo(() => {
    const groups = new Map<string, typeof shownFields>();
    for (const f of shownFields) {
      const key = f.def.section ?? 'Details';
      groups.set(key, [...(groups.get(key) ?? []), f]);
    }
    return [...groups.entries()];
  }, [shownFields]);

  // Decided once on open, so it doesn't flip to View as details get filled in.
  if (mode === null && detail && relations) setMode(hasNothingToShow(detail, relations.length) ? 'edit' : 'view');

  const suggestions = useMemo(
    () => defs?.filter((d) => d.suggested && !d.archived && !filledIds.has(d.id) && !pendingFields.includes(d.id)) ?? [],
    [defs, filledIds, pendingFields],
  );

  if (!detail || !person || !defs) {
    return <Stack.Screen options={{ title: '' }} />;
  }

  const { tags, links, interactions, rule } = detail;
  const { title } = displayTitle({ ...person, first_tag: tags[0]?.name }, today);
  const save = (patch: Parameters<typeof updatePerson>[1]) => updatePerson(person.id, patch);

  const showField = (def: FieldDef) => {
    setPendingFields((p) => (p.includes(def.id) ? p : [...p, def.id]));
    setFocusField(def.id);
  };
  const hideField = (fieldId: string) => setPendingFields((p) => p.filter((x) => x !== fieldId));

  const phones = [
    ...links.filter((l) => l.kind === 'phone').map((l) => l.value),
    ...(contact && contact !== 'missing' ? contact.phones.map((p) => p.number) : []),
  ];

  const changePhoto = () => {
    const options: { text: string; onPress: () => void; destructive?: boolean }[] = [
      {
        text: 'Take photo',
        onPress: async () => {
          const uri = await pickPhoto('camera');
          if (uri) await save({ photo_path: await storePhoto(uri, person.id, person.photo_path), photo_source: 'local' });
        },
      },
      {
        text: 'Choose from gallery',
        onPress: async () => {
          const uri = await pickPhoto('library');
          if (uri) await save({ photo_path: await storePhoto(uri, person.id, person.photo_path), photo_source: 'local' });
        },
      },
    ];
    if (person.phone_contact_id) {
      options.push({
        text: 'Use phone contact photo',
        onPress: async () => {
          if (!(await applyContactPhoto(person))) Alert.alert('No photo', 'The linked phone contact has no photo.');
        },
      });
    }
    if (person.photo_path) {
      options.push({
        text: 'Remove photo',
        destructive: true,
        onPress: async () => {
          deletePhoto(person.photo_path!);
          await save({ photo_path: null, photo_source: 'none' });
        },
      });
    }
    showMenu('Photo', options);
  };

  const openLink = async (l: Link) => {
    const url = linkUrl(l.kind, l.value);
    if (!url) return Alert.alert(LINK_LABELS[l.kind], l.value);
    try {
      await Linking.openURL(url);
    } catch {
      Alert.alert('Could not open', url);
    }
  };

  const linkContact = async () => {
    try {
      await pickAndLinkContact(person);
    } catch (e) {
      Alert.alert('Could not link contact', String(e));
    }
  };

  const pushToContact = async () => {
    const contactKey = person.phone_contact_id!;
    const plan = await prepareContactPush(contactKey, person, links);
    if (!plan) return Alert.alert('Could not read the phone contact', 'Check that it still exists and that contacts permission is on.');
    if (!plan.editable) return Alert.alert('Can’t be edited', `This contact is only stored in ${plan.skipped}, which doesn’t accept changes from other apps.`);
    if (isEmptyPush(plan)) return Alert.alert('Already up to date', 'Every copy of the phone contact already has this name, photo, and every phone number and email here.');
    Alert.alert(
      'Update phone contact?',
      `${describeContactPush(plan).join('\n')}\n\nNothing is removed from the contact. If it syncs with an account (Google, Exchange), the change goes there too.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Update',
          onPress: async () => {
            try {
              await applyContactPush(person, contactKey, plan);
              setContactVersion((v) => v + 1);
            } catch (e) {
              Alert.alert('Could not update the contact', String(e));
            }
          },
        },
      ],
      { cancelable: true },
    );
  };

  const contactMenu = () =>
    showMenu(contact && contact !== 'missing' ? (contact.fullName ?? 'Phone contact') : 'Phone contact', [
      { text: 'Open in Contacts', onPress: () => openInContacts(person.phone_contact_id!) },
      { text: 'Update phone contact from here', onPress: pushToContact },
      { text: 'Link a different contact', onPress: linkContact },
      { text: 'Unlink', destructive: true, onPress: () => unlinkContact(person) },
    ]);

  const createContact = async () => {
    const created = await createPhoneContact(person, links);
    if (created) {
      Alert.alert('Link the new contact?', 'Pick the contact you just created to link it.', [
        { text: 'Not now', style: 'cancel' },
        { text: 'Pick contact', onPress: linkContact },
      ], { cancelable: true });
    }
  };

  const interactionMenu = (i: Interaction) =>
    Alert.alert(formatDate(i.on_date), i.note ?? undefined, [
      { text: 'Delete', style: 'destructive', onPress: () => deleteInteraction(i) },
      { text: 'Cancel', style: 'cancel' },
    ], { cancelable: true });

  const remove = () =>
    confirmDeletePeople(
      [person],
      'Delete permanently?',
      `${title} and everything about them will be deleted. This can’t be undone.`,
      () => router.back(),
    );

  const due = rule ? effectiveDue(rule.next_due, rule.snoozed_until) : null;
  const bucket = due ? dueBucket(due, today) : null;
  const reminderLabel = !rule
    ? '⏰ Set reminder'
    : !rule.active
      ? '⏸ Reminder paused'
      : bucket === 'overdue' || bucket === 'today'
        ? `⏰ ${due === today ? 'Reach out today' : `Overdue since ${formatShort(due!)}`}`
        : `⏰ Reach out around ${formatShort(due!)}`;

  const relationCard = (
    <Card style={{ paddingHorizontal: 0, paddingVertical: 4, gap: 0 }}>
      {(relations ?? []).map((r) => (
        <Row
          key={r.id}
          left={
            <Avatar
              name={r.other_id ? r.other_name : 'Me'}
              path={r.other_photo_path}
              seed={r.other_id ?? 'me'}
              size={36}
            />
          }
          title={relationTitle(r)}
          subtitle={[r.other_label, r.note].filter(Boolean).join(' · ')}
          onPress={r.other_id ? () => router.push(`/person/${r.other_id}`) : () => setEditingRelation(r)}
          onLongPress={() => setEditingRelation(r)}
        />
      ))}
    </Card>
  );
  const contactCard = (
    <Card>
      {person.phone_contact_id ? (
        contact === 'missing' ? (
          <>
            <T variant="muted">Contact link broken. The contact may have been deleted, or contacts permission was removed.</T>
            <Button title="Relink" kind="secondary" onPress={linkContact} />
          </>
        ) : (
          <>
            <Pressable onPress={contactMenu}>
              <T variant="label">{contact?.fullName ?? 'Linked contact'} ›</T>
            </Pressable>
            {contact?.phones.map((p, i) => (
              <Pressable key={`p${i}`} onPress={() => Linking.openURL(linkUrl('phone', p.number)!)}>
                <T>
                  📞 {p.number}
                  {p.label ? <T variant="small"> {p.label} · from Contacts</T> : <T variant="small"> from Contacts</T>}
                </T>
              </Pressable>
            ))}
            {contact?.emails.map((e, i) => (
              <Pressable key={`e${i}`} onPress={() => Linking.openURL(`mailto:${e.address}`)}>
                <T>
                  ✉️ {e.address} <T variant="small">from Contacts</T>
                </T>
              </Pressable>
            ))}
          </>
        )
      ) : (
        <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
          <Button title="Link phone contact" kind="secondary" onPress={linkContact} />
          <Button title="Create phone contact" kind="secondary" onPress={createContact} />
        </View>
      )}
    </Card>
  );
  const linkCard = (
    <Card style={{ paddingHorizontal: 0, paddingVertical: 4, gap: 0 }}>
      {links.map((l) => (
        <Row
          key={l.id}
          title={l.value}
          subtitle={[LINK_LABELS[l.kind], l.label].filter(Boolean).join(' · ')}
          onPress={() => openLink(l)}
          onLongPress={() => {
            setEditingLink(l);
            setSheet('link');
          }}
        />
      ))}
    </Card>
  );
  const kindLabel = (i: Interaction) => (i.kind === 'met' ? 'In person' : i.kind[0].toUpperCase() + i.kind.slice(1));
  const timelineCard = (list: Interaction[]) => (
    <Card style={{ paddingHorizontal: 0, paddingVertical: 4, gap: 0 }}>
      {list.map((i) => (
        <Row
          key={i.id}
          title={`${formatShort(i.on_date)} · ${i.kind === 'circle' ? i.note : kindLabel(i)}`}
          subtitle={i.kind === 'circle' ? null : [i.note, i.counts_as_contact ? null : 'not counted'].filter(Boolean).join(' · ') || null}
          onLongPress={() => interactionMenu(i)}
        />
      ))}
    </Card>
  );
  const webButton = relations?.length ? (
    <Button title="Web" kind="ghost" small onPress={() => router.navigate({ pathname: '/web', params: { focus: person.id } })} />
  ) : null;

  const editing = mode === 'edit';
  const editAt = (fieldId?: string) => {
    setFocusField(fieldId ?? null);
    setMode('edit');
  };
  const met = metText(person);
  const lastContact = interactions.find((i) => i.counts_as_contact);
  const viewSections = sections
    .map(([section, fields]) => [section, fields.flatMap(({ def, value }) => {
      const text = formatFieldValue(def.type, value);
      return text ? [{ def, text }] : [];
    })] as const)
    .filter(([, fields]) => fields.length > 0);

  return (
    <>
      <Stack.Screen
        options={{
          title,
          headerRight: () =>
            mode ? (
              <Button title={editing ? 'Done' : 'Edit'} kind="ghost" small onPress={() => setMode(editing ? 'view' : 'edit')} />
            ) : null,
        }}
      />
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ padding: 16, gap: 18, paddingBottom: 60 + (keyboard || insets.bottom) }}
      >
        {editing ? (
          <>
            <View style={{ flexDirection: 'row', gap: 14, alignItems: 'center' }}>
              <Pressable onPress={changePhoto} accessibilityLabel="Change photo">
                <Avatar name={person.name} path={person.photo_path} seed={person.id} size={72} />
              </Pressable>
              <View style={{ flex: 1, gap: 8 }}>
                <InlineText value={person.name} placeholder="Name" big onSave={(v) => save({ name: v })} />
                <InlineText value={person.description} placeholder="Description" onSave={(v) => save({ description: v })} />
              </View>
            </View>

            <ChipRow>
              {tags.map((t) => (
                <Chip key={t.id} label={t.role ? `${t.name} · ${t.role}` : t.name} active={!!t.active} onPress={() => setSheet('tags')} />
              ))}
              <Chip label={tags.length ? 'Edit circles' : '+ Circles'} onPress={() => setSheet('tags')} />
            </ChipRow>

            <Card>
              <T variant="heading">Met</T>
              <ChipRow>
                <Chip
                  label={person.met_on ? formatDate(person.met_on, { approx: !!person.met_on_approx }) : 'Date unknown'}
                  active={!!person.met_on}
                  onPress={async () => {
                    const d = await pickDate(person.met_on);
                    if (d) await save({ met_on: d });
                  }}
                />
                {person.met_on ? (
                  <Chip label="Approximate" active={!!person.met_on_approx} onPress={() => save({ met_on_approx: person.met_on_approx ? 0 : 1 })} />
                ) : null}
                {person.met_on ? <Chip label="Clear" onPress={() => save({ met_on: null, met_on_approx: 0 })} /> : null}
              </ChipRow>
              <InlineText value={person.met_place} placeholder="Where" onSave={(v) => save({ met_place: v })} />
            </Card>
          </>
        ) : (
          <>
            <View style={{ flexDirection: 'row', gap: 14, alignItems: 'center' }}>
              <Pressable onPress={changePhoto} accessibilityLabel="Change photo">
                <Avatar name={person.name} path={person.photo_path} seed={person.id} size={72} />
              </Pressable>
              <Pressable style={{ flex: 1, gap: 4 }} onPress={() => editAt()}>
                <T variant="title">{person.name?.trim() || title}</T>
                {person.description ? <T variant="muted">{person.description}</T> : null}
                {person.archived ? <T variant="small">Archived</T> : null}
              </Pressable>
            </View>

            {tags.length ? (
              <ChipRow>
                {tags.map((t) => (
                  <Chip key={t.id} label={t.role ? `${t.name} · ${t.role}` : t.name} active={!!t.active} onPress={() => setSheet('tags')} />
                ))}
              </ChipRow>
            ) : null}
          </>
        )}

        <View style={{ gap: 10 }}>
          <Pressable
            onPress={() => setSheet('reminder')}
            style={{
              backgroundColor: bucket === 'overdue' ? c.danger + '22' : bucket === 'today' ? c.warn + '22' : c.chip,
              borderRadius: 12,
              padding: 12,
              gap: 2,
            }}
          >
            <T variant="label" style={{ color: bucket === 'overdue' ? c.danger : bucket === 'today' ? c.warn : c.text }}>
              {reminderLabel}
            </T>
            {rule ? <T variant="small">{describeRule(rule.interval_value, rule.interval_unit, rule.jitter_days)}</T> : null}
          </Pressable>
          {rule && rule.active && (bucket === 'overdue' || bucket === 'today') ? (
            <ChipRow>
              <Chip label="Snooze 1 day" onPress={() => snoozeRule(person.id, addDays(today, 1))} />
              <Chip label="3 days" onPress={() => snoozeRule(person.id, addDays(today, 3))} />
              <Chip label="1 week" onPress={() => snoozeRule(person.id, addDays(today, 7))} />
            </ChipRow>
          ) : null}
          <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
            <Button title="✓ Log contact" onPress={() => setSheet('log')} />
            {phones[0] ? <Button title="Call" kind="secondary" onPress={() => Linking.openURL(linkUrl('phone', phones[0])!)} /> : null}
            {phones[0] ? (
              <Button
                title="Text"
                kind="secondary"
                onPress={() => Linking.openURL(`sms:${phones[0].replace(/[^\d+]/g, '')}`)}
              />
            ) : null}
          </View>
        </View>

        {editing ? (
          <>
            {sections.map(([section, fields]) => (
              <Section key={section} title={section}>
                <Card>
                  {fields.map(({ def, value }) => (
                    <FieldEditor
                      key={def.id}
                      personId={person.id}
                      def={def}
                      value={value}
                      autoFocus={focusField === def.id}
                      onRemove={() => hideField(def.id)}
                    />
                  ))}
                </Card>
              </Section>
            ))}

            <Section title="Add details">
              <ChipRow>
                {suggestions.map((d) => (
                  <Chip key={d.id} label={`+ ${d.name}`} onPress={() => showField(d)} />
                ))}
                <Chip label="+ Add field…" onPress={() => setSheet('field')} />
              </ChipRow>
            </Section>

            <Section
              title="Relationships"
              right={
                <View style={{ flexDirection: 'row' }}>
                  {webButton}
                  <Button title="+ Add" kind="ghost" small onPress={() => setSheet('relationship')} />
                </View>
              }
            >
              {!relations?.length ? (
                <T variant="muted">Family, friends, partners, coworkers, including you.</T>
              ) : (
                relationCard
              )}
            </Section>

            <Section title="Phone contact">{contactCard}</Section>

            <Section
              title="Links"
              right={
                <Button
                  title="+ Add"
                  kind="ghost"
                  small
                  onPress={() => {
                    setEditingLink(null);
                    setSheet('link');
                  }}
                />
              }
            >
              {links.length === 0 ? (
                <T variant="muted">Social profiles, phone numbers, emails, websites.</T>
              ) : (
                linkCard
              )}
            </Section>

            <Section title="Notes">
              <InlineText value={person.notes} placeholder="Anything worth remembering" multiline onSave={(v) => save({ notes: v })} />
            </Section>

            <Section title="Timeline" right={<Button title="+ Add" kind="ghost" small onPress={() => setSheet('log')} />}>
              {interactions.length === 0 ? (
                <T variant="muted">No contact logged yet.</T>
              ) : (
                timelineCard(interactions)
              )}
            </Section>

            <View style={{ flexDirection: 'row', gap: 10 }}>
              <Button
                title={person.archived ? 'Unarchive' : 'Archive'}
                kind="secondary"
                onPress={() => save({ archived: person.archived ? 0 : 1 })}
                style={{ flex: 1 }}
              />
              <Button title="Delete" kind="danger" onPress={remove} style={{ flex: 1 }} />
            </View>
          </>
        ) : (
          <>
        {met || lastContact ? (
              <Card style={{ paddingHorizontal: 0, paddingVertical: 4, gap: 0 }}>
                {met ? <InfoRow label="Met" value={met} onPress={() => editAt()} /> : null}
                {lastContact ? (
                  <InfoRow label="Last contact" value={`${formatShort(lastContact.on_date)} · ${kindLabel(lastContact)}`} />
                ) : null}
              </Card>
            ) : null}

            {viewSections.map(([section, fields]) => (
              <Section key={section} title={section}>
                <Card style={{ paddingHorizontal: 0, paddingVertical: 4, gap: 0 }}>
                  {fields.map(({ def, text }) => (
                    <InfoRow key={def.id} label={def.name} value={text} onPress={() => editAt(def.id)} />
                  ))}
                </Card>
              </Section>
            ))}

            {relations?.length ? (
              <Section title="Relationships" right={webButton}>
                {relationCard}
              </Section>
            ) : null}

            {person.phone_contact_id ? <Section title="Phone contact">{contactCard}</Section> : null}

            {links.length ? <Section title="Links">{linkCard}</Section> : null}

            {person.notes?.trim() ? (
              <Section title="Notes">
                <Card>
                  <Pressable onPress={() => editAt()}>
                    <T>{person.notes.trim()}</T>
                  </Pressable>
                </Card>
              </Section>
            ) : null}

            {interactions.length ? (
              <Section
                title="Timeline"
                right={
                  interactions.length > TIMELINE_PREVIEW ? (
                    <Button
                      title={fullTimeline ? 'Show less' : `Show all ${interactions.length}`}
                      kind="ghost"
                      small
                      onPress={() => setFullTimeline((v) => !v)}
                    />
                  ) : null
                }
              >
                {timelineCard(fullTimeline ? interactions : interactions.slice(0, TIMELINE_PREVIEW))}
              </Section>
            ) : null}
          </>
        )}
        <T variant="small" style={{ textAlign: 'center' }}>
          Added {formatDate(person.created_at.slice(0, 10))}
        </T>
      </ScrollView>

      <LogContactSheet personId={person.id} visible={sheet === 'log'} onClose={() => setSheet(null)} />
      <ReminderSheet personId={person.id} rule={rule} visible={sheet === 'reminder'} onClose={() => setSheet(null)} />
      <AddRelationshipSheet
        personId={person.id}
        personTitle={title}
        visible={sheet === 'relationship'}
        onClose={() => setSheet(null)}
      />
      <EditRelationshipSheet
        personId={person.id}
        personTitle={title}
        relation={editingRelation}
        onClose={() => setEditingRelation(null)}
      />
      <LinkSheet personId={person.id} link={editingLink} visible={sheet === 'link'} onClose={() => setSheet(null)} />
      <TagSheet personId={person.id} current={tags} allTags={allTags ?? []} visible={sheet === 'tags'} onClose={() => setSheet(null)} />
      <FieldPickerSheet
        visible={sheet === 'field'}
        onClose={() => setSheet(null)}
        defs={defs}
        usedIds={new Set([...filledIds, ...pendingFields])}
        onPicked={showField}
      />
    </>
  );
}

