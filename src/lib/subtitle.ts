import { parseListValue } from '@/db/fields';
import type { FieldType } from '@/db/types';

import { formatDate, formatShort, type ISODate, todayISO } from './dates';
import { type DisplayInput, displayTitle } from './display';
import { effectiveDue } from './reminders';

export const SUBTITLE_SOURCES = [
  'description',
  'rel_me',
  'rel_other',
  'met_place',
  'met_date',
  'last_contact',
  'next_reminder',
  'phone',
  'notes',
] as const;
export type BuiltInSource = (typeof SUBTITLE_SOURCES)[number];
export type SubtitleKey = BuiltInSource | `field:${string}`;

export const SOURCE_LABELS: Record<BuiltInSource, { title: string; example: string }> = {
  description: { title: 'Description', example: 'Tall, curly hair' },
  rel_me: { title: 'Relationship to me', example: 'My brother' },
  rel_other: { title: 'Other relationship', example: 'Liam’s girlfriend' },
  met_place: { title: 'Place met', example: 'Met at RLC' },
  met_date: { title: 'Date met', example: 'Met ~Apr 2025' },
  last_contact: { title: 'Last contact', example: 'Talked Dec 3' },
  next_reminder: { title: 'Next reminder', example: 'Reach out ~Jan 12' },
  phone: { title: 'Phone number', example: '555-0101' },
  notes: { title: 'Notes (first line)', example: 'Loves sailing' },
};

export type SubtitleConfig = { circle: boolean; items: { key: SubtitleKey; on: boolean }[] };

export const DEFAULT_SUBTITLE: SubtitleConfig = {
  circle: true,
  items: SUBTITLE_SOURCES.map((key) => ({ key, on: true })),
};

const isKey = (key: unknown): key is SubtitleKey =>
  typeof key === 'string' && ((SUBTITLE_SOURCES as readonly string[]).includes(key) || key.startsWith('field:'));

/** Reads the saved setting, dropping unknown entries and adding any newer built-in sources at the end. */
export function parseSubtitleConfig(saved: string | null): SubtitleConfig {
  if (!saved) return DEFAULT_SUBTITLE;
  try {
    const raw = JSON.parse(saved) as Partial<SubtitleConfig>;
    const items = (Array.isArray(raw.items) ? raw.items : [])
      .filter((i) => isKey(i?.key))
      .map((i) => ({ key: i.key, on: i.on !== false }));
    const seen = new Set(items.map((i) => i.key));
    for (const key of SUBTITLE_SOURCES) if (!seen.has(key)) items.push({ key, on: true });
    return { circle: raw.circle !== false, items };
  } catch {
    return DEFAULT_SUBTITLE;
  }
}

export type SubtitleInput = DisplayInput & {
  notes?: string | null;
  rel_me?: string | null;
  first_tag_role?: string | null;
  /** "Other name␟label", the newest relationship with someone named. */
  rel_other?: string | null;
  last_contact?: ISODate | null;
  next_due?: ISODate | null;
  snoozed_until?: ISODate | null;
  rule_active?: number | null;
  phone?: string | null;
  fields?: Record<string, string>;
};

export type FieldInfo = { name: string; type: FieldType };

const clean = (s?: string | null) => (s && s.trim() ? s.trim() : null);
// Keeps acronyms like "BFF" as they are.
const lowerFirst = (s: string) => (/^\p{Lu}\p{Ll}/u.test(s) ? s[0].toLowerCase() + s.slice(1) : s);
const firstLine = (s?: string | null) =>
  clean(
    s
      ?.split('\n')
      .map((l) => l.replace(/^\s*(?:[-*+]|\d+\.)\s+/, '').trim())
      .find(Boolean),
  );

function fieldText(value: string | undefined, field: FieldInfo | undefined): string | null {
  if (!field || !clean(value)) return null;
  let text: string | null;
  if (field.type === 'list' || field.type === 'multi_choice' || value!.trim().startsWith('[')) text = parseListValue(value).join(', ') || null;
  else if (field.type === 'date') text = formatShort(value!);
  else if (field.type === 'long_text') text = firstLine(value);
  else text = clean(value);
  return text ? `${field.name}: ${text}` : null;
}

function sourceText(
  key: SubtitleKey,
  p: SubtitleInput,
  fields: Map<string, FieldInfo>,
  today: ISODate,
): string | null {
  switch (key) {
    case 'description':
      return clean(p.description);
    case 'rel_me':
      return p.rel_me ? `My ${lowerFirst(p.rel_me)}` : null;
    case 'rel_other': {
      const [name, label] = p.rel_other?.split('\u001f') ?? [];
      const first = clean(name)?.split(/\s+/)[0];
      return first && label ? `${first}’s ${lowerFirst(label)}` : null;
    }
    case 'met_place':
      return clean(p.met_place) ? `Met at ${clean(p.met_place)}` : null;
    case 'met_date':
      if (!p.met_on) return null;
      return `Met ${p.met_on_approx ? formatDate(p.met_on, { approx: true }) : formatShort(p.met_on, today)}`;
    case 'last_contact':
      return p.last_contact ? `Talked ${formatShort(p.last_contact, today)}` : null;
    case 'next_reminder': {
      if (!p.rule_active || !p.next_due) return null;
      const due = effectiveDue(p.next_due, p.snoozed_until);
      return due <= today ? 'Reach out now' : `Reach out ~${formatShort(due, today)}`;
    }
    case 'phone':
      return clean(p.phone);
    case 'notes':
      return firstLine(p.notes);
    default:
      return fieldText(p.fields?.[key.slice('field:'.length)], fields.get(key.slice('field:'.length)));
  }
}

/** Title plus a subtitle of the first circle and the first source in the configured order that has something. */
export function listTitles(
  p: SubtitleInput,
  config: SubtitleConfig,
  fields: Map<string, FieldInfo> = new Map(),
  today: ISODate = todayISO(),
): { title: string; subtitle: string | null } {
  const { title, from } = displayTitle(p, today);
  const circleName = config.circle && from !== 'circle' ? clean(p.first_tag) : null;
  const role = clean(p.first_tag_role);
  const circle = circleName && role ? `${role} at ${circleName}` : circleName;
  const usedByTitle: SubtitleKey[] =
    from === 'description' ? ['description'] : from === 'met' ? ['met_place', 'met_date'] : [];
  let rest: string | null = null;
  for (const item of config.items) {
    if (!item.on || usedByTitle.includes(item.key)) continue;
    rest = sourceText(item.key, p, fields, today);
    if (rest) break;
  }
  return { title, subtitle: [circle, rest].filter(Boolean).join(' · ') || null };
}
