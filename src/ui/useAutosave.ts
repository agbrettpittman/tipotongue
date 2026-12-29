import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

/**
 * Text state that saves shortly after typing stops, on blur, and on unmount.
 * Back closes the keyboard without blurring, so blur alone loses edits.
 * Stored values may come back trimmed, so they only replace the text once the box is left.
 */
export function useAutosave(value: string, onSave: (v: string) => void, delay = 600) {
  const [text, setText] = useState(value);
  const [editing, setEditing] = useState(false);
  const [prevValue, setPrevValue] = useState(value);
  if (value !== prevValue) {
    setPrevValue(value);
    if (!editing) setText(value);
  }

  const saveRef = useRef(onSave);
  const saved = useRef(value);
  const pending = useRef<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useLayoutEffect(() => {
    saveRef.current = onSave;
  });
  useEffect(() => {
    saved.current = value;
  }, [value]);

  const flush = useCallback(() => {
    clearTimeout(timer.current);
    const v = pending.current;
    pending.current = null;
    if (v === null) return;
    if (v !== saved.current) {
      saved.current = v;
      saveRef.current(v);
    }
  }, []);

  const change = useCallback(
    (v: string) => {
      setText(v);
      setEditing(true);
      pending.current = v;
      clearTimeout(timer.current);
      timer.current = setTimeout(flush, delay);
    },
    [flush, delay],
  );

  const blur = useCallback(() => {
    const settled = pending.current === null && saved.current === value;
    flush();
    setEditing(false);
    if (settled) setText(value);
  }, [flush, value]);

  useEffect(() => flush, [flush]);

  return { text, change, blur };
}
