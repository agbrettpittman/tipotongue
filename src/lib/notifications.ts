import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import { Platform } from 'react-native';

import { listActiveRules } from '@/db/reminders';
import { getSetting, setSetting } from '@/db/settings';

import { addDays, toLocalDate, todayISO } from './dates';
import { digestBody, digestTitle, planDigests } from './digest';
import { displayTitle } from './display';
import { effectiveDue } from './reminders';

const CHANNEL = 'digest';
const PLAN_DAYS = 30;
const FALLBACK_COUNT = 8;
export const DUE_URL = '/due';

export function configureNotifications(): void {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: false,
      shouldSetBadge: false,
    }),
  });
}

async function ensureChannel(): Promise<void> {
  if (Platform.OS !== 'android') return;
  await Notifications.setNotificationChannelAsync(CHANNEL, {
    name: 'Daily reminders',
    importance: AndroidImportance.DEFAULT,
  });
}

/** Asks once (Android 13+ requires a runtime prompt); later calls just report the state. */
export async function ensureNotificationPermission(prompt = true): Promise<boolean> {
  await ensureChannel();
  const current = await Notifications.getPermissionsAsync();
  if (current.granted || !prompt) return current.granted;
  const asked = await getSetting('notifications_asked');
  if (asked && !current.canAskAgain) return false;
  await setSetting('notifications_asked', '1');
  const result = await Notifications.requestPermissionsAsync();
  return result.granted;
}

function atTime(date: string, hhmm: string): Date {
  const [h, m] = hhmm.split(':').map(Number);
  const d = toLocalDate(date);
  d.setHours(h || 0, m || 0, 0, 0);
  return d;
}

let running: Promise<void> | null = null;
let rerun = false;

/**
 * Notifications can't compute their text when they fire, so plan PLAN_DAYS of digests ahead and
 * re-plan on every app open and data change. Fallback nudges cover long stretches without opening the app.
 * Calls overlap (launch, foreground, data change); runs are serialized so two can't interleave
 * cancel/schedule and leave duplicates.
 */
export function rescheduleDigests(): Promise<void> {
  if (running) {
    rerun = true;
    return running;
  }
  running = (async () => {
    try {
      do {
        rerun = false;
        await planDigestNotifications();
      } while (rerun);
    } finally {
      running = null;
    }
  })();
  return running;
}

async function planDigestNotifications(): Promise<void> {
  const granted = await ensureNotificationPermission(false);
  await Notifications.cancelAllScheduledNotificationsAsync();
  if (!granted) return;

  const time = (await getSetting('digest_time')) ?? '09:00';
  const today = todayISO();
  const now = new Date();
  const rules = await listActiveRules();
  const items = rules.map((r) => ({
    name: displayTitle(r, today).title,
    due: effectiveDue(r.next_due, r.snoozed_until),
  }));

  for (const day of planDigests(items, today, PLAN_DAYS)) {
    const date = atTime(day.date, time);
    if (date <= now) continue;
    await Notifications.scheduleNotificationAsync({
      identifier: `digest-${day.date}`,
      content: { title: digestTitle(day), body: digestBody(day), data: { url: DUE_URL } },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date, channelId: CHANNEL },
    });
  }

  if (rules.length === 0) return;
  for (let i = 0; i < FALLBACK_COUNT; i++) {
    await Notifications.scheduleNotificationAsync({
      identifier: `fallback-${i}`,
      content: { title: 'Check who to reach out to', body: 'Open Tipotongue to see who is due.', data: { url: DUE_URL } },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DATE,
        date: atTime(addDays(today, PLAN_DAYS + 1 + i * 7), time),
        channelId: CHANNEL,
      },
    });
  }
}
