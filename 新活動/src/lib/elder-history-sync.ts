/**
 * NPI／診斷書這類「一長者多筆」的歷程，儲存時改成依紀錄識別碼逐筆處理，
 * 而不是整批刪掉重建：沒出現在表單裡的紀錄（例如同事剛新增的）一律保留，
 * 只有明確標記刪除的才會被刪；遇到別人已改過的版本就回報衝突，不覆蓋。
 */
export type SubmittedHistoryRow<T> = {
  /** 資料庫紀錄 id；全新的一列為空字串。 */
  rowId: string;
  /** 使用者打開表單時這一列的內容（canon 後）；全新的一列為空字串。 */
  base: string;
  /** 使用者刪除這一列（或把既有列清空）。 */
  remove: boolean;
  /** 要寫入的內容；remove 時為 null。 */
  value: T | null;
};

export type StoredHistoryRow<T> = { id: string; value: T };

export type HistorySyncPlan<T> = {
  creates: T[];
  updates: { id: string; value: T }[];
  deletes: string[];
  conflicts: { rowId: string; reason: 'modified' | 'missing' }[];
};

export function planHistorySync<T>(
  submitted: SubmittedHistoryRow<T>[],
  stored: StoredHistoryRow<T>[],
  canon: (value: T) => string
): HistorySyncPlan<T> {
  const storedById = new Map(stored.map((row) => [row.id, row] as const));
  const plan: HistorySyncPlan<T> = { creates: [], updates: [], deletes: [], conflicts: [] };

  for (const row of submitted) {
    const current = row.rowId ? storedById.get(row.rowId) : undefined;

    if (row.remove) {
      if (!row.rowId || !current) continue; // 全新的空白列，或早就被刪掉了
      if (canon(current.value) === row.base) plan.deletes.push(current.id);
      else plan.conflicts.push({ rowId: row.rowId, reason: 'modified' });
      continue;
    }
    if (row.value === null) continue;
    // 這一列使用者沒動過（只是舊畫面上的舊內容）：別人改了、刪了都不關它的事，也不能因此報衝突或寫回去。
    if (row.rowId && canon(row.value) === row.base) continue;

    if (!row.rowId) {
      plan.creates.push(row.value);
    } else if (!current) {
      plan.conflicts.push({ rowId: row.rowId, reason: 'missing' });
    } else if (canon(current.value) === canon(row.value)) {
      continue; // 資料庫已經是這個內容
    } else if (canon(current.value) === row.base) {
      plan.updates.push({ id: current.id, value: row.value });
    } else {
      plan.conflicts.push({ rowId: row.rowId, reason: 'modified' });
    }
  }
  return plan;
}

export type NpiqValue = { date: string; score: number; notes: string };
export type CertificateValue = { date: string; notes: string };

export const canonNpiq = (value: NpiqValue) => JSON.stringify([value.date, Number(value.score), value.notes ?? '']);
export const canonCertificate = (value: CertificateValue) => JSON.stringify([value.date, value.notes ?? '']);
