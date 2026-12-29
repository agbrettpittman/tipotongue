type Circle = { id: string; name: string; suggested: number };

/** Circles shown as chips in a picker: suggested ones plus any already chosen. The rest are a search away. */
export function pickerCircles<T extends Circle>(all: T[], selected: string[]): { shown: T[]; hidden: number } {
  const shown = all.filter((t) => t.suggested || selected.includes(t.id));
  return { shown, hidden: all.length - shown.length };
}

/**
 * The one circle each person is grouped under: their first active circle, or their first inactive
 * one when none are active. "First" is the order of `circles`.
 */
export function homeCircles(circles: { id: string; active: number; members: Iterable<string> }[]): Map<string, string> {
  const home = new Map<string, string>();
  for (const c of [...circles.filter((x) => x.active), ...circles.filter((x) => !x.active)]) {
    for (const person of c.members) if (!home.has(person)) home.set(person, c.id);
  }
  return home;
}

export const hasUnsuggested = (all: Circle[]) => all.some((t) => !t.suggested);

/** Circles whose name contains the query, ignoring case and extra spaces. */
export function searchCircles<T extends { name: string }>(all: T[], query: string): T[] {
  const q = query.trim().toLowerCase().replace(/\s+/g, ' ');
  return q ? all.filter((t) => t.name.toLowerCase().includes(q)) : all;
}

export const joinedNote = (name: string) => `Joined ${name}`;
export const leftNote = (name: string) => `Left ${name}`;

/**
 * Timeline entries for a change of circles. A change undone the same day removes
 * that day's entry instead of logging the opposite, so a mistap leaves no trace.
 */
export function planCircleLog(
  before: { id: string; name: string }[],
  after: { id: string; name: string }[],
  todayEntries: { id: string; note: string | null }[],
): { add: string[]; remove: string[] } {
  const beforeIds = new Set(before.map((c) => c.id));
  const afterIds = new Set(after.map((c) => c.id));
  const plan = { add: [] as string[], remove: [] as string[] };
  const record = (note: string, opposite: string) => {
    const undo = todayEntries.find((e) => e.note === opposite && !plan.remove.includes(e.id));
    if (undo) plan.remove.push(undo.id);
    else plan.add.push(note);
  };
  for (const c of after) if (!beforeIds.has(c.id)) record(joinedNote(c.name), leftNote(c.name));
  for (const c of before) if (!afterIds.has(c.id)) record(leftNote(c.name), joinedNote(c.name));
  return plan;
}
