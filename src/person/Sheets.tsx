import { useEffect, useState } from 'react';
import { Alert, Switch, View } from 'react-native';

import { addInteraction, addLink, deleteLink, updateLink } from '@/db/people';
import { deleteRule, rerollRule, saveRule } from '@/db/reminders';
import { getSettings } from '@/db/settings';
import { getOrCreateTag, setPersonTags, type TagWithCount } from '@/db/tags';
import { INTERACTION_KINDS, type InteractionKind, type Link, type PersonCircle, type ReminderRule } from '@/db/types';
import { formatDate, formatShort, type ISODate, todayISO } from '@/lib/dates';
import { LINK_KINDS, LINK_LABELS, type LinkKind } from '@/lib/links';
import { ensureNotificationPermission } from '@/lib/notifications';
import { describeRule, effectiveDue, INTERVAL_UNITS, type IntervalUnit, maxJitter } from '@/lib/reminders';
import { pickerCircles } from '@/lib/circles';
import { CircleSearch } from '@/ui/CircleSearch';
import { Button, Chip, ChipRow, Input, Sheet, T } from '@/ui/components';
import { pickDate } from '@/ui/pickers';

const KIND_LABELS: Record<InteractionKind, string> = {
  met: 'In person',
  text: 'Text',
  call: 'Call',
  social: 'Social',
  other: 'Other',
  circle: 'Circle',
};

type SheetProps = { visible: boolean; onClose: () => void };
type FormProps = { onClose: () => void };

// Each sheet mounts its form only while open, so every open starts from fresh props.

export function LogContactSheet({ personId, visible, onClose }: SheetProps & { personId: string }) {
  return (
    <Sheet visible={visible} onClose={onClose} title="Log contact">
      {visible ? <LogContactForm personId={personId} onClose={onClose} /> : null}
    </Sheet>
  );
}

function LogContactForm({ personId, onClose }: FormProps & { personId: string }) {
  const [date, setDate] = useState<ISODate>(todayISO());
  const [kind, setKind] = useState<InteractionKind>('text');
  const [note, setNote] = useState('');
  const [counts, setCounts] = useState(true);

  const save = async () => {
    await addInteraction(personId, { on_date: date, kind, note, counts_as_contact: counts });
    onClose();
  };

  return (
    <>
      <ChipRow>
        {INTERACTION_KINDS.map((k) => (
          <Chip key={k} label={KIND_LABELS[k]} active={kind === k} onPress={() => setKind(k)} />
        ))}
      </ChipRow>
      <ChipRow>
        <Chip
          label={date === todayISO() ? 'Today' : formatShort(date)}
          active
          onPress={async () => setDate((await pickDate(date)) ?? date)}
        />
      </ChipRow>
      <Input value={note} onChangeText={setNote} placeholder="Note (optional)" multiline style={{ minHeight: 70 }} />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <Switch value={counts} onValueChange={setCounts} />
        <T variant="muted" style={{ flex: 1 }}>
          Counts as contact (resets the reminder)
        </T>
      </View>
      <Button title="Save" onPress={save} />
    </>
  );
}

export function ReminderSheet({
  personId,
  rule,
  visible,
  onClose,
}: SheetProps & { personId: string; rule: ReminderRule | null }) {
  return (
    <Sheet visible={visible} onClose={onClose} title="Reminder">
      {visible ? <ReminderForm personId={personId} rule={rule} onClose={onClose} /> : null}
    </Sheet>
  );
}

function ReminderForm({ personId, rule, onClose }: FormProps & { personId: string; rule: ReminderRule | null }) {
  const [value, setValue] = useState(String(rule?.interval_value ?? 1));
  const [unit, setUnit] = useState<IntervalUnit>(rule?.interval_unit ?? 'month');
  const [jitter, setJitter] = useState(String(rule?.jitter_days ?? 5));
  const [active, setActive] = useState(rule ? !!rule.active : true);

  useEffect(() => {
    if (rule) return;
    getSettings().then((s) => {
      setValue(s.default_interval_value ?? '1');
      setUnit((s.default_interval_unit as IntervalUnit) ?? 'month');
      setJitter(s.default_jitter ?? '5');
    });
  }, [rule]);

  const n = Math.max(1, parseInt(value, 10) || 1);
  const cap = maxJitter(n, unit);
  const j = Math.min(Math.max(0, parseInt(jitter, 10) || 0), cap);

  const save = async () => {
    await saveRule(personId, { value: n, unit, jitter: j, active });
    if (active) {
      const granted = await ensureNotificationPermission(true);
      if (!granted) {
        Alert.alert(
          'Notifications are off',
          'Reminders will still show in the Due tab, but you won’t get a daily notification.',
        );
      }
    }
    onClose();
  };

  return (
    <>
      <T variant="muted">Remind me to reach out every</T>
      <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
        <View style={{ width: 70 }}>
          <Input value={value} onChangeText={setValue} keyboardType="number-pad" />
        </View>
        <ChipRow>
          {INTERVAL_UNITS.map((u) => (
            <Chip key={u} label={n === 1 ? u : `${u}s`} active={unit === u} onPress={() => setUnit(u)} />
          ))}
        </ChipRow>
      </View>
      <T variant="muted">give or take (days)</T>
      <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
        <View style={{ width: 70 }}>
          <Input value={jitter} onChangeText={setJitter} keyboardType="number-pad" />
        </View>
        <T variant="small">max {cap} for this interval</T>
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <Switch value={active} onValueChange={setActive} />
        <T variant="muted">Active</T>
      </View>
      <T variant="small">{describeRule(n, unit, j)}</T>
      {rule ? (
        <T variant="small">
          Next: {formatDate(effectiveDue(rule.next_due, rule.snoozed_until))}
          {rule.snoozed_until ? ' (snoozed)' : ''}
        </T>
      ) : null}
      <Button title="Save" onPress={save} />
      {rule ? (
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Button title="Re-roll date" kind="secondary" onPress={() => rerollRule(personId)} style={{ flex: 1 }} />
          <Button
            title="Remove"
            kind="danger"
            onPress={async () => {
              await deleteRule(personId);
              onClose();
            }}
            style={{ flex: 1 }}
          />
        </View>
      ) : null}
    </>
  );
}

