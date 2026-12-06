import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { addFieldOption, parseListValue, parseOptions, setFieldValue } from '@/db/fields';
import type { FieldDef } from '@/db/types';
import { formatDate, isISODate } from '@/lib/dates';
import { Button, Chip, ChipRow, Input, T } from '@/ui/components';
import { pickDate } from '@/ui/pickers';
import { useTheme } from '@/ui/theme';
import { useAutosave } from '@/ui/useAutosave';

type Props = {
  personId: string;
  def: FieldDef;
  value: string | null;
  autoFocus?: boolean;
  onRemove: () => void;
};

/** Text-like input that saves as you type (debounced) and on blur. */
function BlurInput({
  initial,
  onSave,
  multiline,
  numeric,
  autoFocus,
  placeholder,
}: {
  initial: string;
  onSave: (v: string) => void;
  multiline?: boolean;
  numeric?: boolean;
  autoFocus?: boolean;
  placeholder?: string;
}) {
  const { text, change, flush } = useAutosave(initial, onSave);
  return (
    <Input
      value={text}
      onChangeText={change}
      onBlur={flush}
      multiline={multiline}
      keyboardType={numeric ? 'decimal-pad' : 'default'}
      autoFocus={autoFocus}
      placeholder={placeholder}
      style={multiline ? { minHeight: 80 } : undefined}
    />
  );
}

function OptionAdder({ def, onAdded }: { def: FieldDef; onAdded: (option: string) => void }) {
  const [adding, setAdding] = useState(false);
  const [text, setText] = useState('');
  if (!adding) return <Chip label="+ Other" onPress={() => setAdding(true)} />;
  const submit = async () => {
    const value = text.trim();
    if (value) {
      await addFieldOption(def, value);
      onAdded(value);
    }
    setText('');
    setAdding(false);
  };
  return (
    <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center', width: '100%' }}>
      <View style={{ flex: 1 }}>
        <Input value={text} onChangeText={setText} autoFocus placeholder="New option" onSubmitEditing={submit} onBlur={submit} />
      </View>
    </View>
  );
}

export function FieldEditor({ personId, def, value, autoFocus, onRemove }: Props) {
  const c = useTheme();
  const save = (v: string | string[] | null) => setFieldValue(personId, def.id, v);

  let editor: React.ReactNode;
  switch (def.type) {
    case 'text':
    case 'long_text':
    case 'number':
      editor = (
        <BlurInput
          initial={value ?? ''}
          onSave={save}
          multiline={def.type === 'long_text'}
          numeric={def.type === 'number'}
          autoFocus={autoFocus}
        />
      );
      break;
    case 'date':
      editor = (
        <ChipRow>
          <Chip
            label={value && isISODate(value) ? formatDate(value) : 'Pick a date'}
            active={!!value}
            onPress={async () => {
              const d = await pickDate(isISODate(value) ? value : null);
              if (d) save(d);
            }}
          />
        </ChipRow>
      );
      break;
    case 'choice': {
      const options = parseOptions(def);
      const all = value && !options.includes(value) ? [...options, value] : options;
      editor = (
        <ChipRow>
          {all.map((o) => (
            <Chip key={o} label={o} active={value === o} onPress={() => save(value === o ? null : o)} />
          ))}
          <OptionAdder def={def} onAdded={(o) => save(o)} />
        </ChipRow>
      );
      break;
    }
    case 'multi_choice': {
      const options = parseOptions(def);
      const selected = parseListValue(value);
      const all = [...options, ...selected.filter((s) => !options.includes(s))];
      const toggle = (o: string) => save(selected.includes(o) ? selected.filter((s) => s !== o) : [...selected, o]);
      editor = (
        <ChipRow>
          {all.map((o) => (
            <Chip key={o} label={o} active={selected.includes(o)} onPress={() => toggle(o)} />
          ))}
          <OptionAdder def={def} onAdded={(o) => save([...selected, o])} />
        </ChipRow>
      );
      break;
    }
    case 'list': {
      const items = parseListValue(value);
      editor = <ListEditor items={items} onChange={save} autoFocus={autoFocus} />;
      break;
    }
  }

  return (
    <View style={{ gap: 6 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <T variant="label" style={{ flex: 1 }}>
          {def.name}
        </T>
        <Pressable
          hitSlop={10}
          onPress={async () => {
            if (value !== null) await save(null);
            onRemove();
          }}
        >
          <T variant="small" style={{ color: c.muted }}>
            ✕
          </T>
        </Pressable>
      </View>
      {editor}
    </View>
  );
}

function ListEditor({
  items,
  onChange,
  autoFocus,
}: {
  items: string[];
  onChange: (items: string[]) => void;
  autoFocus?: boolean;
}) {
  const [text, setText] = useState('');
  const add = () => {
    const value = text.trim();
    if (value) onChange([...items, value]);
    setText('');
  };
  return (
    <View style={{ gap: 6 }}>
      {items.map((item, i) => (
        <View key={`${item}-${i}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <T style={{ flex: 1 }}>• {item}</T>
          <Button title="Remove" kind="ghost" small onPress={() => onChange(items.filter((_, j) => j !== i))} />
        </View>
      ))}
      <Input
        value={text}
        onChangeText={setText}
        placeholder="Add item"
        onSubmitEditing={add}
        onBlur={add}
        submitBehavior="submit"
        autoFocus={autoFocus && items.length === 0}
      />
    </View>
  );
}
