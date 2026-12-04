'use client';

import { useCallback, useEffect, useState, useSyncExternalStore, type SetStateAction } from 'react';
import { createClientRecordId } from '@/lib/client-id';
import { inspectDraft, linesNotIn, sameData } from '@/lib/draft-compare';

/** 沒有套用的舊草稿內容另外收在這個鍵，儲存其他內容時不會被清掉。 */
const outdatedKey = (storageKey: string) => `${storageKey}:old`;

function readOutdated(storageKey: string): string[] {
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(outdatedKey(storageKey)) || '[]');
    return Array.isArray(parsed) ? parsed.filter((line): line is string => typeof line === 'string') : [];
  } catch {
    return [];
  }
}

function loadDraft<T>(storageKey: string, current: T) {
  const draft = inspectDraft(window.localStorage.getItem(storageKey), current);
  const outdated = linesNotIn([...readOutdated(storageKey), ...draft.unsaved], current);
  return { base: current, state: draft.state, outdated, loaded: true };
}

const subscribeNever = () => () => {};
/** 伺服器渲染和 hydration 期間為 false。 */
const useInBrowser = () => useSyncExternalStore(subscribeNever, () => true, () => false);

/**
 * 有 storageKey 時把「改過但還沒儲存」的內容留在這台裝置。草稿會記下改之前看到的資料，
 * 資料之後在別處變動就不套用（避免舊草稿蓋掉新資料），改列在 notice 裡。
 */
export function useLocalDraftState<T>(storageKey: string | null | undefined, initialState: T) {
  // 草稿只存在瀏覽器：伺服器渲染和 hydration 一律用目前資料，之後才讀草稿。
  const inBrowser = useInBrowser();
  const [draft, setDraft] = useState(() => ({ base: initialState, state: initialState, outdated: [] as string[], loaded: false }));
  const changed = !sameData(draft.base, initialState);
  const edited = !sameData(draft.state, draft.base);

  // 第一次讀草稿；之後沒改過的區塊跟著最新資料走。
  if (storageKey && inBrowser && (!draft.loaded || (changed && !edited))) {
    setDraft(loadDraft(storageKey, initialState));
  }

  const { loaded, base, outdated } = draft;
  useEffect(() => {
    if (!storageKey || !loaded) return;
    // 不能套用的草稿收起來，原本的鍵留給之後的新草稿。
    if (inspectDraft(window.localStorage.getItem(storageKey), base).rejected) window.localStorage.removeItem(storageKey);
    if (outdated.length > 0) window.localStorage.setItem(outdatedKey(storageKey), JSON.stringify(outdated));
    else window.localStorage.removeItem(outdatedKey(storageKey));
  }, [storageKey, loaded, base, outdated]);

  const setState = useCallback(
    (action: SetStateAction<T>) => {
      setDraft((current) => {
        const state = typeof action === 'function' ? (action as (previous: T) => T)(current.state) : action;
        if (storageKey) {
          // 只在真的和原資料不同時留草稿；單純打開畫面不留。
          if (sameData(state, current.base)) window.localStorage.removeItem(storageKey);
          else window.localStorage.setItem(storageKey, JSON.stringify({ base: current.base, state }));
        }
        return { ...current, state };
      });
    },
    [storageKey]
  );

  const onDiscard = useCallback(() => setDraft((current) => ({ ...current, outdated: [] })), []);
  const notice = {
    outdated,
    changedElsewhere: loaded && changed && edited && !sameData(draft.state, initialState),
    onDiscard,
  };

  return { state: draft.state, setState, notice };
}

/**
 * 紀錄清單用。沒有任何紀錄時的空白列在 state 裡把 recordId 留空（草稿比對才穩定），畫面上換成這次開啟專屬的識別碼：
 * 兩台裝置各自新增第一筆不會寫到同一筆，同一個畫面重送改的仍是同一筆。
 */
export function useRecordDraftState<T extends { recordId: string }>(storageKey: string | null | undefined, initialState: T[]) {
  const draft = useLocalDraftState(storageKey, initialState);
  const inBrowser = useInBrowser();
  const [blankRecordId] = useState(() => createClientRecordId());
  const state = inBrowser ? draft.state.map((entry) => (entry.recordId ? entry : { ...entry, recordId: blankRecordId })) : draft.state;
  return { ...draft, state };
}

/** 只清除指定區塊的草稿（完整 key＝前綴＋後綴），其他區塊還沒儲存的內容保留。 */
export function clearDraftKeys(prefix: string, suffixes: string[]) {
  if (typeof window === 'undefined') return;
  for (const suffix of suffixes) window.localStorage.removeItem(`${prefix}${suffix}`);
}

export function clearDraftGroup(prefix: string) {
  if (typeof window === 'undefined') return;

  const keys = Object.keys(window.localStorage).filter((key) => key.startsWith(prefix));
  for (const key of keys) {
    window.localStorage.removeItem(key);
  }
}
