'use client';

import { useCallback, useEffect, useState } from 'react';

function readStoredDraft<T>(key: string, fallback: T, merge: (base: T, value: unknown) => T) {
  if (typeof window === 'undefined') return fallback;
  const raw = window.localStorage.getItem(key);
  if (!raw) return fallback;
  try {
    return merge(fallback, JSON.parse(raw));
  } catch {
    return fallback;
  }
}

/**
 * 存在這台裝置 localStorage 的表單草稿。同一份可能開在兩個分頁：每次修改都從目前存著的版本改起
 * （另一頁剛簽的名、同步事件還沒送到也不會蓋掉），另一頁的改動再同步到畫面上。
 */
export function useStoredDraft<T>(key: string, fallback: T, merge: (base: T, value: unknown) => T) {
  const [draft, setDraft] = useState<T>(() => readStoredDraft(key, fallback, merge));

  const update = useCallback(
    (change: (current: T) => T) => {
      const next = change(readStoredDraft(key, fallback, merge));
      window.localStorage.setItem(key, JSON.stringify(next));
      setDraft(next);
    },
    [fallback, key, merge]
  );

  const reset = useCallback(() => {
    window.localStorage.removeItem(key);
    setDraft(fallback);
  }, [fallback, key]);

  useEffect(() => {
    function sync(event: StorageEvent) {
      if (event.key === key) setDraft(readStoredDraft(key, fallback, merge));
    }
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, [fallback, key, merge]);

  return [draft, update, reset] as const;
}
