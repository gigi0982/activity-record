'use client';

import { useMemo } from 'react';
import { createClientRecordId } from '@/lib/client-id';
import { Plus, Trash2 } from 'lucide-react';
import {
  CDR_ASSESSMENT_OPTIONS,
  type AdlAssessmentRecord,
  type CdrAssessmentRecord,
  type IadlAssessmentRecord,
  type SiteAssessmentRecord,
  formatSiteAssessmentText,
} from '@/lib/elder-assessment';
import { recordContent } from '@/lib/elder-care';
import { SITE_ASSESSMENT_OPTIONS } from '@/lib/elder-support';
import { useRecordDraftState } from './assessment-draft';
import { DraftNotice } from './DraftNotice';

type SelectHistoryEntry = {
  id: string;
  recordId: string;
  base: string;
  assessedAt: string;
  value: string;
  note: string;
  deleted: boolean;
  deleteReason: string;
};

type NumericHistoryEntry = {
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

function createSelectHistoryEntry(entry?: Partial<SelectHistoryEntry>): SelectHistoryEntry {
  const id = entry?.id || createClientRecordId();
  return {
    id,
    recordId: entry?.recordId || id,
    base: entry?.base || '',
    assessedAt: entry?.assessedAt || '',
    value: entry?.value || '',
    note: entry?.note || '',
    deleted: entry?.deleted || false,
    deleteReason: entry?.deleteReason || '',
  };
}

function createNumericHistoryEntry(entry?: Partial<NumericHistoryEntry>): NumericHistoryEntry {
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

function softDeleteSelectEntry(entry: SelectHistoryEntry, current: SelectHistoryEntry[]) {
  if (!entry.assessedAt && !entry.value && !entry.note.trim() && current.length > 1) {
    return current.filter((item) => item.id !== entry.id);
  }
  return current.map((item) => (item.id === entry.id ? { ...item, deleted: true } : item));
}

function softDeleteNumericEntry(entry: NumericHistoryEntry, current: NumericHistoryEntry[]) {
  if (!entry.assessedAt && !entry.score && !entry.note.trim() && current.length > 1) {
    return current.filter((item) => item.id !== entry.id);
  }
  return current.map((item) => (item.id === entry.id ? { ...item, deleted: true } : item));
}

export function ElderAssessmentHistoryFields({
  initialCdrAssessments = [],
  initialSiteAssessments = [],
  initialAdlAssessments = [],
  initialIadlAssessments = [],
  legacyCdrLevel,
  legacySiteAssessment,
  draftStorageKeyPrefix,
}: {
  initialCdrAssessments?: CdrAssessmentRecord[];
  initialSiteAssessments?: SiteAssessmentRecord[];
  initialAdlAssessments?: AdlAssessmentRecord[];
  initialIadlAssessments?: IadlAssessmentRecord[];
  legacyCdrLevel?: string | null;
  legacySiteAssessment?: string | null;
  draftStorageKeyPrefix?: string;
}) {
  const initialCdrState = useMemo(
    () =>
      initialCdrAssessments.length > 0
        ? initialCdrAssessments.map((entry, index) =>
            createSelectHistoryEntry({
              id: createStableEntryId('cdr', index),
              recordId: entry.id,
              base: recordContent(entry.assessedAt, entry.level, entry.note, Boolean(entry.deletedAt)),
              assessedAt: entry.assessedAt,
              value: entry.level,
              note: entry.note,
              deleted: Boolean(entry.deletedAt),
              deleteReason: entry.deleteReason || '',
            })
          )
        : [{ ...createSelectHistoryEntry({ id: createStableEntryId('cdr', 0) }), recordId: '' }],
    [initialCdrAssessments]
  );
  const initialSiteState = useMemo(
    () =>
      initialSiteAssessments.length > 0
        ? initialSiteAssessments.map((entry, index) =>
            createSelectHistoryEntry({
              id: createStableEntryId('site', index),
              recordId: entry.id,
              base: recordContent(entry.assessedAt, entry.grade, entry.note, Boolean(entry.deletedAt)),
              assessedAt: entry.assessedAt,
              value: entry.grade,
              note: entry.note,
              deleted: Boolean(entry.deletedAt),
              deleteReason: entry.deleteReason || '',
            })
          )
        : [{ ...createSelectHistoryEntry({ id: createStableEntryId('site', 0) }), recordId: '' }],
    [initialSiteAssessments]
  );
  const initialAdlState = useMemo(
    () =>
      initialAdlAssessments.length > 0
        ? initialAdlAssessments.map((entry, index) =>
            createNumericHistoryEntry({
              id: createStableEntryId('adl', index),
              recordId: entry.id,
              base: recordContent(entry.assessedAt, entry.score, entry.note, Boolean(entry.deletedAt)),
              assessedAt: entry.assessedAt,
              score: String(entry.score),
              note: entry.note,
              deleted: Boolean(entry.deletedAt),
              deleteReason: entry.deleteReason || '',
            })
          )
        : [{ ...createNumericHistoryEntry({ id: createStableEntryId('adl', 0) }), recordId: '' }],
    [initialAdlAssessments]
  );
  const initialIadlState = useMemo(
    () =>
      initialIadlAssessments.length > 0
        ? initialIadlAssessments.map((entry, index) =>
            createNumericHistoryEntry({
              id: createStableEntryId('iadl', index),
              recordId: entry.id,
              base: recordContent(entry.assessedAt, entry.score, entry.note, Boolean(entry.deletedAt)),
              assessedAt: entry.assessedAt,
              score: String(entry.score),
              note: entry.note,
              deleted: Boolean(entry.deletedAt),
              deleteReason: entry.deleteReason || '',
            })
          )
        : [{ ...createNumericHistoryEntry({ id: createStableEntryId('iadl', 0) }), recordId: '' }],
    [initialIadlAssessments]
  );
  const { state: cdrEntries, notice: cdrNotice, setState: setCdrEntries } = useRecordDraftState(
    draftStorageKeyPrefix ? `${draftStorageKeyPrefix}:cdr` : null,
    initialCdrState
  );
  const { state: siteEntries, notice: siteNotice, setState: setSiteEntries } = useRecordDraftState(
    draftStorageKeyPrefix ? `${draftStorageKeyPrefix}:site` : null,
    initialSiteState
  );
  const { state: adlEntries, notice: adlNotice, setState: setAdlEntries } = useRecordDraftState(
    draftStorageKeyPrefix ? `${draftStorageKeyPrefix}:adl` : null,
    initialAdlState
  );
  const { state: iadlEntries, notice: iadlNotice, setState: setIadlEntries } = useRecordDraftState(
    draftStorageKeyPrefix ? `${draftStorageKeyPrefix}:iadl` : null,
    initialIadlState
  );

  return (
    <div className="space-y-4">
      <fieldset className="rounded-2xl border border-sky-200 bg-sky-50/60 p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <legend className="text-lg font-semibold text-sky-900">CDR 評估歷程</legend>
            <p className="mt-1 text-base text-sky-800">請依評估日期新增 CDR 等級，系統會自動以最新一筆作為目前值。</p>
          </div>
          <button
            type="button"
            onClick={() => setCdrEntries((current) => [...current, createSelectHistoryEntry()])}
            className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-sky-200 bg-white px-4 py-2 text-base font-semibold text-sky-800 hover:bg-sky-100"
          >
            <Plus className="h-4 w-4" />
            新增一筆
          </button>
        </div>
        {legacyCdrLevel && initialCdrAssessments.length === 0 ? (
          <div className="mb-4 rounded-xl border border-dashed border-sky-300 bg-white px-4 py-3 text-base text-sky-800">
            目前舊資料 CDR 為 <strong>{legacyCdrLevel}</strong>，尚未補評估日期；新增歷程後會改用最新一筆。
          </div>
        ) : null}
        <DraftNotice {...cdrNotice} />
        <div className="space-y-3">
          {cdrEntries.map((entry, index) => (
            <SelectHistoryCard
              key={entry.id}
              index={index}
              totalCount={cdrEntries.length}
              tone="sky"
              recordIdName="cdrAssessmentId"
              recordIdValue={entry.recordId}
              baseName="cdrAssessmentBase"
              baseValue={entry.base}
              deletedName="cdrAssessmentDeleted"
              deleted={entry.deleted}
              deleteReasonName="cdrAssessmentDeleteReason"
              deleteReason={entry.deleteReason}
              dateName="cdrAssessmentDate"
              dateValue={entry.assessedAt}
              selectName="cdrAssessmentLevel"
              selectValue={entry.value}
              selectLabel="CDR 等級"
              noteName="cdrAssessmentNote"
              noteValue={entry.note}
              notePlaceholder="例如：評估後記憶與判斷能力下降，建議持續追蹤。"
              options={CDR_ASSESSMENT_OPTIONS.map((value) => ({ value, label: value }))}
              onDateChange={(value) =>
                setCdrEntries((current) =>
                  current.map((item) => (item.id === entry.id ? { ...item, assessedAt: value } : item))
                )
              }
              onSelectChange={(value) =>
                setCdrEntries((current) =>
                  current.map((item) => (item.id === entry.id ? { ...item, value } : item))
                )
              }
              onNoteChange={(value) =>
                setCdrEntries((current) =>
                  current.map((item) => (item.id === entry.id ? { ...item, note: value } : item))
                )
              }
              onDelete={() => setCdrEntries((current) => softDeleteSelectEntry(entry, current))}
              onCancelDelete={() =>
                setCdrEntries((current) =>
                  current.map((item) => (item.id === entry.id ? { ...item, deleted: false, deleteReason: '' } : item))
                )
              }
              onDeleteReasonChange={(value) =>
                setCdrEntries((current) =>
                  current.map((item) => (item.id === entry.id ? { ...item, deleteReason: value } : item))
                )
              }
            />
          ))}
        </div>
      </fieldset>

      <fieldset className="rounded-2xl border border-violet-200 bg-violet-50/60 p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <legend className="text-lg font-semibold text-violet-900">據點評估歷程</legend>
            <p className="mt-1 text-base text-violet-800">A 功能最佳，B 次之，C 需要較多支持。</p>
          </div>
          <button
            type="button"
            onClick={() => setSiteEntries((current) => [...current, createSelectHistoryEntry()])}
            className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-violet-200 bg-white px-4 py-2 text-base font-semibold text-violet-800 hover:bg-violet-100"
          >
            <Plus className="h-4 w-4" />
            新增一筆
          </button>
        </div>
        {legacySiteAssessment && initialSiteAssessments.length === 0 ? (
          <div className="mb-4 rounded-xl border border-dashed border-violet-300 bg-white px-4 py-3 text-base text-violet-800">
            目前舊資料據點評估為 <strong>{formatSiteAssessmentText(legacySiteAssessment)}</strong>，尚未補評估日期；新增歷程後會改用最新一筆。
          </div>
        ) : null}
        <DraftNotice {...siteNotice} />
        <div className="space-y-3">
          {siteEntries.map((entry, index) => (
            <SelectHistoryCard
              key={entry.id}
              index={index}
              totalCount={siteEntries.length}
              tone="violet"
              recordIdName="siteAssessmentId"
              recordIdValue={entry.recordId}
              baseName="siteAssessmentBase"
              baseValue={entry.base}
              deletedName="siteAssessmentDeleted"
              deleted={entry.deleted}
              deleteReasonName="siteAssessmentDeleteReason"
              deleteReason={entry.deleteReason}
              dateName="siteAssessmentDate"
              dateValue={entry.assessedAt}
              selectName="siteAssessmentGrade"
              selectValue={entry.value}
              selectLabel="據點評估"
              noteName="siteAssessmentNote"
              noteValue={entry.note}
              notePlaceholder="例如：團體參與度佳，仍需口語提示協助。"
              options={SITE_ASSESSMENT_OPTIONS.map((option) => ({
                value: option.value,
                label: `${option.label}｜${option.description}`,
              }))}
              onDateChange={(value) =>
                setSiteEntries((current) =>
                  current.map((item) => (item.id === entry.id ? { ...item, assessedAt: value } : item))
                )
              }
              onSelectChange={(value) =>
                setSiteEntries((current) =>
                  current.map((item) => (item.id === entry.id ? { ...item, value } : item))
                )
              }
              onNoteChange={(value) =>
                setSiteEntries((current) =>
                  current.map((item) => (item.id === entry.id ? { ...item, note: value } : item))
                )
              }
              onDelete={() => setSiteEntries((current) => softDeleteSelectEntry(entry, current))}
              onCancelDelete={() =>
                setSiteEntries((current) =>
                  current.map((item) => (item.id === entry.id ? { ...item, deleted: false, deleteReason: '' } : item))
                )
              }
              onDeleteReasonChange={(value) =>
                setSiteEntries((current) =>
                  current.map((item) => (item.id === entry.id ? { ...item, deleteReason: value } : item))
                )
              }
            />
          ))}
        </div>
      </fieldset>

      <div className="grid gap-4 xl:grid-cols-2">
        <fieldset className="rounded-2xl border border-emerald-200 bg-emerald-50/60 p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <legend className="text-lg font-semibold text-emerald-900">ADL 評估歷程</legend>
              <p className="mt-1 text-base text-emerald-800">填寫 ADL 分數與評估日期，可追蹤日常生活功能變化。</p>
            </div>
            <button
              type="button"
              onClick={() => setAdlEntries((current) => [...current, createNumericHistoryEntry()])}
              className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-emerald-200 bg-white px-4 py-2 text-base font-semibold text-emerald-800 hover:bg-emerald-100"
            >
              <Plus className="h-4 w-4" />
              新增一筆
            </button>
          </div>
          <DraftNotice {...adlNotice} />
          <div className="space-y-3">
            {adlEntries.map((entry, index) => (
              <NumericHistoryCard
                key={entry.id}
                index={index}
                totalCount={adlEntries.length}
                tone="emerald"
                recordIdName="adlAssessmentId"
                recordIdValue={entry.recordId}
                baseName="adlAssessmentBase"
                baseValue={entry.base}
                deletedName="adlAssessmentDeleted"
                deleted={entry.deleted}
                deleteReasonName="adlAssessmentDeleteReason"
                deleteReason={entry.deleteReason}
                dateName="adlAssessmentDate"
                dateValue={entry.assessedAt}
                scoreName="adlAssessmentScore"
                scoreLabel="ADL 分數"
                scoreValue={entry.score}
                noteName="adlAssessmentNote"
                noteValue={entry.note}
                notePlaceholder="例如：需部分協助沐浴與穿衣。"
                onDateChange={(value) =>
                  setAdlEntries((current) =>
                    current.map((item) => (item.id === entry.id ? { ...item, assessedAt: value } : item))
                  )
                }
                onScoreChange={(value) =>
                  setAdlEntries((current) =>
                    current.map((item) => (item.id === entry.id ? { ...item, score: value } : item))
                  )
                }
                onNoteChange={(value) =>
                  setAdlEntries((current) =>
                    current.map((item) => (item.id === entry.id ? { ...item, note: value } : item))
                  )
                }
                onDelete={() => setAdlEntries((current) => softDeleteNumericEntry(entry, current))}
                onCancelDelete={() =>
                  setAdlEntries((current) =>
                    current.map((item) => (item.id === entry.id ? { ...item, deleted: false, deleteReason: '' } : item))
                  )
                }
                onDeleteReasonChange={(value) =>
                  setAdlEntries((current) =>
                    current.map((item) => (item.id === entry.id ? { ...item, deleteReason: value } : item))
                  )
                }
              />
            ))}
          </div>
        </fieldset>

        <fieldset className="rounded-2xl border border-amber-200 bg-amber-50/60 p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <legend className="text-lg font-semibold text-amber-900">IADL 評估歷程</legend>
              <p className="mt-1 text-base text-amber-800">填寫 IADL 分數與評估日期，可追蹤工具性日常生活功能。</p>
            </div>
            <button
              type="button"
              onClick={() => setIadlEntries((current) => [...current, createNumericHistoryEntry()])}
              className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-amber-200 bg-white px-4 py-2 text-base font-semibold text-amber-800 hover:bg-amber-100"
            >
              <Plus className="h-4 w-4" />
              新增一筆
            </button>
          </div>
          <DraftNotice {...iadlNotice} />
          <div className="space-y-3">
            {iadlEntries.map((entry, index) => (
              <NumericHistoryCard
                key={entry.id}
                index={index}
                totalCount={iadlEntries.length}
                tone="amber"
                recordIdName="iadlAssessmentId"
                recordIdValue={entry.recordId}
                baseName="iadlAssessmentBase"
                baseValue={entry.base}
                deletedName="iadlAssessmentDeleted"
                deleted={entry.deleted}
                deleteReasonName="iadlAssessmentDeleteReason"
                deleteReason={entry.deleteReason}
                dateName="iadlAssessmentDate"
                dateValue={entry.assessedAt}
                scoreName="iadlAssessmentScore"
                scoreLabel="IADL 分數"
                scoreValue={entry.score}
                noteName="iadlAssessmentNote"
                noteValue={entry.note}
                notePlaceholder="例如：金錢與交通安排需家屬協助。"
                onDateChange={(value) =>
                  setIadlEntries((current) =>
                    current.map((item) => (item.id === entry.id ? { ...item, assessedAt: value } : item))
                  )
                }
                onScoreChange={(value) =>
                  setIadlEntries((current) =>
                    current.map((item) => (item.id === entry.id ? { ...item, score: value } : item))
                  )
                }
                onNoteChange={(value) =>
                  setIadlEntries((current) =>
                    current.map((item) => (item.id === entry.id ? { ...item, note: value } : item))
                  )
                }
                onDelete={() => setIadlEntries((current) => softDeleteNumericEntry(entry, current))}
                onCancelDelete={() =>
                  setIadlEntries((current) =>
                    current.map((item) => (item.id === entry.id ? { ...item, deleted: false, deleteReason: '' } : item))
                  )
                }
                onDeleteReasonChange={(value) =>
                  setIadlEntries((current) =>
                    current.map((item) => (item.id === entry.id ? { ...item, deleteReason: value } : item))
                  )
                }
              />
            ))}
          </div>
        </fieldset>
      </div>
    </div>
  );
}

function SelectHistoryCard({
  index,
  totalCount,
  tone,
  recordIdName,
  recordIdValue,
  baseName,
  baseValue,
  deletedName,
  deleted,
  deleteReasonName,
  deleteReason,
  dateName,
  dateValue,
  selectName,
  selectValue,
  selectLabel,
  noteName,
  noteValue,
  notePlaceholder,
  options,
  onDateChange,
  onSelectChange,
  onNoteChange,
  onDelete,
  onCancelDelete,
  onDeleteReasonChange,
}: {
  index: number;
  totalCount: number;
  tone: 'sky' | 'violet';
  recordIdName: string;
  recordIdValue: string;
  baseName: string;
  baseValue: string;
  deletedName: string;
  deleted: boolean;
  deleteReasonName: string;
  deleteReason: string;
  dateName: string;
  dateValue: string;
  selectName: string;
  selectValue: string;
  selectLabel: string;
  noteName: string;
  noteValue: string;
  notePlaceholder: string;
  options: Array<{ value: string; label: string }>;
  onDateChange: (value: string) => void;
  onSelectChange: (value: string) => void;
  onNoteChange: (value: string) => void;
  onDelete: () => void;
  onCancelDelete: () => void;
  onDeleteReasonChange: (value: string) => void;
}) {
  const toneClass = deleted
    ? 'border-red-200 bg-red-50/70'
    : tone === 'sky'
      ? 'border-sky-100 bg-white'
      : 'border-violet-100 bg-white';

  return (
    <div className={`rounded-2xl border p-4 ${toneClass}`}>
      <input type="hidden" name={recordIdName} value={recordIdValue} />
      <input type="hidden" name={baseName} value={baseValue} />
      <input type="hidden" name={deletedName} value={deleted ? '1' : ''} />
      {deleted ? (
        <>
          <input type="hidden" name={dateName} value={dateValue} />
          <input type="hidden" name={selectName} value={selectValue} />
          <input type="hidden" name={noteName} value={noteValue} />
        </>
      ) : null}
      <div className="mb-3 flex items-center justify-between">
        <span className="text-base font-semibold text-gray-600">第 {index + 1} 筆{deleted ? '（已標記刪除）' : ''}</span>
        {deleted ? (
          <button
            type="button"
            onClick={onCancelDelete}
            className="rounded-lg border border-red-200 bg-white px-3 py-1 text-sm font-medium text-red-700 hover:bg-red-50"
          >
            取消刪除
          </button>
        ) : totalCount > 1 ? (
          <button
            type="button"
            onClick={onDelete}
            className="inline-flex min-h-10 items-center gap-1 rounded-lg border border-red-200 px-3 py-1 text-sm font-medium text-red-600 hover:bg-red-50"
            aria-label={`刪除第 ${index + 1} 筆`}
          >
            <Trash2 className="h-4 w-4" />
            刪除此筆
          </button>
        ) : null}
      </div>
      <fieldset disabled={deleted} className={deleted ? 'opacity-60' : ''}>
        <div className="grid gap-3 md:grid-cols-[1fr_200px]">
          <label className="block">
            <span className="mb-2 block text-base font-semibold text-gray-700">評估日期</span>
            <input
              type="date"
              name={dateName}
              value={dateValue}
              onChange={(event) => onDateChange(event.currentTarget.value)}
              className="min-h-11 w-full rounded-xl border border-gray-300 px-3 py-2 text-base"
            />
          </label>
          <label className="block">
            <span className="mb-2 block text-base font-semibold text-gray-700">{selectLabel}</span>
            <select
              name={selectName}
              value={selectValue}
              onChange={(event) => onSelectChange(event.currentTarget.value)}
              className="min-h-11 w-full rounded-xl border border-gray-300 px-3 py-2 text-base"
            >
              <option value="">請選擇</option>
              {/* 舊資料的等級不在選單內時也要列出來，否則畫面會變成「請選擇」。 */}
              {selectValue && !options.some((option) => option.value === selectValue) ? (
                <option value={selectValue}>{selectValue}（舊資料）</option>
              ) : null}
              {options.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
        </div>
        <label className="mt-4 block">
          <span className="mb-2 block text-base font-semibold text-gray-700">備註</span>
          <textarea
            name={noteName}
            value={noteValue}
            onChange={(event) => onNoteChange(event.currentTarget.value)}
            rows={3}
            placeholder={notePlaceholder}
            className="min-h-24 w-full rounded-xl border border-gray-300 px-3 py-2 text-base"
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

function NumericHistoryCard({
  index,
  totalCount,
  tone,
  recordIdName,
  recordIdValue,
  baseName,
  baseValue,
  deletedName,
  deleted,
  deleteReasonName,
  deleteReason,
  dateName,
  dateValue,
  scoreName,
  scoreLabel,
  scoreValue,
  noteName,
  noteValue,
  notePlaceholder,
  onDateChange,
  onScoreChange,
  onNoteChange,
  onDelete,
  onCancelDelete,
  onDeleteReasonChange,
}: {
  index: number;
  totalCount: number;
  tone: 'emerald' | 'amber';
  recordIdName: string;
  recordIdValue: string;
  baseName: string;
  baseValue: string;
  deletedName: string;
  deleted: boolean;
  deleteReasonName: string;
  deleteReason: string;
  dateName: string;
  dateValue: string;
  scoreName: string;
  scoreLabel: string;
  scoreValue: string;
  noteName: string;
  noteValue: string;
  notePlaceholder: string;
  onDateChange: (value: string) => void;
  onScoreChange: (value: string) => void;
  onNoteChange: (value: string) => void;
  onDelete: () => void;
  onCancelDelete: () => void;
  onDeleteReasonChange: (value: string) => void;
}) {
  const toneClass = deleted
    ? 'border-red-200 bg-red-50/70'
    : tone === 'emerald'
      ? 'border-emerald-100 bg-white'
      : 'border-amber-100 bg-white';

  return (
    <div className={`rounded-2xl border p-4 ${toneClass}`}>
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
      <div className="mb-3 flex items-center justify-between">
        <span className="text-base font-semibold text-gray-600">第 {index + 1} 筆{deleted ? '（已標記刪除）' : ''}</span>
        {deleted ? (
          <button
            type="button"
            onClick={onCancelDelete}
            className="rounded-lg border border-red-200 bg-white px-3 py-1 text-sm font-medium text-red-700 hover:bg-red-50"
          >
            取消刪除
          </button>
        ) : totalCount > 1 ? (
          <button
            type="button"
            onClick={onDelete}
            className="inline-flex min-h-10 items-center gap-1 rounded-lg border border-red-200 px-3 py-1 text-sm font-medium text-red-600 hover:bg-red-50"
            aria-label={`刪除第 ${index + 1} 筆`}
          >
            <Trash2 className="h-4 w-4" />
            刪除此筆
          </button>
        ) : null}
      </div>
      <fieldset disabled={deleted} className={deleted ? 'opacity-60' : ''}>
        <div className="grid gap-3 md:grid-cols-[1fr_180px]">
          <label className="block">
            <span className="mb-2 block text-base font-semibold text-gray-700">評估日期</span>
            <input
              type="date"
              name={dateName}
              value={dateValue}
              onChange={(event) => onDateChange(event.currentTarget.value)}
              className="min-h-11 w-full rounded-xl border border-gray-300 px-3 py-2 text-base"
            />
          </label>
          <label className="block">
            <span className="mb-2 block text-base font-semibold text-gray-700">{scoreLabel}</span>
            <input
              type="number"
              name={scoreName}
              min={0}
              step={1}
              value={scoreValue}
              onChange={(event) => onScoreChange(event.currentTarget.value)}
              className="min-h-11 w-full rounded-xl border border-gray-300 px-3 py-2 text-base"
            />
          </label>
        </div>
        <label className="mt-4 block">
          <span className="mb-2 block text-base font-semibold text-gray-700">備註</span>
          <textarea
            name={noteName}
            value={noteValue}
            onChange={(event) => onNoteChange(event.currentTarget.value)}
            rows={3}
            placeholder={notePlaceholder}
            className="min-h-24 w-full rounded-xl border border-gray-300 px-3 py-2 text-base"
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
