import { useState } from 'react';
import { Alert, ScrollView } from 'react-native';

import { deleteLabel, type LabelWithCount, listLabels, mergeLabel, renameLabel } from '@/db/relationships';
import { Button, Card, Chip, ChipRow, Input, Row, Sheet, T } from '@/ui/components';
import { useData } from '@/ui/useData';

const uses = (n: number) => `${n} ${n === 1 ? 'relationship' : 'relationships'}`;

function LabelEditSheet({ label, all, onClose }: { label: LabelWithCount; all: LabelWithCount[]; onClose: () => void }) {
  const [name, setName] = useState(label.name);
  const others = all.filter((l) => l.id !== label.id);

  const merge = (into: LabelWithCount) =>
    Alert.alert(`Merge into “${into.name}”?`, `“${label.name}” will be removed and its ${uses(label.count)} use “${into.name}”.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Merge', onPress: () => mergeLabel(label.id, into.id).then(onClose) },
    ], { cancelable: true });

  const save = async () => {
    const trimmed = name.trim();
    if (!trimmed) return;
    const clash = others.find((l) => l.name.toLowerCase() === trimmed.toLowerCase());
    if (clash) return merge(clash);
    await renameLabel(label.id, trimmed);
    onClose();
  };

  return (
    <Sheet visible onClose={onClose} title={label.name}>
      <Input label="Name" value={name} onChangeText={setName} />
      <Button title="Save" onPress={save} />
      {others.length ? (
        <>
          <T variant="muted">Merge into another label</T>
          <ChipRow>
            {others.map((l) => (
              <Chip key={l.id} label={l.name} onPress={() => merge(l)} />
            ))}
          </ChipRow>
        </>
      ) : null}
      <Button
        title="Delete label"
        kind="danger"
        onPress={() =>
          Alert.alert(
            `Delete “${label.name}”?`,
            label.count ? `Its ${uses(label.count)} will be removed too. People are kept.` : undefined,
            [
              { text: 'Cancel', style: 'cancel' },
              { text: 'Delete', style: 'destructive', onPress: () => deleteLabel(label.id).then(onClose) },
            ], { cancelable: true },
          )
        }
      />
    </Sheet>
  );
}

export default function RelationshipLabelsScreen() {
  const { data: labels } = useData(listLabels, []);
  const [editing, setEditing] = useState<LabelWithCount | null>(null);

  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 40 }}>
      <T variant="muted">Add new labels when you add a relationship from a person’s page.</T>
      <Card style={{ paddingHorizontal: 0, paddingVertical: 4, gap: 0 }}>
        {labels?.map((l) => (
          <Row key={l.id} title={l.name} subtitle={uses(l.count)} onPress={() => setEditing(l)} />
        ))}
      </Card>
      {editing ? (
        <LabelEditSheet key={editing.id} label={editing} all={labels ?? []} onClose={() => setEditing(null)} />
      ) : null}
    </ScrollView>
  );
}
