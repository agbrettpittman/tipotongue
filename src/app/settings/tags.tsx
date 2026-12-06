import { useState } from 'react';
import { Alert, ScrollView } from 'react-native';

import { deleteTag, listTags, mergeTag, renameTag, type TagWithCount } from '@/db/tags';
import { Button, Card, Chip, ChipRow, Empty, Input, Row, Sheet, T } from '@/ui/components';
import { useData } from '@/ui/useData';

function TagEditSheet({ tag, all, onClose }: { tag: TagWithCount; all: TagWithCount[]; onClose: () => void }) {
  const [name, setName] = useState(tag.name);
  const others = all.filter((t) => t.id !== tag.id);

  const save = async () => {
    const trimmed = name.trim();
    if (!trimmed) return;
    const clash = others.find((t) => t.name.toLowerCase() === trimmed.toLowerCase());
    if (clash) {
      Alert.alert('Name taken', `Merge into #${clash.name} instead?`, [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Merge', onPress: () => mergeTag(tag.id, clash.id).then(onClose) },
      ]);
      return;
    }
    await renameTag(tag.id, trimmed);
    onClose();
  };

  return (
    <Sheet visible onClose={onClose} title={`#${tag.name}`}>
      <Input label="Name" value={name} onChangeText={setName} />
      <Button title="Save" onPress={save} />
      {others.length ? (
        <>
          <T variant="muted">Merge into another tag (its {tag.count} people move over)</T>
          <ChipRow>
            {others.map((t) => (
              <Chip
                key={t.id}
                label={`#${t.name}`}
                onPress={() =>
                  Alert.alert(`Merge into #${t.name}?`, `#${tag.name} will be removed.`, [
                    { text: 'Cancel', style: 'cancel' },
                    { text: 'Merge', onPress: () => mergeTag(tag.id, t.id).then(onClose) },
                  ])
                }
              />
            ))}
          </ChipRow>
        </>
      ) : null}
      <Button
        title="Delete tag"
        kind="danger"
        onPress={() =>
          Alert.alert(`Delete #${tag.name}?`, 'The tag is removed from everyone. People are kept.', [
            { text: 'Cancel', style: 'cancel' },
            { text: 'Delete', style: 'destructive', onPress: () => deleteTag(tag.id).then(onClose) },
          ])
        }
      />
    </Sheet>
  );
}

export default function TagsScreen() {
  const { data: tags } = useData(listTags, []);
  const [editing, setEditing] = useState<TagWithCount | null>(null);

  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 40 }}>
      {tags && tags.length === 0 ? (
        <Empty title="No tags yet" body="Add tags from quick-add or a person’s page, e.g. RLC, Work, Cruise 2025." />
      ) : (
        <Card style={{ paddingHorizontal: 0, paddingVertical: 4, gap: 0 }}>
          {tags?.map((t) => (
            <Row
              key={t.id}
              title={`#${t.name}`}
              subtitle={`${t.count} ${t.count === 1 ? 'person' : 'people'}`}
              onPress={() => setEditing(t)}
            />
          ))}
        </Card>
      )}
      {editing ? <TagEditSheet key={editing.id} tag={editing} all={tags ?? []} onClose={() => setEditing(null)} /> : null}
    </ScrollView>
  );
}
