'use client';

import { memo, useCallback, useMemo } from 'react';
import { createClientRecordId } from '@/lib/client-id';
import { Plus, Sparkles, Trash2 } from 'lucide-react';
import {
  CARE_VISIT_NOTE_EXAMPLES,
  recordContent,
  type CareVisitRecord,
  type SatisfactionSurveyRecord,
  type CaregiverBurdenScaleRecord,
} from '@/lib/elder-care';
import { useRecordDraftState } from './assessment-draft';
import { DraftNotice } from './DraftNotice';

type CareVisitEntry = {
  id: string;
  recordId: string;
  base: string;
  visitedAt: string;
  note: string;
  deleted: boolean;
  deleteReason: string;
};

type SatisfactionEntry = {
  id: string;
  recordId: string;
  base: string;
  surveyedAt: string;
  score: string;
  note: string;
  deleted: boolean;
  deleteReason: string;
};

type CaregiverBurdenEntry = {
  id: string;
  recordId: string;
  base: string;
  assessedAt: string;
  score: string;
  note: string;
  deleted: boolean;
  deleteReason: string;
};

function createStableEntryId(prefix: string, index: number) {
  return `${prefix}-initial-${index}`;
}

function createCareVisitEntry(entry?: Partial<CareVisitEntry>): CareVisitEntry {
  const id = entry?.id || createClientRecordId();
  return {
    id,
    recordId: entry?.recordId || id,
    base: entry?.base || '',
    visitedAt: entry?.visitedAt || '',
    note: entry?.note || '',
    deleted: entry?.deleted || false,
    deleteReason: entry?.deleteReason || '',
  };
}

function createSatisfactionEntry(entry?: Partial<SatisfactionEntry>): SatisfactionEntry {
  const id = entry?.id || createClientRecordId();
  return {
    id,
    recordId: entry?.recordId || id,
    base: entry?.base || '',
    surveyedAt: entry?.surveyedAt || '',
    score: entry?.score || '',
    note: entry?.note || '',
    deleted: entry?.deleted || false,
    deleteReason: entry?.deleteReason || '',
  };
}

function createCaregiverBurdenEntry(
  entry?: Partial<CaregiverBurdenEntry>
): CaregiverBurdenEntry {
  const id = entry?.id || createClientRecordId();
  return {
    id,
    recordId: entry?.recordId || id,
    base: entry?.base || '',
    assessedAt: entry?.assessedAt || '',
    score: entry?.score || '',
    note: entry?.note || '',
    deleted: entry?.deleted || false,
    deleteReason: entry?.deleteReason || '',
  };
}

