import { useState } from 'react';
import { Alert, View } from 'react-native';

import { listPeople } from '@/db/people';
import {
  addRelationships,
  deleteRelationship,
  getOrCreateLabel,
  type LabelWithCount,
  listLabels,
  type Relation,
  updateRelationship,
} from '@/db/relationships';
import { displayTitle } from '@/lib/display';
import type { PartyId } from '@/lib/relationships';
import { Avatar, Button, Check, Chip, ChipRow, Input, Row, Sheet, T } from '@/ui/components';
import { useData } from '@/ui/useData';

const ME_KEY = '__me__';
const MAX_RESULTS = 40;

function LabelPicker({
  labels,
  value,
  onChange,
}: {
  labels: LabelWithCount[];
  value: string | null;
  onChange: (id: string) => void;
}) {
  const [text, setText] = useState('');
  const add = async () => {
    if (!text.trim()) return;
    const label = await getOrCreateLabel(text);
    onChange(label.id);
    setText('');
  };
  return (
    <>
      <ChipRow>
        {labels.map((l) => (
          <Chip key={l.id} label={l.name} active={value === l.id} onPress={() => onChange(l.id)} />
        ))}
      </ChipRow>
      <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
        <View style={{ flex: 1 }}>
          <Input value={text} onChangeText={setText} placeholder="New label, e.g. Girlfriend" onSubmitEditing={add} />
        </View>
        <Button title="Add" kind="secondary" small onPress={add} disabled={!text.trim()} />
      </View>
    </>
  );
}

/** Keeps the second label following the first until it's picked by hand. */
function useLabelPair(labels: LabelWithCount[] | undefined, initial?: { other: string; self: string }) {
  const [other, setOther] = useState<string | null>(initial?.other ?? null);
  const [self, setSelf] = useState<string | null>(initial?.self ?? null);
  const [selfTouched, setSelfTouched] = useState(!!initial);
  return {
    other,
    self,
    pickOther: (id: string) => {
      setOther(id);
      if (!selfTouched) setSelf(labels?.find((l) => l.id === id)?.pair_id ?? id);
    },
    pickSelf: (id: string) => {
      setSelf(id);
      setSelfTouched(true);
    },
  };
}

export function AddRelationshipSheet({
  personId,
  personTitle,
  visible,
  onClose,
}: {
  personId: string;
  personTitle: string;
  visible: boolean;
  onClose: () => void;
}) {
  return (
    <Sheet visible={visible} onClose={onClose} title="Add relationship">
      {visible ? <AddRelationshipForm personId={personId} personTitle={personTitle} onClose={onClose} /> : null}
    </Sheet>
  );
}

function AddRelationshipForm({ personId, personTitle, onClose }: { personId: string; personTitle: string; onClose: () => void }) {
  const { data: labels } = useData(listLabels, []);
  const pair = useLabelPair(labels);
  const [search, setSearch] = useState('');
  const { data: people } = useData(() => listPeople({ search, sort: 'name' }), [search]);
  const [selected, setSelected] = useState<string[]>([]);
  const [note, setNote] = useState('');

  const toggle = (key: string) => setSelected((s) => (s.includes(key) ? s.filter((x) => x !== key) : [...s, key]));
  const candidates = (people ?? []).filter((p) => p.id !== personId).slice(0, MAX_RESULTS);
  const showMe = !search.trim() || 'me'.includes(search.trim().toLowerCase());

  const save = async () => {
    if (!pair.other || !pair.self || selected.length === 0) return;
    const others: PartyId[] = selected.map((k) => (k === ME_KEY ? null : k));
    const added = await addRelationships(personId, others, pair.self, pair.other, note);
    if (added === 0) {
      Alert.alert('Already added', 'Those relationships already exist.');
      return;
    }
    onClose();
  };

  const ready = pair.other && pair.self && selected.length > 0;
  return (
    <>
      <T variant="label">They are {personTitle}’s…</T>
      <LabelPicker labels={labels ?? []} value={pair.other} onChange={pair.pickOther} />
      <T variant="label">{personTitle} is their…</T>
      <LabelPicker labels={labels ?? []} value={pair.self} onChange={pair.pickSelf} />

      <T variant="label">Who{selected.length ? ` (${selected.length} selected)` : ''}</T>
      <Input value={search} onChangeText={setSearch} placeholder="Search people" />
      <View>
        {showMe ? (
          <Row
            title="Me"
            left={<Check on={selected.includes(ME_KEY)} />}
            onPress={() => toggle(ME_KEY)}
          />
        ) : null}
        {candidates.map((p) => {
          const { title, subtitle } = displayTitle(p);
          return (
            <Row
              key={p.id}
              title={title}
              subtitle={subtitle}
              left={<Check on={selected.includes(p.id)} />}
              right={<Avatar name={p.name} path={p.photo_path} seed={p.id} size={32} />}
              onPress={() => toggle(p.id)}
            />
          );
        })}
        {people && candidates.length === 0 && !showMe ? <T variant="muted">No one matches.</T> : null}
      </View>

      <Input value={note} onChangeText={setNote} placeholder="Note (optional), e.g. met at Josh’s birthday" />
      <Button
        title={selected.length > 1 ? `Add ${selected.length} relationships` : 'Add relationship'}
        onPress={save}
        disabled={!ready}
      />
    </>
  );
}

export function EditRelationshipSheet({
  personId,
  personTitle,
  relation,
  onClose,
}: {
  personId: string;
  personTitle: string;
  relation: Relation | null;
  onClose: () => void;
}) {
  return (
    <Sheet visible={!!relation} onClose={onClose} title="Edit relationship">
      {relation ? (
        <EditRelationshipForm key={relation.id} personId={personId} personTitle={personTitle} relation={relation} onClose={onClose} />
      ) : null}
    </Sheet>
  );
}

export function relationTitle(r: Relation): string {
  if (r.other_id === null) return 'Me';
  return displayTitle({ name: r.other_name, description: r.other_description, created_at: r.other_created_at ?? '' }).title;
}

function EditRelationshipForm({
  personId,
  personTitle,
  relation,
  onClose,
}: {
  personId: string;
  personTitle: string;
  relation: Relation;
  onClose: () => void;
}) {
  const { data: labels } = useData(listLabels, []);
  const pair = useLabelPair(labels, { other: relation.other_label_id, self: relation.self_label_id });
  const [note, setNote] = useState(relation.note ?? '');
  const other = relationTitle(relation);

  const save = async () => {
    if (!pair.other || !pair.self) return;
    await updateRelationship(relation.id, personId, pair.self, pair.other, note);
    onClose();
  };

  const remove = () =>
    Alert.alert('Remove relationship?', `${other} and ${personTitle} will no longer be linked.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: () => deleteRelationship(relation.id).then(onClose) },
    ], { cancelable: true });

  return (
    <>
      <T variant="label">{other} is {personTitle}’s…</T>
      <LabelPicker labels={labels ?? []} value={pair.other} onChange={pair.pickOther} />
      <T variant="label">{personTitle} is {other === 'Me' ? 'my' : `${other}’s`}…</T>
      <LabelPicker labels={labels ?? []} value={pair.self} onChange={pair.pickSelf} />
      <Input value={note} onChangeText={setNote} placeholder="Note (optional)" />
      <Button title="Save" onPress={save} />
      <Button title="Remove relationship" kind="danger" onPress={remove} />
    </>
  );
}
