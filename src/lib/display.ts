import { formatDate, formatShort, type ISODate } from './dates';

export type DisplayInput = {
  name?: string | null;
  description?: string | null;
  met_on?: ISODate | null;
  met_on_approx?: number | boolean | null;
  met_place?: string | null;
  first_tag?: string | null;
  created_at: string;
};

const clean = (s?: string | null) => (s && s.trim() ? s.trim() : null);

export function metLine(p: DisplayInput, today?: ISODate): string | null {
  const place = clean(p.met_place);
  const when = p.met_on
    ? p.met_on_approx
      ? formatDate(p.met_on, { approx: true })
      : formatShort(p.met_on, today)
    : null;
  if (!when && !place) return null;
  return ['Met', [when, place].filter(Boolean).join(' · ')].join(' ');
}

export type TitleSource = 'name' | 'description' | 'met' | 'circle' | 'none';

export function displayTitle(
  p: DisplayInput,
  today?: ISODate,
): { title: string; subtitle: string | null; from: TitleSource } {
  const name = clean(p.name);
  const description = clean(p.description);
  const met = metLine(p, today);
  const created = formatShort(p.created_at.slice(0, 10), today);

  if (name) return { title: name, subtitle: description ?? met, from: 'name' };
  if (description) return { title: description, subtitle: met, from: 'description' };
  if (met) return { title: met, subtitle: null, from: 'met' };
  const tag = clean(p.first_tag);
  if (tag) return { title: `${tag} · ${created}`, subtitle: null, from: 'circle' };
  return { title: `Unnamed · ${created}`, subtitle: null, from: 'none' };
}

export function initials(name?: string | null): string | null {
  const words = clean(name)?.split(/\s+/).filter((w) => /\p{L}/u.test(w[0] ?? ''));
  if (!words || words.length === 0) return null;
  const first = words[0][0];
  const last = words.length > 1 ? words[words.length - 1][0] : '';
  return (first + last).toUpperCase();
}