export function ElderCareFields({
  initialIsLivingAlone = false,
  initialCareVisitRecords = [],
  initialSatisfactionSurveys = [],
  initialCaregiverBurdenScales = [],
  includeCareVisits = true,
  includeLivingAlone = true,
  includeSatisfactionSurveys = true,
  includeCaregiverBurdenScales = true,
  draftStorageKeyPrefix,
}: {
  initialIsLivingAlone?: boolean;
  initialCareVisitRecords?: CareVisitRecord[];
  initialSatisfactionSurveys?: SatisfactionSurveyRecord[];
  initialCaregiverBurdenScales?: CaregiverBurdenScaleRecord[];
  includeCareVisits?: boolean;
  includeLivingAlone?: boolean;
  includeSatisfactionSurveys?: boolean;
  includeCaregiverBurdenScales?: boolean;
  draftStorageKeyPrefix?: string;
}) {
  const initialSatisfactionState = useMemo(
    () =>
      initialSatisfactionSurveys.length > 0
        ? initialSatisfactionSurveys.map((entry, index) =>
            createSatisfactionEntry({
              id: createStableEntryId('satisfaction', index),
              recordId: entry.id,
              base: recordContent(entry.surveyedAt, entry.score, entry.note, Boolean(entry.deletedAt)),
              surveyedAt: entry.surveyedAt,
              score: String(entry.score),
              note: entry.note,
              deleted: Boolean(entry.deletedAt),
              deleteReason: entry.deleteReason || '',
            })
          )
        : [{ ...createSatisfactionEntry({ id: createStableEntryId('satisfaction', 0) }), recordId: '' }],
    [initialSatisfactionSurveys]
  );
  const initialCaregiverBurdenState = useMemo(
    () =>
      initialCaregiverBurdenScales.length > 0
        ? initialCaregiverBurdenScales.map((entry, index) =>
            createCaregiverBurdenEntry({
              id: createStableEntryId('caregiver-burden', index),
              recordId: entry.id,
              base: recordContent(entry.assessedAt, entry.score, entry.note, Boolean(entry.deletedAt)),
              assessedAt: entry.assessedAt,
              score: String(entry.score),
              note: entry.note,
              deleted: Boolean(entry.deletedAt),
              deleteReason: entry.deleteReason || '',
            })
          )
        : [{ ...createCaregiverBurdenEntry({ id: createStableEntryId('caregiver-burden', 0) }), recordId: '' }],
    [initialCaregiverBurdenScales]
  );
  const { state: satisfactionEntries, notice: satisfactionNotice, setState: setSatisfactionEntries } = useRecordDraftState(
    draftStorageKeyPrefix ? `${draftStorageKeyPrefix}:satisfaction` : null,
    initialSatisfactionState
  );
  const { state: caregiverBurdenEntries, notice: caregiverBurdenNotice, setState: setCaregiverBurdenEntries } = useRecordDraftState(
    draftStorageKeyPrefix ? `${draftStorageKeyPrefix}:caregiver-burden` : null,
    initialCaregiverBurdenState
  );

  return (
    <div className="space-y-4">
      {includeLivingAlone ? (
        <fieldset className="rounded-lg border border-cyan-200 bg-cyan-50/60 p-4">
          <legend className="px-2 text-sm font-medium text-cyan-900">關懷與評估追蹤</legend>
          <label className="mt-1 inline-flex items-center gap-2 rounded-lg border border-cyan-200 bg-white px-3 py-2 text-sm text-cyan-900">
            <input type="checkbox" name="isLivingAlone" defaultChecked={initialIsLivingAlone} className="h-4 w-4" />
            獨居長者（關懷訪視改為每月提醒）
          </label>
          <p className="mt-2 text-xs text-cyan-800">
            一般個案每三個月提醒一次；勾選獨居長者後，會改成每月提醒，逾期會出現在據點首頁公告與登入提醒。
          </p>
        </fieldset>
      ) : null}

      {includeCareVisits ? (
        <CareVisitFields
          initialCareVisitRecords={initialCareVisitRecords}
          draftStorageKeyPrefix={draftStorageKeyPrefix}
        />
      ) : null}

      {includeSatisfactionSurveys ? (
        <fieldset className="rounded-lg border border-fuchsia-200 bg-fuchsia-50/50 p-4">
          <div className="mb-3 flex items-center justify-between gap-2">
            <div>
              <legend className="text-sm font-medium text-fuchsia-900">滿意度調查</legend>
              <p className="text-xs text-fuchsia-800">記錄調查日期、分數與補充意見。</p>
            </div>
            <button
              type="button"
              onClick={() => setSatisfactionEntries((current) => [...current, createSatisfactionEntry()])}
              className="inline-flex items-center gap-1 rounded-lg border border-fuchsia-200 bg-white px-3 py-1.5 text-xs font-medium text-fuchsia-800 hover:bg-fuchsia-100"
            >
              <Plus className="h-3.5 w-3.5" />
              新增一筆
            </button>
          </div>
          <DraftNotice {...satisfactionNotice} />
          <div className="space-y-3">
            {satisfactionEntries.map((entry, index) => (
              <SimpleScoreCard
                key={entry.id}
                index={index}
                recordIdName="satisfactionId"
                recordIdValue={entry.recordId}
                baseName="satisfactionBase"
                baseValue={entry.base}
                deletedName="satisfactionDeleted"
                deleted={entry.deleted}
                deleteReasonName="satisfactionDeleteReason"
                deleteReason={entry.deleteReason}
                dateLabel="調查日期"
                dateName="satisfactionDate"
                dateValue={entry.surveyedAt}
                scoreLabel="滿意度分數"
                scoreName="satisfactionScore"
                scoreValue={entry.score}
                noteName="satisfactionNote"
                noteValue={entry.note}
                notePlaceholder="例如：家屬表示課程互動佳，接送時間可再提早通知。"
                tone="fuchsia"
                totalCount={satisfactionEntries.length}
                onDateChange={(value) =>
                  setSatisfactionEntries((current) =>
                    current.map((item) => (item.id === entry.id ? { ...item, surveyedAt: value } : item))
                  )
                }
                onScoreChange={(value) =>
                  setSatisfactionEntries((current) =>
                    current.map((item) => (item.id === entry.id ? { ...item, score: value } : item))
                  )
                }
                onNoteChange={(value) =>
                  setSatisfactionEntries((current) =>
                    current.map((item) => (item.id === entry.id ? { ...item, note: value } : item))
                  )
                }
                onDelete={() =>
                  setSatisfactionEntries((current) => {
                    if (!entry.surveyedAt && !entry.score && !entry.note.trim() && current.length > 1) {
                      return current.filter((item) => item.id !== entry.id);
                    }
                    return current.map((item) =>
                      item.id === entry.id ? { ...item, deleted: true } : item
                    );
                  })
                }
                onCancelDelete={() =>
                  setSatisfactionEntries((current) =>
                    current.map((item) => (item.id === entry.id ? { ...item, deleted: false, deleteReason: '' } : item))
                  )
                }
                onDeleteReasonChange={(value) =>
                  setSatisfactionEntries((current) =>
                    current.map((item) => (item.id === entry.id ? { ...item, deleteReason: value } : item))
                  )
                }
                maxScore={5}
              />
            ))}
          </div>
        </fieldset>
      ) : null}

      {includeCaregiverBurdenScales ? (
        <fieldset className="rounded-lg border border-orange-200 bg-orange-50/50 p-4">
          <div className="mb-3 flex items-center justify-between gap-2">
            <div>
              <legend className="text-sm font-medium text-orange-900">照顧者負荷量表</legend>
              <p className="text-xs text-orange-800">可記錄量表日期、總分與補充說明。</p>
            </div>
            <button
              type="button"
              onClick={() =>
                setCaregiverBurdenEntries((current) => [...current, createCaregiverBurdenEntry()])
              }
              className="inline-flex items-center gap-1 rounded-lg border border-orange-200 bg-white px-3 py-1.5 text-xs font-medium text-orange-800 hover:bg-orange-100"
            >
              <Plus className="h-3.5 w-3.5" />
              新增一筆
            </button>
          </div>
          <DraftNotice {...caregiverBurdenNotice} />
          <div className="space-y-3">
            {caregiverBurdenEntries.map((entry, index) => (
              <SimpleScoreCard
                key={entry.id}
                index={index}
                recordIdName="caregiverBurdenId"
                recordIdValue={entry.recordId}
                baseName="caregiverBurdenBase"
                baseValue={entry.base}
                deletedName="caregiverBurdenDeleted"
                deleted={entry.deleted}
                deleteReasonName="caregiverBurdenDeleteReason"
                deleteReason={entry.deleteReason}
                dateLabel="量表日期"
                dateName="caregiverBurdenDate"
                dateValue={entry.assessedAt}
                scoreLabel="總分"
                scoreName="caregiverBurdenScore"
                scoreValue={entry.score}
                noteName="caregiverBurdenNote"
                noteValue={entry.note}
                notePlaceholder="例如：近期夜間照顧負擔增加，建議安排喘息服務評估。"
                tone="orange"
                totalCount={caregiverBurdenEntries.length}
                onDateChange={(value) =>
                  setCaregiverBurdenEntries((current) =>
                    current.map((item) => (item.id === entry.id ? { ...item, assessedAt: value } : item))
                  )
                }
                onScoreChange={(value) =>
                  setCaregiverBurdenEntries((current) =>
                    current.map((item) => (item.id === entry.id ? { ...item, score: value } : item))
                  )
                }
                onNoteChange={(value) =>
                  setCaregiverBurdenEntries((current) =>
                    current.map((item) => (item.id === entry.id ? { ...item, note: value } : item))
                  )
                }
                onDelete={() =>
                  setCaregiverBurdenEntries((current) => {
                    if (!entry.assessedAt && !entry.score && !entry.note.trim() && current.length > 1) {
                      return current.filter((item) => item.id !== entry.id);
                    }
                    return current.map((item) =>
                      item.id === entry.id ? { ...item, deleted: true } : item
                    );
                  })
                }
                onCancelDelete={() =>
                  setCaregiverBurdenEntries((current) =>
                    current.map((item) => (item.id === entry.id ? { ...item, deleted: false, deleteReason: '' } : item))
                  )
                }
                onDeleteReasonChange={(value) =>
                  setCaregiverBurdenEntries((current) =>
                    current.map((item) => (item.id === entry.id ? { ...item, deleteReason: value } : item))
                  )
                }
              />
            ))}
          </div>
        </fieldset>
      ) : null}
    </div>
  );
}

