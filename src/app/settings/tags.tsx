import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, ScrollView, Switch, View } from 'react-native';

import { deleteTag, listTags, mergeTag, renameTag, setTagActive, setTagSuggested, type TagWithCount } from '@/db/tags';
import { Button, Card, Chip, ChipRow, Empty, Input, Row, Sheet, T } from '@/ui/components';
import { useData } from '@/ui/useData';

function TagEditSheet({ tag, all, onClose }: { tag: TagWithCount; all: TagWithCount[]; onClose: () => void }) {
  const [name, setName] = useState(tag.name);
  const [active, setActive] = useState(!!tag.active);
  const [suggested, setSuggested] = useState(!!tag.suggested);
  const others = all.filter((t) => t.id !== tag.id);

  const save = async () => {
    const trimmed = name.trim();
    if (!trimmed) return;
    const clash = others.find((t) => t.name.toLowerCase() === trimmed.toLowerCase());
    if (clash) {
      Alert.alert('Name taken', `Merge into ${clash.name} instead?`, [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Merge', onPress: () => mergeTag(tag.id, clash.id).then(onClose) },
      ], { cancelable: true });
      return;
    }
    await renameTag(tag.id, trimmed);
    onClose();
  };

  return (
    <Sheet visible onClose={onClose} title={tag.name}>
      <Input label="Name" value={name} onChangeText={setName} />
      <Button title="Save" onPress={save} />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <Switch
          value={active}
          onValueChange={(v) => {
            setActive(v);
            if (!v) setSuggested(false);
            setTagActive(tag.id, v);
          }}
        />
        <View style={{ flex: 1 }}>
          <T>Active</T>
          <T variant="small">Off for a circle you’re no longer part of, like an old church or high school. It stays on people’s pages.</T>
        </View>
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <Switch
          value={suggested}
          onValueChange={(v) => {
            setSuggested(v);
            setTagSuggested(tag.id, v);
          }}
        />
        <View style={{ flex: 1 }}>
          <T>Suggested</T>
          <T variant="small">Shown as a chip when picking circles. Otherwise it’s found with 🔍 Search.</T>
        </View>
      </View>
      {tag.count ? (
        <Button
          title="See how they’re connected"
          kind="secondary"
          onPress={() => {
            onClose();
            router.navigate({ pathname: '/web', params: { circle: tag.id } });
          }}
        />
      ) : null}
      {others.length ? (
        <>
          <T variant="muted">Merge into another circle (its {tag.count} people move over)</T>
          <ChipRow>
            {others.map((t) => (
              <Chip
                key={t.id}
                label={t.name}
                onPress={() =>
                  Alert.alert(`Merge into ${t.name}?`, `${tag.name} will be removed.`, [
                    { text: 'Cancel', style: 'cancel' },
                    { text: 'Merge', onPress: () => mergeTag(tag.id, t.id).then(onClose) },
                  ], { cancelable: true })
                }
              />
            ))}
          </ChipRow>
        </>
      ) : null}
      <Button
        title="Delete circle"
        kind="danger"
        onPress={() =>
          Alert.alert(`Delete ${tag.name}?`, 'The circle is removed from everyone. People are kept.', [
            { text: 'Cancel', style: 'cancel' },
            { text: 'Delete', style: 'destructive', onPress: () => deleteTag(tag.id).then(onClose) },
          ], { cancelable: true })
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
        <Empty title="No circles yet" body="Add circles from quick-add or a person’s page, e.g. Church, Gym, Work." />
      ) : (
        <Card style={{ paddingHorizontal: 0, paddingVertical: 4, gap: 0 }}>
          {tags?.map((t) => (
            <Row
              key={t.id}
              title={t.name}
              subtitle={[`${t.count} ${t.count === 1 ? 'person' : 'people'}`, !t.active ? 'inactive' : !t.suggested ? 'not suggested' : null]
                .filter(Boolean)
                .join(' · ')}
              onPress={() => setEditing(t)}
            />
          ))}
        </Card>
      )}
      {editing ? <TagEditSheet key={editing.id} tag={editing} all={tags ?? []} onClose={() => setEditing(null)} /> : null}
    </ScrollView>
  );
}
