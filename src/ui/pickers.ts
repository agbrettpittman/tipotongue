import { DateTimePickerAndroid } from '@react-native-community/datetimepicker';

import { type ISODate, toISODate, toLocalDate, todayISO } from '@/lib/dates';

export function pickDate(initial?: ISODate | null): Promise<ISODate | null> {
  return new Promise((resolve) => {
    DateTimePickerAndroid.open({
      value: toLocalDate(initial ?? todayISO()),
      mode: 'date',
      onChange: (event, date) => resolve(event.type === 'set' && date ? toISODate(date) : null),
    });
  });
}

/** Resolves "HH:MM". */
export function pickTime(initial: string): Promise<string | null> {
  const [h, m] = initial.split(':').map(Number);
  const value = new Date();
  value.setHours(h || 9, m || 0, 0, 0);
  return new Promise((resolve) => {
    DateTimePickerAndroid.open({
      value,
      mode: 'time',
      is24Hour: false,
      onChange: (event, date) =>
        resolve(
          event.type === 'set' && date
            ? `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`
            : null,
        ),
    });
  });
}

export function formatTime(hhmm: string): string {
  const [h, m] = hhmm.split(':').map(Number);
  const suffix = h >= 12 ? 'PM' : 'AM';
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${suffix}`;
}