export function LinkSheet({ personId, link, visible, onClose }: SheetProps & { personId: string; link: Link | null }) {
  return (
    <Sheet visible={visible} onClose={onClose} title={link ? 'Edit link' : 'Add link'}>
      {visible ? <LinkForm personId={personId} link={link} onClose={onClose} /> : null}
    </Sheet>
  );
}

function LinkForm({ personId, link, onClose }: FormProps & { personId: string; link: Link | null }) {
  const [kind, setKind] = useState<LinkKind>(link?.kind ?? 'instagram');
  const [value, setValue] = useState(link?.value ?? '');
  const [label, setLabel] = useState(link?.label ?? '');

  const save = async () => {
    if (!value.trim()) return;
    if (link) await updateLink(link.id, kind, value, label);
    else await addLink(personId, kind, value, label);
    onClose();
  };

  const placeholder =
    kind === 'phone' ? 'Phone number' : kind === 'email' ? 'Email address' : kind === 'mastodon' ? '@user@instance' : 'Handle or URL';

  return (
    <>
      <ChipRow>
        {LINK_KINDS.map((k) => (
          <Chip key={k} label={LINK_LABELS[k]} active={kind === k} onPress={() => setKind(k)} />
        ))}
      </ChipRow>
      <Input
        value={value}
        onChangeText={setValue}
        placeholder={placeholder}
        autoCapitalize="none"
        keyboardType={kind === 'phone' ? 'phone-pad' : kind === 'email' ? 'email-address' : 'default'}
      />
      <Input value={label} onChangeText={setLabel} placeholder="Label (optional), e.g. work" />
      <Button title="Save" onPress={save} disabled={!value.trim()} />
      {link ? (
        <Button
          title="Delete link"
          kind="danger"
          onPress={async () => {
            await deleteLink(link.id);
            onClose();
          }}
        />
      ) : null}
    </>
  );
}

export function TagSheet({
  personId,
  current,
  allTags,
  visible,
  onClose,
}: SheetProps & { personId: string; current: PersonCircle[]; allTags: TagWithCount[] }) {
  return (
    <Sheet visible={visible} onClose={onClose} title="Circles">
      {visible ? <TagForm personId={personId} current={current} allTags={allTags} onClose={onClose} /> : null}
    </Sheet>
  );
}

function TagForm({
  personId,
  current,
  allTags,
  onClose,
}: FormProps & { personId: string; current: PersonCircle[]; allTags: TagWithCount[] }) {
  const [selected, setSelected] = useState<string[]>(() => current.map((t) => t.id));
  const [roles, setRoles] = useState<Record<string, string>>(() =>
    Object.fromEntries(current.map((t) => [t.id, t.role ?? ''])),
  );
  const [text, setText] = useState('');
  // Circles they started in stay visible after unticking, so an inactive one can be ticked back.
  const picker = pickerCircles(allTags, [...selected, ...current.map((t) => t.id)]);

  const toggle = (id: string) => setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));

  const add = async () => {
    if (!text.trim()) return;
    const tag = await getOrCreateTag(text);
    setSelected((s) => (s.includes(tag.id) ? s : [...s, tag.id]));
    setText('');
  };

  const save = async () => {
    await setPersonTags(
      personId,
      selected.map((id) => ({ id, role: roles[id] })),
    );
    onClose();
  };

  return (
    <>
      <ChipRow>
        {picker.shown.map((t) => (
          <Chip key={t.id} label={t.name} active={selected.includes(t.id)} onPress={() => toggle(t.id)} />
        ))}
        <CircleSearch circles={allTags} selected={selected} hidden={picker.hidden} multi onPick={toggle} />
      </ChipRow>
      {selected.length ? <T variant="small">Their role, if they have one (optional)</T> : null}
      {allTags
        .filter((t) => selected.includes(t.id))
        .map((t) => (
          <View key={t.id} style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
            <T style={{ width: 96 }} numberOfLines={1}>
              {t.name}
            </T>
            <View style={{ flex: 1 }}>
              <Input
                value={roles[t.id] ?? ''}
                onChangeText={(v) => setRoles((r) => ({ ...r, [t.id]: v }))}
                placeholder="e.g. Pastor, Owner, Coach"
                autoCapitalize="words"
              />
            </View>
          </View>
        ))}
      <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
        <View style={{ flex: 1 }}>
          <Input value={text} onChangeText={setText} placeholder="New circle, e.g. Gym" onSubmitEditing={add} />
        </View>
        <Button title="Add" kind="secondary" small onPress={add} disabled={!text.trim()} />
      </View>
      <Button title="Save" onPress={save} />
    </>
  );
}
