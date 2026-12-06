import { useState } from 'react';
import { Alert, ScrollView, Switch, View } from 'react-native';

import { findFieldByName, listFieldDefs, moveFieldDef, updateFieldDef } from '@/db/fields';
import { COMPATIBLE_TYPES, FIELD_TYPE_LABELS, type FieldDef } from '@/db/types';
import { Button, Card, Chip, ChipRow, Input, Row, Sheet, T } from '@/ui/components';
import { useData } from '@/ui/useData';

function FieldSheet({ def, onClose }: { def: FieldDef; onClose: () => void }) {
  const [name, setName] = useState(def.name);
  const [section, setSection] = useState(def.section ?? '');

  const save = async () => {
    const trimmed = name.trim();
    if (!trimmed) return;
    const clash = await findFieldByName(trimmed);
    if (clash && clash.id !== def.id) {
      Alert.alert('Name taken', `There is already a field called “${clash.name}”.`);
      return;
    }
    await updateFieldDef(def.id, { name: trimmed, section: section.trim() || null });
    onClose();
  };

  return (
    <Sheet visible onClose={onClose} title="Edit field">
      <Input label="Name" value={name} onChangeText={setName} />
      <Input label="Section" value={section} onChangeText={setSection} placeholder="e.g. Appearance" />
      <T variant="muted">Type</T>
      <ChipRow>
        {COMPATIBLE_TYPES[def.type].map((t) => (
          <Chip key={t} label={FIELD_TYPE_LABELS[t]} active={def.type === t} onPress={() => updateFieldDef(def.id, { type: t }).then(onClose)} />
        ))}
      </ChipRow>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <Switch value={!!def.suggested} onValueChange={(v) => updateFieldDef(def.id, { suggested: v ? 1 : 0 }).then(onClose)} />
        <T variant="muted" style={{ flex: 1 }}>
          Suggest on every person (“Add details” row)
        </T>
      </View>
      <Button title="Save" onPress={save} />
      <Button
        title={def.archived ? 'Restore field' : 'Archive field'}
        kind="secondary"
        onPress={() => updateFieldDef(def.id, { archived: def.archived ? 0 : 1 }).then(onClose)}
      />
      <T variant="small">Archived fields are hidden from pickers. Values already entered are kept and still shown.</T>
    </Sheet>
  );
}

export default function FieldsScreen() {
  const { data: defs } = useData(() => listFieldDefs(true), []);
  const [editing, setEditing] = useState<FieldDef | null>(null);

  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 40 }}>
      <T variant="muted">Tap to edit. Use the arrows to change the order fields appear on a person.</T>
      <Card style={{ paddingHorizontal: 0, paddingVertical: 4, gap: 0 }}>
        {defs?.map((d, i) => (
          <Row
            key={d.id}
            title={d.archived ? `${d.name} (archived)` : d.name}
            subtitle={[FIELD_TYPE_LABELS[d.type], d.section, d.suggested ? 'suggested' : null].filter(Boolean).join(' · ')}
            onPress={() => setEditing(d)}
            right={
              <View style={{ flexDirection: 'row' }}>
                <Button title="↑" kind="ghost" small disabled={i === 0} onPress={() => moveFieldDef(d.id, -1)} />
                <Button title="↓" kind="ghost" small disabled={i === defs.length - 1} onPress={() => moveFieldDef(d.id, 1)} />
              </View>
            }
          />
        ))}
      </Card>
      <T variant="small">New fields are created from a person’s page with “+ Add field…”.</T>
      {editing ? <FieldSheet key={editing.id} def={editing} onClose={() => setEditing(null)} /> : null}
    </ScrollView>
  );
}
