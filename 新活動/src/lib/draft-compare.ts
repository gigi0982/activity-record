/** 據點評估編輯區的本機草稿比對。草稿只在資料沒有於別處變動時套用；不能套用的內容要讓使用者看得到。 */

const IDENTITY_FIELDS = new Set(['id', 'recordId', 'rowId', 'base', 'deleted', 'removed']);

export const sameData = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** 每筆紀錄轉成一行看得懂的內容；識別用欄位不列，空白列略過。 */
function draftLines(value: unknown): string[] {
  if (typeof value === 'string') return [value.trim() || '（清空）'];
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    if (!item || typeof item !== 'object') return [];
    const entry = item as Record<string, unknown>;
    const text = Object.entries(entry)
      .flatMap(([key, field]) => (!IDENTITY_FIELDS.has(key) && typeof field === 'string' && field.trim() ? [field.trim()] : []))
      .join('・');
    if (!text) return [];
    return [entry.deleted || entry.removed ? `（標記刪除）${text}` : text];
  });
}

/** lines 裡在 value 看不到的部分（不重複）。 */
export function linesNotIn(lines: string[], value: unknown) {
  const present = new Set(draftLines(value));
  return [...new Set(lines)].filter((line) => !present.has(line));
}

/**
 * 判斷裝置上的草稿能不能套用到目前資料 current。只有寫草稿時看到的資料和現在一樣才套用；
 * 否則回傳目前資料，並列出草稿裡沒有存進去的內容。
 */
export function inspectDraft<T>(raw: string | null, current: T): { state: T; rejected: boolean; unsaved: string[] } {
  const untouched = { state: current, rejected: false, unsaved: [] as string[] };
  if (raw === null) return untouched;

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { ...untouched, rejected: true };
  }

  if (typeof parsed === 'object' && parsed !== null && 'base' in parsed && 'state' in parsed) {
    const { base, state } = parsed as { base: T; state: T };
    if (sameData(base, current)) return { state, rejected: false, unsaved: [] };
    return { state: current, rejected: true, unsaved: linesNotIn(linesNotIn(draftLines(state), base), current) };
  }

  // 舊版草稿沒有記下當時看到的資料，分不出是使用者改的還是資料後來變了，一律不套用。
  // 舊版打開畫面就會存草稿，所以空值多半只是當時還沒填，不提示。
  return { state: current, rejected: true, unsaved: parsed === '' ? [] : linesNotIn(draftLines(parsed), current) };
}
