'use client';

import { useState } from 'react';
import { Plus, Sparkles, Trash2 } from 'lucide-react';
import {
  CARE_VISIT_NOTE_EXAMPLES,
  type CareVisitRecord,
  type SatisfactionSurveyRecord,
  type CaregiverBurdenScaleRecord,
} from '@/lib/elder-care';

type CareVisitEntry = {
  id: string;
  visitedAt: string;
  note: string;
};

type SatisfactionEntry = {
  id: string;
  surveyedAt: string;
  score: string;
  note: string;
};

type CaregiverBurdenEntry = {
  id: string;
  assessedAt: string;
  score: string;
  note: string;
};

function createCareVisitEntry(entry?: Partial<Omit<CareVisitEntry, 'id'>>): CareVisitEntry {
  return {
    id: crypto.randomUUID(),
    visitedAt: entry?.visitedAt || '',
    note: entry?.note || '',
  };
}

function createSatisfactionEntry(entry?: Partial<Omit<SatisfactionEntry, 'id'>>): SatisfactionEntry {
  return {
    id: crypto.randomUUID(),
    surveyedAt: entry?.surveyedAt || '',
    score: entry?.score || '',
    note: entry?.note || '',
  };
}

function createCaregiverBurdenEntry(
  entry?: Partial<Omit<CaregiverBurdenEntry, 'id'>>
): CaregiverBurdenEntry {
  return {
    id: crypto.randomUUID(),
    assessedAt: entry?.assessedAt || '',
    score: entry?.score || '',
    note: entry?.note || '',
  };
}

export function ElderCareFields({
  initialIsLivingAlone = false,
  initialSatisfactionSurveys = [],
  initialCaregiverBurdenScales = [],
  includeCareVisits = true,
}: {
  initialIsLivingAlone?: boolean;
  initialSatisfactionSurveys?: SatisfactionSurveyRecord[];
  initialCaregiverBurdenScales?: CaregiverBurdenScaleRecord[];
  includeCareVisits?: boolean;
}) {
  const [satisfactionEntries, setSatisfactionEntries] = useState<SatisfactionEntry[]>(
    initialSatisfactionSurveys.length > 0
      ? initialSatisfactionSurveys.map((entry) =>
          createSatisfactionEntry({
            surveyedAt: entry.surveyedAt,
            score: String(entry.score),
            note: entry.note,
          })
        )
      : [createSatisfactionEntry()]
  );
  const [caregiverBurdenEntries, setCaregiverBurdenEntries] = useState<CaregiverBurdenEntry[]>(
    initialCaregiverBurdenScales.length > 0
      ? initialCaregiverBurdenScales.map((entry) =>
          createCaregiverBurdenEntry({
            assessedAt: entry.assessedAt,
            score: String(entry.score),
            note: entry.note,
          })
        )
      : [createCaregiverBurdenEntry()]
  );

  return (
    <div className="space-y-4">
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

      {includeCareVisits ? <CareVisitFields initialCareVisitRecords={[]} /> : null}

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
        <div className="space-y-3">
          {satisfactionEntries.map((entry, index) => (
            <SimpleScoreCard
              key={entry.id}
              index={index}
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
                setSatisfactionEntries((current) => current.filter((_, itemIndex) => itemIndex !== index))
              }
              maxScore={5}
            />
          ))}
        </div>
      </fieldset>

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
        <div className="space-y-3">
          {caregiverBurdenEntries.map((entry, index) => (
            <SimpleScoreCard
              key={entry.id}
              index={index}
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
                setCaregiverBurdenEntries((current) => current.filter((_, itemIndex) => itemIndex !== index))
              }
            />
          ))}
        </div>
      </fieldset>
    </div>
  );
}

export function CareVisitFields({
  initialCareVisitRecords = [],
}: {
  initialCareVisitRecords?: CareVisitRecord[];
}) {
  const [careVisitEntries, setCareVisitEntries] = useState<CareVisitEntry[]>(
    initialCareVisitRecords.length > 0
      ? initialCareVisitRecords.map((entry) => createCareVisitEntry(entry))
      : [createCareVisitEntry()]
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
          <p className="text-xs text-cyan-800">可先點下列常用範例，再補充本次關心內容。</p>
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

      <div className="space-y-3">
        {careVisitEntries.map((entry, index) => (
          <div key={entry.id} className="rounded-lg border border-cyan-100 bg-white p-3">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-xs font-medium text-gray-500">第 {index + 1} 筆</span>
              {careVisitEntries.length > 1 ? (
                <button
                  type="button"
                  onClick={() =>
                    setCareVisitEntries((current) => current.filter((_, itemIndex) => itemIndex !== index))
                  }
                  className="rounded p-1 text-red-500 hover:bg-red-50"
                  aria-label={`刪除第 ${index + 1} 筆關懷訪視`}
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              ) : null}
            </div>

            <label className="block">
              <span className="mb-1 block text-sm font-medium text-gray-700">訪視日期</span>
              <input
                type="date"
                name="careVisitDate"
                value={entry.visitedAt}
                onChange={(event) =>
                  setCareVisitEntries((current) =>
                    current.map((item) =>
                      item.id === entry.id ? { ...item, visitedAt: event.currentTarget.value } : item
                    )
                  )
                }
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
                    onClick={() => applyCareExample(entry.id, example)}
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
                onChange={(event) =>
                  setCareVisitEntries((current) =>
                    current.map((item) =>
                      item.id === entry.id ? { ...item, note: event.currentTarget.value } : item
                    )
                  )
                }
                rows={4}
                placeholder="可直接使用範例，或自行補充本次關心與回覆情形。"
                className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
              />
            </label>
          </div>
        ))}
      </div>
    </fieldset>
  );
}

function SimpleScoreCard({
  index,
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
  maxScore,
}: {
  index: number;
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
  maxScore?: number;
}) {
  const toneClass =
    tone === 'fuchsia'
      ? 'border-fuchsia-100 bg-white'
      : 'border-orange-100 bg-white';

  return (
    <div className={`rounded-lg border p-3 ${toneClass}`}>
      <div className="mb-2 flex items-center justify-between">
        <span className="text-xs font-medium text-gray-500">第 {index + 1} 筆</span>
        {totalCount > 1 ? (
          <button
            type="button"
            onClick={onDelete}
            className="rounded p-1 text-red-500 hover:bg-red-50"
            aria-label={`刪除第 ${index + 1} 筆`}
          >
            <Trash2 className="h-4 w-4" />
          </button>
        ) : null}
      </div>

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
    </div>
  );
}
