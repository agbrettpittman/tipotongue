import { useFocusEffect } from 'expo-router';
import { type DependencyList, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

import { onDataChanged } from '@/lib/events';

/** Loads on mount, on screen focus, and after any write; keeps the last result while reloading. */
export function useData<T>(load: () => Promise<T>, deps: DependencyList): { data: T | undefined; reload: () => void } {
  const [data, setData] = useState<T>();
  const loadRef = useRef(load);
  useLayoutEffect(() => {
    loadRef.current = load;
  });
  const seq = useRef(0);

  const reload = useCallback(() => {
    const id = ++seq.current;
    loadRef
      .current()
      .then((result) => {
        if (id === seq.current) setData(result);
      })
      .catch((e) => console.warn('Load failed', e));
  }, []);

  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(reload, deps);
  useFocusEffect(reload);
  useEffect(() => onDataChanged(reload), [reload]);

  return { data, reload };
}
