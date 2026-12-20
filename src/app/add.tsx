import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { createPerson, updatePerson } from '@/db/people';
import { getSettings, setSetting } from '@/db/settings';
import { getOrCreateTag, listTags } from '@/db/tags';
import { pickerCircles } from '@/lib/circles';
import { formatShort, type ISODate, todayISO } from '@/lib/dates';
import { currentPlace } from '@/lib/location';
import { pickPhoto, storePhoto } from '@/lib/photos';
import { CircleSearch } from '@/ui/CircleSearch';
import { Avatar, Button, Chip, ChipRow, Input, T } from '@/ui/components';
import { pickDate } from '@/ui/pickers';
import { useTheme } from '@/ui/theme';
import { useData } from '@/ui/useData';
import { useKeyboardHeight } from '@/ui/useKeyboardHeight';

export default function AddPerson() {
  const [description, setDescription] = useState('');
  const [name, setName] = useState('');
  const [metOn, setMetOn] = useState<ISODate | null>(todayISO());
  const [place, setPlace] = useState('');
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [tagIds, setTagIds] = useState<string[]>([]);
  const [newTag, setNewTag] = useState('');
  const [photo, setPhoto] = useState<string | null>(null);
  const [locating, setLocating] = useState(false);
  const [saving, setSaving] = useState(false);

  const { data: tags } = useData(listTags, []);
  const circlePicker = pickerCircles(tags ?? [], tagIds);
  const c = useTheme();
  const insets = useSafeAreaInsets();
  const keyboard = useKeyboardHeight();

  useEffect(() => {
    getSettings().then((s) => {
      if (s.last_place) setPlace(s.last_place);
      try {
        setTagIds(JSON.parse(s.last_tags ?? '[]'));
      } catch {
        // Ignore a corrupt setting.
      }
    });
  }, []);

  // Place and tags are prefilled from last time, so they alone don't count.
  const canSave = !!(description.trim() || name.trim() || photo);

  const toggleTag = (id: string) => setTagIds((ids) => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]));

  const addTag = async () => {
    if (!newTag.trim()) return;
    const tag = await getOrCreateTag(newTag);
    setTagIds((ids) => (ids.includes(tag.id) ? ids : [...ids, tag.id]));
    setNewTag('');
  };

  const useLocation = async () => {
    setLocating(true);
    try {
      const here = await currentPlace();
      if (!here) {
        Alert.alert('Location unavailable', 'Location permission was not granted.');
        return;
      }
      setCoords({ lat: here.lat, lng: here.lng });
      if (here.label) setPlace(here.label);
    } catch {
      Alert.alert('Location unavailable', 'Could not get your current location.');
    } finally {
      setLocating(false);
    }
  };

  const save = async (openDetails: boolean) => {
    if (!canSave || saving) return;
    setSaving(true);
    try {
      const id = await createPerson(
        {
          name,
          description,
          met_on: metOn,
          met_place: place,
          met_lat: coords?.lat ?? null,
          met_lng: coords?.lng ?? null,
        },
        tagIds,
      );
      if (photo) {
        await updatePerson(id, { photo_path: await storePhoto(photo, id), photo_source: 'local' });
      }
      await setSetting('last_place', place.trim() || null);
      await setSetting('last_tags', JSON.stringify(tagIds));
      if (openDetails) router.replace({ pathname: '/person/[id]', params: { id, edit: '1' } });
      else router.back();
    } catch (e) {
      setSaving(false);
      Alert.alert('Could not save', String(e));
    }
  };

  return (
    <View style={{ flex: 1, paddingBottom: keyboard }}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 24 }}>
        <Input
          autoFocus
          value={description}
          onChangeText={setDescription}
          placeholder="Description, e.g. Blonde kid, UK cruise"
          returnKeyType="next"
        />
        <Input value={name} onChangeText={setName} placeholder="Name (if you got it)" autoCapitalize="words" />

        <View style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-end' }}>
          <View style={{ flex: 1 }}>
            <Input
              label="Met at"
              value={place}
              onChangeText={(t) => {
                setPlace(t);
                setCoords(null);
              }}
              placeholder="Where"
            />
          </View>
          {place ? <Button title="Clear" kind="secondary" small onPress={() => { setPlace(''); setCoords(null); }} /> : null}
        </View>
        <Button title={locating ? 'Locating…' : '📍 Use current location'} kind="secondary" onPress={useLocation} disabled={locating} />

        <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
          <T variant="muted">Met on</T>
          <Chip
            label={metOn ? formatShort(metOn) : 'Unknown'}
            active={!!metOn}
            onPress={async () => {
              const d = await pickDate(metOn);
              if (d) setMetOn(d);
            }}
          />
          {metOn ? <Chip label="Clear" onPress={() => setMetOn(null)} /> : <Chip label="Today" onPress={() => setMetOn(todayISO())} />}
        </View>

        <View style={{ gap: 8 }}>
          <T variant="muted">Circles</T>
          <ChipRow>
            {circlePicker.shown.map((t) => (
              <Chip key={t.id} label={t.name} active={tagIds.includes(t.id)} onPress={() => toggleTag(t.id)} />
            ))}
            <CircleSearch circles={tags ?? []} selected={tagIds} hidden={circlePicker.hidden} multi onPick={toggleTag} />
          </ChipRow>
          <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
            <View style={{ flex: 1 }}>
              <Input value={newTag} onChangeText={setNewTag} placeholder="New circle, e.g. Gym" onSubmitEditing={addTag} />
            </View>
            <Button title="Add" kind="secondary" small onPress={addTag} disabled={!newTag.trim()} />
          </View>
        </View>

        <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
          {photo ? <Avatar path={photo} seed="new" size={56} /> : null}
          <Button title="📷 Camera" kind="secondary" small onPress={async () => setPhoto((await pickPhoto('camera')) ?? photo)} />
          <Button title="🖼 Gallery" kind="secondary" small onPress={async () => setPhoto((await pickPhoto('library')) ?? photo)} />
          {photo ? <Button title="Remove" kind="ghost" small onPress={() => setPhoto(null)} /> : null}
        </View>
      </ScrollView>
      <View
        style={{
          flexDirection: 'row',
          gap: 10,
          paddingHorizontal: 16,
          paddingTop: 10,
          paddingBottom: 10 + (keyboard ? 0 : insets.bottom),
          borderTopWidth: 1,
          borderTopColor: c.border,
          backgroundColor: c.bg,
        }}
      >
        <View style={{ flex: 1 }}>
          <Button title="Save" onPress={() => save(false)} disabled={!canSave || saving} />
        </View>
        <View style={{ flex: 1 }}>
          <Button title="+ Details" kind="secondary" onPress={() => save(true)} disabled={!canSave || saving} />
        </View>
      </View>
    </View>
  );
}
