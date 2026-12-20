import { Tabs } from 'expo-router';
import { Text } from 'react-native';

import { listActiveRules } from '@/db/reminders';
import { todayISO } from '@/lib/dates';
import { effectiveDue } from '@/lib/reminders';
import { availableUpdate } from '@/lib/updates';
import { useTheme } from '@/ui/theme';
import { useData } from '@/ui/useData';

const icon = (glyph: string) =>
  function TabIcon({ focused }: { focused: boolean }) {
    return <Text style={{ fontSize: 20, opacity: focused ? 1 : 0.55 }}>{glyph}</Text>;
  };

export default function TabsLayout() {
  const c = useTheme();
  const { data: dueCount } = useData(async () => {
    const today = todayISO();
    const rules = await listActiveRules();
    return rules.filter((r) => effectiveDue(r.next_due, r.snoozed_until) <= today).length;
  }, []);
  const { data: update } = useData(availableUpdate, []);

  return (
    <Tabs
      screenOptions={{
        headerStyle: { backgroundColor: c.bg },
        headerTintColor: c.text,
        headerShadowVisible: false,
        sceneStyle: { backgroundColor: c.bg },
        tabBarStyle: { backgroundColor: c.card, borderTopColor: c.border },
        tabBarActiveTintColor: c.primary,
        tabBarInactiveTintColor: c.muted,
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'People', tabBarIcon: icon('👥') }} />
      <Tabs.Screen
        name="due"
        options={{ title: 'Due', tabBarIcon: icon('⏰'), tabBarBadge: dueCount ? dueCount : undefined }}
      />
      <Tabs.Screen name="web" options={{ title: 'Web', tabBarIcon: icon('🕸️') }} />
      <Tabs.Screen
        name="settings"
        options={{ title: 'Settings', tabBarIcon: icon('⚙️'), tabBarBadge: update ? '1' : undefined }}
      />
    </Tabs>
  );
}
