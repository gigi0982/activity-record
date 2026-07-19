'use client';

import { useCallback, useEffect, useState, type SetStateAction } from 'react';

function readStoredDraft<T>(storageKey: string, fallback: T): T {
  if (typeof window === 'undefined') return fallback;

  const raw = window.localStorage.getItem(storageKey);
  if (!raw) return fallback;

  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function useLocalDraftState<T>(storageKey: string | null | undefined, initialState: T) {
  const [state, setState] = useState<T>(() =>
    storageKey ? readStoredDraft(storageKey, initialState) : initialState
  );

  const setDraftState = useCallback(
    (action: SetStateAction<T>) => {
      setState((current) => {
        const nextState = typeof action === 'function' ? (action as (previous: T) => T)(current) : action;
        if (typeof window !== 'undefined' && storageKey) {
          window.localStorage.setItem(storageKey, JSON.stringify(nextState));
        }
        return nextState;
      });
    },
    [storageKey]
  );

  useEffect(() => {
    if (typeof window === 'undefined' || !storageKey) return;
    window.localStorage.setItem(storageKey, JSON.stringify(state));
  }, [state, storageKey]);

  return { state, setState: setDraftState };
}

export function clearDraftGroup(prefix: string) {
  if (typeof window === 'undefined') return;

  const keys = Object.keys(window.localStorage).filter((key) => key.startsWith(prefix));
  for (const key of keys) {
    window.localStorage.removeItem(key);
  }
}
