import { parseListValue } from '@/db/fields';
import type { FieldType, PersonDetail } from '@/db/types';

import { formatDate } from './dates';

/** A field value as read-only text, or null when there's nothing to show. */
export function formatFieldValue(type: FieldType, value: string | null | undefined): string | null {
  const v = value?.trim();
  if (!v) return null;
  // Also catches values saved as a list before the field's type was changed.
  if (type === 'list' || type === 'multi_choice' || v.startsWith('[')) return parseListValue(v).join(', ') || null;
  if (type === 'date') return formatDate(v);
  return v;
}

/** "~Apr 2025 at RLC", "Dec 3, 2025", "At RLC", or null. */
export function metText(person: Pick<PersonDetail['person'], 'met_on' | 'met_on_approx' | 'met_place'>): string | null {
  const date = person.met_on ? formatDate(person.met_on, { approx: !!person.met_on_approx }) : null;
  const place = person.met_place?.trim();
  if (date && place) return `${date} at ${place}`;
  return date ?? (place ? `At ${place}` : null);
}

/** Nothing known beyond a name: such people open straight in edit mode. */
export function hasNothingToShow(detail: PersonDetail, relationCount: number): boolean {
  const p = detail.person;
  return (
    !p.description?.trim() &&
    !p.notes?.trim() &&
    !metText(p) &&
    !p.photo_path &&
    !p.phone_contact_id &&
    detail.fields.every((f) => !f.value?.trim()) &&
    detail.links.length === 0 &&
    detail.tags.length === 0 &&
    detail.interactions.length === 0 &&
    !detail.rule &&
    relationCount === 0
  );
}