export function CareVisitFields({
  initialCareVisitRecords = [],
  draftStorageKeyPrefix,
}: {
  initialCareVisitRecords?: CareVisitRecord[];
  draftStorageKeyPrefix?: string;
}) {
  const initialCareVisitState = useMemo(
    () =>
      initialCareVisitRecords.length > 0
        ? initialCareVisitRecords.map((entry, index) =>
            createCareVisitEntry({
              id: createStableEntryId('care-visit', index),
              recordId: entry.id,
              base: recordContent(entry.visitedAt, '', entry.note, Boolean(entry.deletedAt)),
              visitedAt: entry.visitedAt,
              note: entry.note,
              deleted: Boolean(entry.deletedAt),
              deleteReason: entry.deleteReason || '',
            })
          )
        : [{ ...createCareVisitEntry({ id: createStableEntryId('care-visit', 0) }), recordId: '' }],
    [initialCareVisitRecords]
  );
  const { state: careVisitEntries, notice: careVisitNotice, setState: setCareVisitEntries } = useRecordDraftState(
    draftStorageKeyPrefix ? `${draftStorageKeyPrefix}:care-visit` : null,
    initialCareVisitState
  );

  const updateCareVisitEntry = useCallback(
    (entryId: string, updater: (entry: CareVisitEntry) => CareVisitEntry) => {
      setCareVisitEntries((current) =>
        current.map((entry) => (entry.id === entryId ? updater(entry) : entry))
      );
    },
    [setCareVisitEntries]
  );

  const removeOrMarkDeletedCareVisitEntry = useCallback(
    (entryId: string) => {
      setCareVisitEntries((current) => {
        const targetEntry = current.find((entry) => entry.id === entryId);
        if (!targetEntry) return current;
        if (!targetEntry.visitedAt && !targetEntry.note.trim() && current.length > 1) {
          return current.filter((entry) => entry.id !== entryId);
        }
        return current.map((entry) =>
          entry.id === entryId ? { ...entry, deleted: true } : entry
        );
      });
    },
    [setCareVisitEntries]
  );

  function applyCareExample(entryId: string, example: string) {
    setCareVisitEntries((current) =>
      current.map((entry) =>
        entry.id !== entryId
          ? entry
          : {
              ...entry,
              note: entry.note.trim() ? `${entry.note.trim()}\n${example}` : example,
            }
      )
    );
  }

  return (
    <fieldset className="rounded-lg border border-cyan-200 bg-cyan-50/60 p-4">
      <div className="mb-3 flex items-center justify-between gap-2">
        <div>
          <legend className="text-sm font-medium text-cyan-900">關懷訪視紀錄</legend>
          <p className="text-xs text-cyan-800">可先點常用範例再補充內容；刪除此筆會保留稽核紀錄供超級管理者追蹤。</p>
        </div>
        <button
          type="button"
          onClick={() => setCareVisitEntries((current) => [...current, createCareVisitEntry()])}
          className="inline-flex items-center gap-1 rounded-lg border border-cyan-200 bg-white px-3 py-1.5 text-xs font-medium text-cyan-800 hover:bg-cyan-100"
        >
          <Plus className="h-3.5 w-3.5" />
          新增一筆
        </button>
      </div>

      <DraftNotice {...careVisitNotice} />
      <div className="space-y-3">
        {careVisitEntries.map((entry, index) => (
          <CareVisitCard
            key={entry.id}
            entry={entry}
            index={index}
            onVisitedAtChange={(value) =>
              updateCareVisitEntry(entry.id, (current) => ({ ...current, visitedAt: value }))
            }
            onApplyExample={(example) => applyCareExample(entry.id, example)}
            onNoteChange={(value) =>
              updateCareVisitEntry(entry.id, (current) => ({ ...current, note: value }))
            }
            onDelete={() => removeOrMarkDeletedCareVisitEntry(entry.id)}
            onCancelDelete={() =>
              updateCareVisitEntry(entry.id, (current) => ({
                ...current,
                deleted: false,
                deleteReason: '',
              }))
            }
            onDeleteReasonChange={(value) =>
              updateCareVisitEntry(entry.id, (current) => ({
                ...current,
                deleteReason: value,
              }))
            }
          />
        ))}
      </div>
    </fieldset>
  );
}

