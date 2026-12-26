import * as Notifications from 'expo-notifications';
import { router, Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { ActivityIndicator, AppState, View } from 'react-native';

import { initDb } from '@/db/client';
import { autoBackupIfDue } from '@/lib/backup';
import { onDataChanged } from '@/lib/events';
import { configureNotifications, rescheduleDigests } from '@/lib/notifications';
import { checkForUpdate } from '@/lib/updates';
import { T } from '@/ui/components';
import { MenuHost } from '@/ui/menu';
import { useTheme } from '@/ui/theme';

configureNotifications();

function runBackgroundUpkeep() {
  rescheduleDigests().catch((e) => console.warn('Scheduling digests failed', e));
  autoBackupIfDue().catch((e) => console.warn('Backup failed', e));
  checkForUpdate().catch(() => {});
}

function useNotificationNavigation(ready: boolean) {
  const last = Notifications.useLastNotificationResponse();
  useEffect(() => {
    if (!ready || !last) return;
    const url = last.notification.request.content.data?.url;
    if (typeof url === 'string') router.navigate(url as never);
  }, [ready, last]);
}

export default function RootLayout() {
  const c = useTheme();
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    initDb()
      .then(() => setReady(true))
      .catch((e) => setError(String(e)));
  }, []);

  useEffect(() => {
    if (!ready) return;
    runBackgroundUpkeep();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const unsubscribe = onDataChanged(() => {
      clearTimeout(timer);
      timer = setTimeout(() => rescheduleDigests().catch(() => {}), 1500);
    });
    const appState = AppState.addEventListener('change', (state) => {
      if (state === 'active') runBackgroundUpkeep();
    });
    return () => {
      clearTimeout(timer);
      unsubscribe();
      appState.remove();
    };
  }, [ready]);

  useNotificationNavigation(ready);

  if (!ready) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: c.bg, padding: 24 }}>
        {error ? <T variant="muted">Could not open the database: {error}</T> : <ActivityIndicator color={c.primary} />}
      </View>
    );
  }

  return (
    <>
      <StatusBar style="auto" />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: c.bg },
          headerTintColor: c.text,
          headerShadowVisible: false,
          contentStyle: { backgroundColor: c.bg },
        }}
      >
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="add" options={{ title: 'Add person', presentation: 'modal' }} />
        <Stack.Screen name="person/[id]" options={{ title: '' }} />
        <Stack.Screen name="settings/fields" options={{ title: 'Fields' }} />
        <Stack.Screen name="settings/tags" options={{ title: 'Circles' }} />
        <Stack.Screen name="settings/subtitle" options={{ title: 'People list subtitle' }} />
        <Stack.Screen name="settings/relationship-labels" options={{ title: 'Relationship labels' }} />
        <Stack.Screen name="settings/import-contacts" options={{ title: 'Import from Contacts' }} />
        <Stack.Screen name="settings/loose-contacts" options={{ title: 'Loose contacts' }} />
      </Stack>
      <MenuHost />
    </>
  );
}
