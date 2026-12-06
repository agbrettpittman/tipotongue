type Listener = () => void;

const listeners = new Set<Listener>();

/** Screens subscribe to re-query after any write. */
export function onDataChanged(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function emitDataChanged(): void {
  listeners.forEach((l) => l());
}