const CareVisitCard = memo(function CareVisitCard({
  entry,
  index,
  onVisitedAtChange,
  onApplyExample,
  onNoteChange,
  onDelete,
  onCancelDelete,
  onDeleteReasonChange,
}: {
  entry: CareVisitEntry;
  index: number;
  onVisitedAtChange: (value: string) => void;
  onApplyExample: (example: string) => void;
  onNoteChange: (value: string) => void;
  onDelete: () => void;
  onCancelDelete: () => void;
  onDeleteReasonChange: (value: string) => void;
}) {
  return (
    <div
      className={`rounded-lg border p-3 ${entry.deleted ? 'border-red-200 bg-red-50/70' : 'border-cyan-100 bg-white'}`}
    >
      <input type="hidden" name="careVisitId" value={entry.recordId} />
      <input type="hidden" name="careVisitBase" value={entry.base} />
      <input type="hidden" name="careVisitDeleted" value={entry.deleted ? '1' : ''} />
      {entry.deleted ? (
        <>
          <input type="hidden" name="careVisitDate" value={entry.visitedAt} />
          <input type="hidden" name="careVisitNote" value={entry.note} />
        </>
      ) : null}
      <div className="mb-2 flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-gray-500">
          第 {index + 1} 筆{entry.deleted ? '（已標記刪除）' : ''}
        </span>
        {entry.deleted ? (
          <button
            type="button"
            onClick={onCancelDelete}
            className="rounded-lg border border-red-200 bg-white px-3 py-1 text-xs font-medium text-red-700 hover:bg-red-50"
          >
            取消刪除
          </button>
        ) : (
          <button
            type="button"
            onClick={onDelete}
            className="inline-flex items-center gap-1 rounded-lg border border-red-200 px-3 py-1 text-xs font-medium text-red-600 hover:bg-red-50"
            aria-label={`刪除第 ${index + 1} 筆關懷訪視`}
          >
            <Trash2 className="h-3.5 w-3.5" />
            刪除此筆
          </button>
        )}
      </div>

      <fieldset disabled={entry.deleted} className={entry.deleted ? 'opacity-60' : ''}>
        <label className="block">
          <span className="mb-1 block text-sm font-medium text-gray-700">訪視日期</span>
          <input
            type="date"
            name="careVisitDate"
            value={entry.visitedAt}
            onChange={(event) => onVisitedAtChange(event.currentTarget.value)}
            className="w-full rounded-lg border border-gray-300 px-3 py-2"
          />
        </label>

        <div className="mt-3">
          <div className="mb-2 flex items-center gap-1 text-xs font-medium text-cyan-800">
            <Sparkles className="h-3.5 w-3.5" />
            常用關懷範例
          </div>
          <div className="flex flex-wrap gap-2">
            {CARE_VISIT_NOTE_EXAMPLES.map((example) => (
              <button
                key={example}
                type="button"
                onClick={() => onApplyExample(example)}
                className="rounded-full border border-cyan-200 bg-cyan-50 px-3 py-1 text-xs text-cyan-900 hover:bg-cyan-100"
              >
                {example}
              </button>
            ))}
          </div>
        </div>

        <label className="mt-3 block">
          <span className="mb-1 block text-sm font-medium text-gray-700">訪視內容</span>
          <textarea
            name="careVisitNote"
            value={entry.note}
            onChange={(event) => onNoteChange(event.currentTarget.value)}
            rows={4}
            placeholder="可直接使用範例，或自行補充本次關心與回覆情形。"
            className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
          />
        </label>
      </fieldset>
      {entry.deleted ? (
        <label className="mt-3 block rounded-lg border border-red-200 bg-white p-3">
          <span className="mb-1 block text-sm font-semibold text-red-700">刪除原因（必填）</span>
          <textarea
            name="careVisitDeleteReason"
            value={entry.deleteReason}
            onChange={(event) => onDeleteReasonChange(event.currentTarget.value)}
            required
            rows={2}
            maxLength={200}
            placeholder="請填寫刪除此筆關懷訪視的原因，供內控與復原審查。"
            className="w-full rounded-lg border border-red-200 px-3 py-2 text-sm"
          />
        </label>
      ) : (
        <input type="hidden" name="careVisitDeleteReason" value="" />
      )}
    </div>
  );
});

