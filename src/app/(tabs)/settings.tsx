import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, Linking, ScrollView, View } from 'react-native';

import { getSettings, setSetting } from '@/db/settings';
import {
  pickBackupFile,
  pickBackupFolder,
  restoreBackup,
  shareBackup,
  writeBackupToFolder,
} from '@/lib/backup';
import { emitDataChanged } from '@/lib/events';
import { ensureNotificationPermission, rescheduleDigests } from '@/lib/notifications';
import { INTERVAL_UNITS, type IntervalUnit } from '@/lib/reminders';
import { availableUpdate, checkForUpdate, currentVersion } from '@/lib/updates';
import { Button, Card, Chip, ChipRow, Input, Row, Section, T } from '@/ui/components';
import { formatTime, pickTime } from '@/ui/pickers';
import { useData } from '@/ui/useData';

function folderLabel(uri: string): string {
  const decoded = decodeURIComponent(uri);
  const tree = decoded.split('/tree/')[1] ?? decoded;
  return tree.replace(/^primary:/, 'Internal storage/');
}

function NumberSetting({ initial, min, onSave }: { initial: string; min: number; onSave: (v: string) => void }) {
  const [text, setText] = useState(initial);
  return (
    <View style={{ width: 60 }}>
      <Input
        value={text}
        onChangeText={setText}
        keyboardType="number-pad"
        onBlur={() => onSave(String(Math.max(min, parseInt(text, 10) || min)))}
      />
    </View>
  );
}

