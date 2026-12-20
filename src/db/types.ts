import type { ISODate } from '@/lib/dates';
import type { LinkKind } from '@/lib/links';
import type { IntervalUnit } from '@/lib/reminders';

export type PhotoSource = 'none' | 'local' | 'phone_contact';

export type Person = {
  id: string;
  name: string | null;
  description: string | null;
  met_on: ISODate | null;
  met_on_approx: number;
  met_place: string | null;
  met_lat: number | null;
  met_lng: number | null;
  notes: string | null;
  photo_source: PhotoSource;
  photo_path: string | null;
  photo_refreshed_at: string | null;
  phone_contact_id: string | null;
  archived: number;
  created_at: string;
  updated_at: string;
};

export const FIELD_TYPES = ['text', 'long_text', 'choice', 'multi_choice', 'list', 'number', 'date'] as const;
export type FieldType = (typeof FIELD_TYPES)[number];

export const FIELD_TYPE_LABELS: Record<FieldType, string> = {
  text: 'Short text',
  long_text: 'Long text',
  choice: 'Choice',
  multi_choice: 'Multiple choice',
  list: 'List',
  number: 'Number',
  date: 'Date',
};

/** Type changes allowed without converting stored values. */
export const COMPATIBLE_TYPES: Record<FieldType, FieldType[]> = {
  text: ['text', 'long_text'],
  long_text: ['long_text', 'text'],
  choice: ['choice', 'multi_choice'],
  multi_choice: ['multi_choice'],
  list: ['list'],
  number: ['number'],
  date: ['date'],
};

export type FieldDef = {
  id: string;
  name: string;
  type: FieldType;
  options: string | null;
  section: string | null;
  sort_order: number;
  suggested: number;
  archived: number;
};

export type FieldValueRow = FieldDef & { field_id: string; value: string };

/**
 * A circle. Inactive ones (an old church, high school) are ones you're no longer part of.
 * Suggested ones show as chips in pickers; the rest are found through search.
 */
export type Tag = { id: string; name: string; color: string | null; active: number; suggested: number };

/** A person's circle, with what they are there ("Pastor"). */
export type PersonCircle = Tag & { role: string | null };

export type RelationLabel = { id: string; name: string; pair_id: string | null };

/** b is a's `b_label`, and a is b's `a_label`. A null `a_id` is the app's owner ("Me"). */
export type Relationship = {
  id: string;
  a_id: string | null;
  b_id: string;
  a_label_id: string;
  b_label_id: string;
  note: string | null;
  created_at: string;
};

export type Link = { id: string; person_id: string; kind: LinkKind; value: string; label: string | null };

export const INTERACTION_KINDS = ['met', 'text', 'call', 'social', 'other'] as const;
/** 'circle' entries are logged automatically when someone joins or leaves a circle. */
export type InteractionKind = (typeof INTERACTION_KINDS)[number] | 'circle';

export type Interaction = {
  id: string;
  person_id: string;
  on_date: ISODate;
  kind: InteractionKind;
  note: string | null;
  counts_as_contact: number;
};

export type ReminderRule = {
  person_id: string;
  interval_value: number;
  interval_unit: IntervalUnit;
  jitter_days: number;
  anchor_date: ISODate;
  next_due: ISODate;
  snoozed_until: ISODate | null;
  active: number;
};

export type PersonListRow = Person & {
  first_tag: string | null;
  first_tag_role?: string | null;
  last_contact: ISODate | null;
  next_due: ISODate | null;
  snoozed_until: ISODate | null;
  rule_active: number | null;
  rel_me: string | null;
  rel_other: string | null;
  phone: string | null;
  fields?: Record<string, string>;
};

export type PersonDetail = {
  person: Person;
  tags: PersonCircle[];
  fields: FieldValueRow[];
  links: Link[];
  interactions: Interaction[];
  rule: ReminderRule | null;
};