function SimpleScoreCard({
  index,
  recordIdName,
  recordIdValue,
  baseName,
  baseValue,
  deletedName,
  deleted,
  deleteReasonName,
  deleteReason,
  dateLabel,
  dateName,
  dateValue,
  scoreLabel,
  scoreName,
  scoreValue,
  noteName,
  noteValue,
  notePlaceholder,
  totalCount,
  tone,
  onDateChange,
  onScoreChange,
  onNoteChange,
  onDelete,
  onCancelDelete,
  onDeleteReasonChange,
  maxScore,
}: {
  index: number;
  recordIdName: string;
  recordIdValue: string;
  baseName: string;
  baseValue: string;
  deletedName: string;
  deleted: boolean;
  deleteReasonName: string;
  deleteReason: string;
  dateLabel: string;
  dateName: string;
  dateValue: string;
  scoreLabel: string;
  scoreName: string;
  scoreValue: string;
  noteName: string;
  noteValue: string;
  notePlaceholder: string;
  totalCount: number;
  tone: 'fuchsia' | 'orange';
  onDateChange: (value: string) => void;
  onScoreChange: (value: string) => void;
  onNoteChange: (value: string) => void;
  onDelete: () => void;
  onCancelDelete: () => void;
  onDeleteReasonChange: (value: string) => void;
  maxScore?: number;
}) {
  const toneClass = deleted
    ? 'border-red-200 bg-red-50/70'
    : tone === 'fuchsia'
      ? 'border-fuchsia-100 bg-white'
      : 'border-orange-100 bg-white';

  return (
    <div className={`rounded-lg border p-3 ${toneClass}`}>
      <input type="hidden" name={recordIdName} value={recordIdValue} />
      <input type="hidden" name={baseName} value={baseValue} />
      <input type="hidden" name={deletedName} value={deleted ? '1' : ''} />
      {deleted ? (
        <>
          <input type="hidden" name={dateName} value={dateValue} />
          <input type="hidden" name={scoreName} value={scoreValue} />
          <input type="hidden" name={noteName} value={noteValue} />
        </>
      ) : null}
      <div className="mb-2 flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-gray-500">第 {index + 1} 筆{deleted ? '（已標記刪除）' : ''}</span>
        {deleted ? (
          <button
            type="button"
            onClick={onCancelDelete}
            className="rounded-lg border border-red-200 bg-white px-3 py-1 text-xs font-medium text-red-700 hover:bg-red-50"
          >
            取消刪除
          </button>
        ) : totalCount > 1 ? (
          <button
            type="button"
            onClick={onDelete}
            className="inline-flex items-center gap-1 rounded-lg border border-red-200 px-3 py-1 text-xs font-medium text-red-600 hover:bg-red-50"
            aria-label={`刪除第 ${index + 1} 筆`}
          >
            <Trash2 className="h-3.5 w-3.5" />
            刪除此筆
          </button>
        ) : null}
      </div>

      <fieldset disabled={deleted} className={deleted ? 'opacity-60' : ''}>
        <div className="grid gap-3 md:grid-cols-[1fr_140px]">
          <label className="block">
            <span className="mb-1 block text-sm font-medium text-gray-700">{dateLabel}</span>
            <input
              type="date"
              name={dateName}
              value={dateValue}
              onChange={(event) => onDateChange(event.currentTarget.value)}
              className="w-full rounded-lg border border-gray-300 px-3 py-2"
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-sm font-medium text-gray-700">{scoreLabel}</span>
            <input
              type="number"
              name={scoreName}
              min={0}
              max={maxScore}
              step={1}
              value={scoreValue}
              onChange={(event) => onScoreChange(event.currentTarget.value)}
              className="w-full rounded-lg border border-gray-300 px-3 py-2"
            />
          </label>
        </div>

        <label className="mt-3 block">
          <span className="mb-1 block text-sm font-medium text-gray-700">備註</span>
          <textarea
            name={noteName}
            value={noteValue}
            onChange={(event) => onNoteChange(event.currentTarget.value)}
            rows={3}
            placeholder={notePlaceholder}
            className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
          />
        </label>
      </fieldset>

      {deleted ? (
        <label className="mt-3 block rounded-lg border border-red-200 bg-white p-3">
          <span className="mb-1 block text-sm font-semibold text-red-700">刪除原因（必填）</span>
          <textarea
            name={deleteReasonName}
            value={deleteReason}
            onChange={(event) => onDeleteReasonChange(event.currentTarget.value)}
            required
            rows={2}
            maxLength={200}
            placeholder="請填寫刪除此筆紀錄的原因，供內控與復原審查。"
            className="w-full rounded-lg border border-red-200 px-3 py-2 text-sm"
          />
        </label>
      ) : (
        <input type="hidden" name={deleteReasonName} value="" />
      )}
    </div>
  );
}
