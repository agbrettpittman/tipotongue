import { useMemo, useState } from 'react';
import { View } from 'react-native';

import { createFieldDef, updateFieldDef } from '@/db/fields';
import { FIELD_TYPE_LABELS, FIELD_TYPES, type FieldDef, type FieldType } from '@/db/types';
import { Button, Chip, ChipRow, Input, Row, Sheet, T } from '@/ui/components';

type Props = {
  visible: boolean;
  onClose: () => void;
  defs: FieldDef[];
  usedIds: Set<string>;
  onPicked: (def: FieldDef) => void;
};

const SECTIONS = ['Appearance', 'Life', 'Preferences'];

export function FieldPickerSheet({ visible, onClose, defs, usedIds, onPicked }: Props) {
  const [query, setQuery] = useState('');
  const [creating, setCreating] = useState(false);
  const [type, setType] = useState<FieldType>('text');
  const [section, setSection] = useState('');

  const q = query.trim().toLowerCase();
  const matches = useMemo(
    () => defs.filter((d) => !usedIds.has(d.id) && (!q || d.name.toLowerCase().includes(q))),
    [defs, usedIds, q],
  );
  const exact = defs.find((d) => d.name.toLowerCase() === q);
  const sections = [...new Set([...SECTIONS, ...defs.map((d) => d.section).filter((s): s is string => !!s)])];

  const close = () => {
    setQuery('');
    setCreating(false);
    setType('text');
    setSection('');
    onClose();
  };

  const pick = async (def: FieldDef) => {
    if (def.archived) await updateFieldDef(def.id, { archived: 0 });
    onPicked({ ...def, archived: 0 });
    close();
  };

  const create = async () => {
    const def = await createFieldDef(query, type, section || null);
    onPicked(def);
    close();
  };

  return (
    <Sheet visible={visible} onClose={close} title={creating ? `New field "${query.trim()}"` : 'Add field'}>
      {creating ? (
        <>
          <T variant="muted">Type</T>
          <ChipRow>
            {FIELD_TYPES.map((t) => (
              <Chip key={t} label={FIELD_TYPE_LABELS[t]} active={type === t} onPress={() => setType(t)} />
            ))}
          </ChipRow>
          <T variant="muted">Section (optional)</T>
          <ChipRow>
            {sections.map((s) => (
              <Chip key={s} label={s} active={section === s} onPress={() => setSection(section === s ? '' : s)} />
            ))}
          </ChipRow>
          <Input value={section} onChangeText={setSection} placeholder="Or type a new section" />
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Button title="Back" kind="secondary" onPress={() => setCreating(false)} style={{ flex: 1 }} />
            <Button title="Create field" onPress={create} style={{ flex: 2 }} />
          </View>
        </>
      ) : (
        <>
          <Input value={query} onChangeText={setQuery} placeholder="Search or name a new field" autoFocus />
          <View style={{ marginHorizontal: -16 }}>
            {matches.map((d) => (
              <Row
                key={d.id}
                title={d.archived ? `${d.name} (archived — restore)` : d.name}
                subtitle={[FIELD_TYPE_LABELS[d.type], d.section].filter(Boolean).join(' · ')}
                onPress={() => pick(d)}
              />
            ))}
          </View>
          {q && !exact ? <Button title={`Create "${query.trim()}"`} onPress={() => setCreating(true)} /> : null}
          {q && exact && usedIds.has(exact.id) ? <T variant="muted">This person already has “{exact.name}”.</T> : null}
          {!q && matches.length === 0 ? <T variant="muted">Type a name to create a new field.</T> : null}
        </>
      )}
    </Sheet>
  );
}
