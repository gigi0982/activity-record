'use client';

import { useEffect, useMemo, useRef } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { useLocalDraftState } from './assessment-draft';

type NpiqEntry = {
  id: string;
  date: string;
  score: string;
  notes: string;
};

type CertificateEntry = {
  id: string;
  date: string;
  notes: string;
};

type InitialNpiqEntry = Omit<NpiqEntry, 'id'>;
type InitialCertificateEntry = Omit<CertificateEntry, 'id'>;

function createNpiqEntry(id: string, entry?: Partial<Omit<NpiqEntry, 'id'>>): NpiqEntry {
  return {
    id,
    date: entry?.date || '',
    score: entry?.score || '',
    notes: entry?.notes || '',
  };
}

function createCertificateEntry(id: string, entry?: Partial<Omit<CertificateEntry, 'id'>>): CertificateEntry {
  return {
    id,
    date: entry?.date || '',
    notes: entry?.notes || '',
  };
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
  const nextNpiqIdRef = useRef(initialNpiqState.length || 0);
  const nextCertificateIdRef = useRef(initialCertificateState.length || 0);
  const { state: npiqEntries, setState: setNpiqEntries } = useLocalDraftState(
    draftStorageKeyPrefix ? `${draftStorageKeyPrefix}:npiq` : null,
    initialNpiqState
  );
  const { state: certificateEntries, setState: setCertificateEntries } = useLocalDraftState(
    draftStorageKeyPrefix ? `${draftStorageKeyPrefix}:certificate` : null,
    initialCertificateState
  );

  useEffect(() => {
    nextNpiqIdRef.current = npiqEntries.length;
  }, [npiqEntries.length]);

  useEffect(() => {
    nextCertificateIdRef.current = certificateEntries.length;
  }, [certificateEntries.length]);

  function appendNpiqEntry() {
    nextNpiqIdRef.current += 1;
    setNpiqEntries((current) => [...current, createNpiqEntry(`npiq-new-${nextNpiqIdRef.current}`)]);
  }

  function appendCertificateEntry() {
    nextCertificateIdRef.current += 1;
    setCertificateEntries((current) => [
      ...current,
      createCertificateEntry(`certificate-new-${nextCertificateIdRef.current}`),
    ]);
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
            onClick={appendNpiqEntry}
            className="inline-flex items-center gap-1 rounded-lg border border-violet-200 bg-white px-3 py-1.5 text-xs font-medium text-violet-700 hover:bg-violet-100"
          >
            <Plus className="h-3.5 w-3.5" />
            新增一筆
          </button>
        </div>

        <div className="space-y-3">
          {npiqEntries.map((entry, index) => (
            <div key={entry.id} className="rounded-lg border border-violet-100 bg-white p-3">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-xs font-medium text-gray-500">第 {index + 1} 筆</span>
                {npiqEntries.length > 1 ? (
                  <button
                    type="button"
                    onClick={() =>
                      setNpiqEntries((current) => current.filter((_, itemIndex) => itemIndex !== index))
                    }
                    className="rounded p-1 text-red-500 hover:bg-red-50"
                    aria-label={`刪除第 ${index + 1} 筆 NPI`}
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
                    onChange={(event) =>
                      setNpiqEntries((current) =>
                        current.map((item) =>
                          item.id === entry.id ? { ...item, date: event.currentTarget.value } : item
                        )
                      )
                    }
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
                    onChange={(event) =>
                      setNpiqEntries((current) =>
                        current.map((item) =>
                          item.id === entry.id ? { ...item, score: event.currentTarget.value } : item
                        )
                      )
                    }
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
                  onChange={(event) =>
                    setNpiqEntries((current) =>
                      current.map((item) =>
                        item.id === entry.id ? { ...item, notes: event.currentTarget.value } : item
                      )
                    )
                  }
                  placeholder="選填"
                  className="w-full rounded-lg border border-gray-300 px-3 py-2"
                />
              </label>
            </div>
          ))}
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
            onClick={appendCertificateEntry}
            className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-white px-3 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-100"
          >
            <Plus className="h-3.5 w-3.5" />
            新增一筆
          </button>
        </div>

        <div className="space-y-3">
          {certificateEntries.map((entry, index) => (
            <div key={entry.id} className="rounded-lg border border-rose-100 bg-white p-3">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-xs font-medium text-gray-500">第 {index + 1} 筆</span>
                {certificateEntries.length > 1 ? (
                  <button
                    type="button"
                    onClick={() =>
                      setCertificateEntries((current) =>
                        current.filter((_, itemIndex) => itemIndex !== index)
                      )
                    }
                    className="rounded p-1 text-red-500 hover:bg-red-50"
                    aria-label={`刪除第 ${index + 1} 筆診斷書`}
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
                    onChange={(event) =>
                      setCertificateEntries((current) =>
                        current.map((item) =>
                          item.id === entry.id ? { ...item, date: event.currentTarget.value } : item
                        )
                      )
                    }
                    className="w-full rounded-lg border border-gray-300 px-3 py-2"
                  />
                </label>
                <label className="block">
                  <span className="mb-1 block text-sm font-medium text-gray-700">備註</span>
                  <input
                    type="text"
                    name="certificateNote"
                    value={entry.notes}
                    onChange={(event) =>
                      setCertificateEntries((current) =>
                        current.map((item) =>
                          item.id === entry.id ? { ...item, notes: event.currentTarget.value } : item
                        )
                      )
                    }
                    placeholder="例如家屬已補件"
                    className="w-full rounded-lg border border-gray-300 px-3 py-2"
                  />
                </label>
              </div>
            </div>
          ))}
        </div>
      </fieldset>
    </div>
  );
}