export default function SettingsScreen() {
  const { data: settings } = useData(getSettings, []);
  const { data: appUpdate } = useData(availableUpdate, []);
  const [notifGranted, setNotifGranted] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [checking, setChecking] = useState(false);

  useEffect(() => {
    ensureNotificationPermission(false).then(setNotifGranted);
  }, []);

  if (!settings) return null;

  const update = async (key: Parameters<typeof setSetting>[0], value: string | null) => {
    await setSetting(key, value);
    emitDataChanged();
  };

  const run = async (label: string, task: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await task();
    } catch (e) {
      Alert.alert(`${label} failed`, e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const backupNow = () =>
    run('Backup', async () => {
      if (!settings.backup_dir_uri) return;
      const name = await writeBackupToFolder(settings.backup_dir_uri);
      emitDataChanged();
      Alert.alert('Backed up', name);
    });

  const restore = () =>
    run('Restore', async () => {
      const backup = await pickBackupFile();
      if (!backup) return;
      const count = backup.tables.person.length;
      Alert.alert(
        'Replace all data?',
        `This backup from ${new Date(backup.exported_at).toLocaleString()} has ${count} ${count === 1 ? 'person' : 'people'}. Everything currently in the app will be replaced. A backup of the current data is made first.`,
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Replace',
            style: 'destructive',
            onPress: () =>
              run('Restore', async () => {
                await restoreBackup(backup);
                Alert.alert('Restored', `${count} ${count === 1 ? 'person' : 'people'} restored.`);
              }),
          },
        ], { cancelable: true },
      );
    });

  const checkNow = async () => {
    setChecking(true);
    try {
      if (!(await checkForUpdate(true))) Alert.alert('Up to date', `Tipotongue ${currentVersion()} is the latest version.`);
    } catch (e) {
      Alert.alert('Could not check for updates', e instanceof Error ? e.message : String(e));
    } finally {
      setChecking(false);
    }
  };

  const lastBackup = settings.last_backup_at ? new Date(settings.last_backup_at).toLocaleString() : 'Never';

  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 22, paddingBottom: 60 }} keyboardShouldPersistTaps="handled">
      {appUpdate ? (
        <Card>
          <T variant="label">Tipotongue {appUpdate.version} is available</T>
          <T variant="muted">
            You have {currentVersion()}. Download opens the APK in your browser; open it when it finishes to update.
            Your data stays.
          </T>
          <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
            <Button title="Download" small onPress={() => Linking.openURL(appUpdate.apkUrl ?? appUpdate.pageUrl)} />
            <Button title="What's new" kind="secondary" small onPress={() => Linking.openURL(appUpdate.pageUrl)} />
          </View>
        </Card>
      ) : null}

      <Section title="Organize">
        <Card style={{ paddingHorizontal: 0, paddingVertical: 4, gap: 0 }}>
          <Row title="Fields" subtitle="Rename, reorder, archive" onPress={() => router.push('/settings/fields')} right={<T>›</T>} />
          <Row
            title="Circles"
            subtitle="Church, gym, work… rename, merge, delete"
            onPress={() => router.push('/settings/tags')}
            right={<T>›</T>}
          />
          <Row
            title="Relationship labels"
            subtitle="Friend, Brother, Girlfriend…"
            onPress={() => router.push('/settings/relationship-labels')}
            right={<T>›</T>}
          />
          <Row
            title="People list subtitle"
            subtitle="What shows under each name"
            onPress={() => router.push('/settings/subtitle')}
            right={<T>›</T>}
          />
        </Card>
      </Section>

      <Section title="Phone contacts">
        <Card style={{ paddingHorizontal: 0, paddingVertical: 4, gap: 0 }}>
          <Row
            title="Import people"
            subtitle="Pick some or all; each is linked to its contact"
            onPress={() => router.push('/settings/import-contacts')}
            right={<T>›</T>}
          />
          <Row
            title="Loose contacts"
            subtitle="Tie stray copies to the right person"
            onPress={() => router.push('/settings/loose-contacts')}
            right={<T>›</T>}
          />
        </Card>
      </Section>

      <Section title="Reminders">
        <Card>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <T>Daily notification</T>
            <Chip
              label={formatTime(settings.digest_time ?? '09:00')}
              active
              onPress={async () => {
                const t = await pickTime(settings.digest_time ?? '09:00');
                if (t) await update('digest_time', t);
              }}
            />
          </View>
          {notifGranted === false ? (
            <View style={{ gap: 8 }}>
              <T variant="muted">Notifications are off. Reminders still show in the Due tab.</T>
              <Button
                title="Turn on notifications"
                kind="secondary"
                onPress={async () => {
                  const granted = await ensureNotificationPermission(true);
                  setNotifGranted(granted);
                  if (granted) await rescheduleDigests();
                  else Linking.openSettings();
                }}
              />
            </View>
          ) : null}
          <T variant="muted">Default for new reminders</T>
          <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <T>Every</T>
            <NumberSetting
              key={settings.default_interval_value}
              initial={settings.default_interval_value ?? '1'}
              min={1}
              onSave={(v) => update('default_interval_value', v)}
            />
            <ChipRow>
              {INTERVAL_UNITS.map((u) => (
                <Chip
                  key={u}
                  label={u}
                  active={settings.default_interval_unit === u}
                  onPress={() => update('default_interval_unit', u satisfies IntervalUnit)}
                />
              ))}
            </ChipRow>
          </View>
          <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
            <T>± days</T>
            <NumberSetting
              key={settings.default_jitter}
              initial={settings.default_jitter ?? '5'}
              min={0}
              onSave={(v) => update('default_jitter', v)}
            />
          </View>
          <T variant="small">
            Some phones stop notifications to save battery. If reminders don’t arrive, set Tipotongue’s battery use to
            Unrestricted in its system settings (Samsung: Battery → Unrestricted, and keep it out of Sleeping apps).
          </T>
          <Button title="Open app system settings" kind="secondary" small onPress={() => Linking.openSettings()} />
        </Card>
      </Section>

      <Section title="Backup">
        <Card>
          <T variant="muted">
            Tipotongue keeps everything on this phone. Pick a folder (a Syncthing folder works well) and a backup is
            written there once a day when you open the app. The newest 14 are kept.
          </T>
          <T>Folder: {settings.backup_dir_uri ? folderLabel(settings.backup_dir_uri) : 'Not set'}</T>
          <T variant="small">Last backup: {lastBackup}</T>
          <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
            <Button title={settings.backup_dir_uri ? 'Change folder' : 'Choose folder'} kind="secondary" small onPress={() => run('Choosing folder', pickBackupFolder)} disabled={busy} />
            {settings.backup_dir_uri ? <Button title="Back up now" small onPress={backupNow} disabled={busy} /> : null}
          </View>
          <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
            <Button title="Export / share" kind="secondary" small onPress={() => run('Export', shareBackup)} disabled={busy} />
            <Button title="Restore from backup" kind="danger" small onPress={restore} disabled={busy} />
          </View>
        </Card>
      </Section>

      <Section title="About">
        <Card style={{ paddingHorizontal: 0, paddingVertical: 4, gap: 0 }}>
          <Row
            title={`Tipotongue ${currentVersion()}`}
            subtitle={checking ? 'Checking…' : 'Check for updates'}
            onPress={checking ? undefined : checkNow}
          />
        </Card>
      </Section>
    </ScrollView>
  );
}
