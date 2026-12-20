import { useState } from 'react';
import { useWindowDimensions, View } from 'react-native';

import { hasUnsuggested, searchCircles } from '@/lib/circles';

import { Chip, Input, Row, Sheet, T } from './components';
import { useTheme } from './theme';

type SearchableCircle = { id: string; name: string; active: number; suggested: number; count?: number };

/**
 * A "🔍 3 more" chip that opens a searchable list of every circle. Shown only when some
 * circle isn't suggested, since otherwise every circle is already a chip.
 * `multi` keeps the list open so several can be ticked; otherwise a pick closes it.
 */
export function CircleSearch({
  circles,
  selected,
  hidden,
  multi,
  onPick,
}: {
  circles: SearchableCircle[];
  selected: string[];
  hidden: number;
  multi?: boolean;
  onPick: (id: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const c = useTheme();
  const { height } = useWindowDimensions();
  if (!hasUnsuggested(circles)) return null;

  const close = () => {
    setOpen(false);
    setQuery('');
  };
  const results = searchCircles(circles, query);

  return (
    <>
      <Chip label={hidden ? `🔍 ${hidden} more` : '🔍 Search'} onPress={() => setOpen(true)} />
      <Sheet visible={open} onClose={close} title="Circles">
        <Input value={query} onChangeText={setQuery} placeholder="Search circles" autoCorrect={false} />
        {/* A fixed height keeps the search box from jumping as results narrow. */}
        <View style={{ minHeight: height * 0.45 }}>
          {results.length === 0 ? <T variant="muted">No circle matches “{query.trim()}”.</T> : null}
          {results.map((t) => {
            const picked = selected.includes(t.id);
            const details = [
              t.count === undefined ? null : `${t.count} ${t.count === 1 ? 'person' : 'people'}`,
              t.active ? null : 'inactive',
            ].filter(Boolean);
            return (
              <Row
                key={t.id}
                title={t.name}
                subtitle={details.join(' · ') || null}
                right={picked ? <T style={{ color: c.primary, fontSize: 18 }}>✓</T> : null}
                onPress={() => {
                  onPick(t.id);
                  if (!multi) close();
                }}
              />
            );
          })}
        </View>
      </Sheet>
    </>
  );
}
