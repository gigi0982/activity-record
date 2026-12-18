'use client';

import { useMemo } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { useLocalDraftState } from './assessment-draft';
import { DraftNotice } from './DraftNotice';

/**
 * 每一列都帶著資料表的紀錄 id（rowId，新增的列為空）與開啟畫面時的內容（base），
 * 伺服器靠這兩個值逐筆比對：沒動過的列不寫入、別人新增的紀錄不會被蓋掉。
 * 已刪除的既有列要留在表單裡（只送隱藏欄位），伺服器才知道要刪哪一筆。
 */
type RowMeta = { id: string; rowId: string; base: string; removed: boolean };
type NpiqEntry = RowMeta & { date: string; score: string; notes: string };
type CertificateEntry = RowMeta & { date: string; notes: string };

type InitialMeta = { rowId?: string; base?: string };
type InitialNpiqEntry = InitialMeta & Partial<Pick<NpiqEntry, 'date' | 'score' | 'notes'>>;
type InitialCertificateEntry = InitialMeta & Partial<Pick<CertificateEntry, 'date' | 'notes'>>;

function newRowId(kind: string) {
  return `${kind}-new-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function createNpiqEntry(id: string, entry?: InitialNpiqEntry): NpiqEntry {
  return {
    id,
    rowId: entry?.rowId || '',
    base: entry?.base || '',
    removed: false,
    date: entry?.date || '',
    score: entry?.score || '',
    notes: entry?.notes || '',
  };
}

function createCertificateEntry(id: string, entry?: InitialCertificateEntry): CertificateEntry {
  return {
    id,
    rowId: entry?.rowId || '',
    base: entry?.base || '',
    removed: false,
    date: entry?.date || '',
    notes: entry?.notes || '',
  };
}

function RowMetaInputs({ prefix, entry }: { prefix: 'npiq' | 'certificate'; entry: RowMeta }) {
  return (
    <>
      <input type="hidden" name={`${prefix}RowId`} value={entry.rowId} />
      <input type="hidden" name={`${prefix}Base`} value={entry.base} />
      <input type="hidden" name={`${prefix}Removed`} value={entry.removed ? '1' : '0'} />
    </>
  );
}

export function ElderHistoryFields({
  initialNpiqEntries,
  initialCertificateEntries,
  draftStorageKeyPrefix,
}: {
  initialNpiqEntries?: InitialNpiqEntry[];
  initialCertificateEntries?: InitialCertificateEntry[];
  draftStorageKeyPrefix?: string;
}) {
  const initialNpiqState = useMemo(
    () =>
      initialNpiqEntries && initialNpiqEntries.length > 0
        ? initialNpiqEntries.map((entry, index) => createNpiqEntry(`npiq-initial-${index}`, entry))
        : [createNpiqEntry('npiq-initial-0')],
    [initialNpiqEntries]
  );
  const initialCertificateState = useMemo(
    () =>
      initialCertificateEntries && initialCertificateEntries.length > 0
        ? initialCertificateEntries.map((entry, index) =>
            createCertificateEntry(`certificate-initial-${index}`, entry)
          )
        : [createCertificateEntry('certificate-initial-0')],
    [initialCertificateEntries]
  );
  // 草稿鍵加上版本號：舊版草稿沒有紀錄 id 與比對基準，沿用會讓伺服器無法逐筆比對，所以直接不採用。
  const { state: npiqEntries, notice: npiqNotice, setState: setNpiqEntries } = useLocalDraftState(
    draftStorageKeyPrefix ? `${draftStorageKeyPrefix}:npiq2` : null,
    initialNpiqState
  );
  const { state: certificateEntries, notice: certificateNotice, setState: setCertificateEntries } = useLocalDraftState(
    draftStorageKeyPrefix ? `${draftStorageKeyPrefix}:certificate2` : null,
    initialCertificateState
  );

  const visibleNpiq = npiqEntries.filter((entry) => !entry.removed);
  const visibleCertificates = certificateEntries.filter((entry) => !entry.removed);

  function updateNpiq(id: string, patch: Partial<NpiqEntry>) {
    setNpiqEntries((current) => current.map((item) => (item.id === id ? { ...item, ...patch } : item)));
  }

  function updateCertificate(id: string, patch: Partial<CertificateEntry>) {
    setCertificateEntries((current) => current.map((item) => (item.id === id ? { ...item, ...patch } : item)));
  }

  // 既有的列只標記刪除（伺服器依 rowId 刪那一筆）；還沒存過的列直接拿掉。
  function removeNpiq(entry: NpiqEntry) {
    setNpiqEntries((current) =>
      entry.rowId
        ? current.map((item) => (item.id === entry.id ? { ...item, removed: true } : item))
        : current.filter((item) => item.id !== entry.id)
    );
  }

  function removeCertificate(entry: CertificateEntry) {
    setCertificateEntries((current) =>
      entry.rowId
        ? current.map((item) => (item.id === entry.id ? { ...item, removed: true } : item))
        : current.filter((item) => item.id !== entry.id)
    );
  }

  return (
    <div className="space-y-4">
      <fieldset className="rounded-lg border border-violet-200 bg-violet-50/60 p-4">
        <div className="mb-3 flex items-center justify-between gap-2">
          <div>
            <legend className="text-sm font-medium text-violet-900">NPI 評估歷程</legend>
            <p className="text-xs text-violet-700">可新增多筆評估日期與分數，最新資料會顯示在長者名單。</p>
          </div>
          <button
            type="button"
            onClick={() => setNpiqEntries((current) => [...current, createNpiqEntry(newRowId('npiq'))])}
            className="inline-flex items-center gap-1 rounded-lg border border-violet-200 bg-white px-3 py-1.5 text-xs font-medium text-violet-700 hover:bg-violet-100"
          >
            <Plus className="h-3.5 w-3.5" />
            新增一筆
          </button>
        </div>

        <DraftNotice {...npiqNotice} />
        <div className="space-y-3">
          {npiqEntries.map((entry) => {
            if (entry.removed) {
              return (
                <div key={entry.id} hidden>
                  <RowMetaInputs prefix="npiq" entry={entry} />
                  <input type="hidden" name="npiqDate" value={entry.date} />
                  <input type="hidden" name="npiqScore" value={entry.score} />
                  <input type="hidden" name="npiqNote" value={entry.notes} />
                </div>
              );
            }
            const number = visibleNpiq.indexOf(entry) + 1;
            return (
              <div key={entry.id} className="rounded-lg border border-violet-100 bg-white p-3">
                <RowMetaInputs prefix="npiq" entry={entry} />
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-xs font-medium text-gray-500">第 {number} 筆</span>
                  {visibleNpiq.length > 1 ? (
                    <button
                      type="button"
                      onClick={() => removeNpiq(entry)}
                      className="rounded p-1 text-red-500 hover:bg-red-50"
                      aria-label={`刪除第 ${number} 筆 NPI`}
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  ) : null}
                </div>
                <div className="grid gap-3 md:grid-cols-[1fr_120px]">
                  <label className="block">
                    <span className="mb-1 block text-sm font-medium text-gray-700">評估日期</span>
                    <input
                      type="date"
                      name="npiqDate"
                      value={entry.date}
                      onChange={(event) => updateNpiq(entry.id, { date: event.currentTarget.value })}
                      className="w-full rounded-lg border border-gray-300 px-3 py-2"
                    />
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-sm font-medium text-gray-700">分數</span>
                    <input
                      type="number"
                      name="npiqScore"
                      min={0}
                      step={1}
                      value={entry.score}
                      onChange={(event) => updateNpiq(entry.id, { score: event.currentTarget.value })}
                      className="w-full rounded-lg border border-gray-300 px-3 py-2"
                    />
                  </label>
                </div>
                <label className="mt-3 block">
                  <span className="mb-1 block text-sm font-medium text-gray-700">備註</span>
                  <input
                    type="text"
                    name="npiqNote"
                    value={entry.notes}
                    onChange={(event) => updateNpiq(entry.id, { notes: event.currentTarget.value })}
                    placeholder="選填"
                    className="w-full rounded-lg border border-gray-300 px-3 py-2"
                  />
                </label>
              </div>
            );
          })}
        </div>
      </fieldset>

      <fieldset className="rounded-lg border border-rose-200 bg-rose-50/60 p-4">
        <div className="mb-3 flex items-center justify-between gap-2">
          <div>
            <legend className="text-sm font-medium text-rose-900">診斷書日期歷程</legend>
            <p className="text-xs text-rose-700">系統會依最新一筆日期，於一年到期前 30 天開始提醒。</p>
          </div>
          <button
            type="button"
            onClick={() =>
              setCertificateEntries((current) => [...current, createCertificateEntry(newRowId('certificate'))])
            }
            className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-white px-3 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-100"
          >
            <Plus className="h-3.5 w-3.5" />
            新增一筆
          </button>
        </div>

        <DraftNotice {...certificateNotice} />
        <div className="space-y-3">
          {certificateEntries.map((entry) => {
            if (entry.removed) {
              return (
                <div key={entry.id} hidden>
                  <RowMetaInputs prefix="certificate" entry={entry} />
                  <input type="hidden" name="certificateDate" value={entry.date} />
                  <input type="hidden" name="certificateNote" value={entry.notes} />
                </div>
              );
            }
            const number = visibleCertificates.indexOf(entry) + 1;
            return (
              <div key={entry.id} className="rounded-lg border border-rose-100 bg-white p-3">
                <RowMetaInputs prefix="certificate" entry={entry} />
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-xs font-medium text-gray-500">第 {number} 筆</span>
                  {visibleCertificates.length > 1 ? (
                    <button
                      type="button"
                      onClick={() => removeCertificate(entry)}
                      className="rounded p-1 text-red-500 hover:bg-red-50"
                      aria-label={`刪除第 ${number} 筆診斷書`}
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  ) : null}
                </div>
                <div className="grid gap-3 md:grid-cols-[1fr_1fr]">
                  <label className="block">
                    <span className="mb-1 block text-sm font-medium text-gray-700">文件日期</span>
                    <input
                      type="date"
                      name="certificateDate"
                      value={entry.date}
                      onChange={(event) => updateCertificate(entry.id, { date: event.currentTarget.value })}
                      className="w-full rounded-lg border border-gray-300 px-3 py-2"
                    />
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-sm font-medium text-gray-700">備註</span>
                    <input
                      type="text"
                      name="certificateNote"
                      value={entry.notes}
                      onChange={(event) => updateCertificate(entry.id, { notes: event.currentTarget.value })}
                      placeholder="例如家屬已補件"
                      className="w-full rounded-lg border border-gray-300 px-3 py-2"
                    />
                  </label>
                </div>
              </div>
            );
          })}
        </div>
      </fieldset>
    </div>
  );
}
