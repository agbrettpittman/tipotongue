import { ScrollView, View } from 'react-native';

import { listFieldDefs } from '@/db/fields';
import { getSetting, setSetting } from '@/db/settings';
import { emitDataChanged } from '@/lib/events';
import {
  type BuiltInSource,
  DEFAULT_SUBTITLE,
  parseSubtitleConfig,
  SOURCE_LABELS,
  type SubtitleConfig,
} from '@/lib/subtitle';
import { Button, Card, Check, Chip, ChipRow, Row, T } from '@/ui/components';
import { useData } from '@/ui/useData';

async function save(config: SubtitleConfig) {
  await setSetting('subtitle_config', JSON.stringify(config));
  emitDataChanged();
}

export default function SubtitleScreen() {
  const { data } = useData(async () => {
    const [saved, defs] = await Promise.all([getSetting('subtitle_config'), listFieldDefs(true)]);
    return { config: parseSubtitleConfig(saved), defs };
  }, []);
  if (!data) return null;
  const { config, defs } = data;
  const fieldName = new Map(defs.map((d) => [d.id, d.name]));
  const listed = new Set(config.items.map((i) => i.key));
  const addable = defs.filter((d) => !d.archived && !listed.has(`field:${d.id}`));

  const setItems = (items: SubtitleConfig['items']) => save({ ...config, items });
  const move = (from: number, to: number) => {
    const items = [...config.items];
    const [item] = items.splice(from, 1);
    items.splice(to, 0, item);
    setItems(items);
  };

  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 40 }}>
      <T variant="muted">
        Under each name on the People list: their first circle, then the first thing below that they have. Untick to
        skip, use the arrows to reorder.
      </T>
      <Card style={{ paddingHorizontal: 0, paddingVertical: 4, gap: 0 }}>
        <Row
          title="Start with their circle"
          subtitle="Gym · …"
          left={<Check on={config.circle} />}
          onPress={() => save({ ...config, circle: !config.circle })}
        />
      </Card>
      <Card style={{ paddingHorizontal: 0, paddingVertical: 4, gap: 0 }}>
        {config.items.map((item, i) => {
          const field = item.key.startsWith('field:') ? item.key.slice(6) : null;
          const label = field
            ? { title: fieldName.get(field) ?? 'Deleted field', example: 'Custom field' }
            : SOURCE_LABELS[item.key as BuiltInSource];
          return (
            <Row
              key={item.key}
              title={label.title}
              subtitle={label.example}
              left={<Check on={item.on} />}
              onPress={() => setItems(config.items.map((x, j) => (j === i ? { ...x, on: !x.on } : x)))}
              right={
                <View style={{ flexDirection: 'row' }}>
                  <Button title="↑" kind="ghost" small disabled={i === 0} onPress={() => move(i, i - 1)} />
                  <Button
                    title="↓"
                    kind="ghost"
                    small
                    disabled={i === config.items.length - 1}
                    onPress={() => move(i, i + 1)}
                  />
                  {field ? (
                    <Button title="✕" kind="ghost" small onPress={() => setItems(config.items.filter((_, j) => j !== i))} />
                  ) : null}
                </View>
              }
            />
          );
        })}
      </Card>
      {addable.length ? (
        <>
          <T variant="muted">Add a field</T>
          <ChipRow>
            {addable.map((d) => (
              <Chip
                key={d.id}
                label={`+ ${d.name}`}
                onPress={() => setItems([...config.items, { key: `field:${d.id}`, on: true }])}
              />
            ))}
          </ChipRow>
        </>
      ) : null}
      <Button title="Reset to default" kind="secondary" onPress={() => save(DEFAULT_SUBTITLE)} />
    </ScrollView>
  );
}
