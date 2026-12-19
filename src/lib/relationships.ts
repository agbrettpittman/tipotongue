import type { Relationship } from '@/db/types';

/** A person id, or null for "Me". */
export type PartyId = string | null;

export type NewRelationship = Pick<Relationship, 'a_id' | 'b_id' | 'a_label_id' | 'b_label_id'>;

/**
 * Rows to insert so that each of `others` is `person`'s `otherLabel`, and `person` is their `selfLabel`.
 * "Me" is always stored on the a side; self-links and exact duplicates are dropped.
 */
export function planRelationships(
  person: PartyId,
  others: PartyId[],
  selfLabel: string,
  otherLabel: string,
  existing: NewRelationship[],
): NewRelationship[] {
  const seen = new Set(existing.map(relationshipKey));
  const out: NewRelationship[] = [];
  for (const other of others) {
    if (other === person) continue;
    const row: NewRelationship =
      other === null
        ? { a_id: null, b_id: person!, a_label_id: otherLabel, b_label_id: selfLabel }
        : { a_id: person, b_id: other, a_label_id: selfLabel, b_label_id: otherLabel };
    const key = relationshipKey(row);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(row);
  }
  return out;
}

/** Same for a row and its mirror image, so A→B and B→A with swapped labels match. */
function relationshipKey(r: NewRelationship): string {
  const forward = r.a_id === null || r.a_id < r.b_id;
  return forward
    ? `${r.a_id ?? ''}|${r.b_id}|${r.a_label_id}|${r.b_label_id}`
    : `${r.b_id}|${r.a_id}|${r.b_label_id}|${r.a_label_id}`;
}

/** Which side of `r` is `person`: the label they hold and the other party's. */
export function sideOf(r: Pick<Relationship, 'a_id' | 'b_id' | 'a_label_id' | 'b_label_id'>, person: PartyId) {
  const isA = r.a_id === person;
  return {
    other: isA ? r.b_id : r.a_id,
    selfLabel: isA ? r.a_label_id : r.b_label_id,
    otherLabel: isA ? r.b_label_id : r.a_label_id,
  };
}
