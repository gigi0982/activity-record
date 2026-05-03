'use client';

import { useState } from 'react';
import { CalendarDays } from 'lucide-react';
import { SubmitButton } from '@/components/SubmitButton';

export interface Participant {
  elderId: string;
  focusScore?: number | null;
  interactionScore?: number | null;
  attentionScore?: number | null;
  level?: string | null;
  notes?: string | null;
}

interface ScheduleHint {
  timeSlot: string;
  topic: string;
  leader: string | null;
}

interface Props {
  action: (formData: FormData) => Promise<void>;
  elders: { id: string; name: string }[];
  topicSuggestions?: string[];
  defaultDate: string;
  defaultValues?: {
    time?: string;
    topic?: string;
    activityName?: string;
    purposes?: string;
    leader?: string;
    coLeader?: string;
    recorder?: string;
    materials?: string;
    notes?: string;
    photos?: string;
    participants?: Participant[];
  };
  quickAttendance?: { amElderIds: string[]; pmElderIds: string[] };
  scheduleHints?: { weekdayName: string; am: ScheduleHint[]; pm: ScheduleHint[] };
  submitLabel: string;
}

export function ActivityForm({
  action,
  elders,
  topicSuggestions = [],
  defaultDate,
  defaultValues = {},
  quickAttendance,
  scheduleHints,
  submitLabel,
}: Props) {
  const [participants, setParticipants] = useState<Participant[]>(
    defaultValues.participants || []
  );
  const [topic, setTopic] = useState(defaultValues.topic ?? '');
  const [leader, setLeader] = useState(defaultValues.leader ?? '');

  function toggleParticipant(elderId: string) {
    setParticipants((prev) => {
      if (prev.some((p) => p.elderId === elderId)) {
        return prev.filter((p) => p.elderId !== elderId);
      }
      return [...prev, { elderId }];
    });
  }

  function updateScore(elderId: string, key: keyof Participant, value: number | null) {
    setParticipants((prev) =>
      prev.map((p) => (p.elderId === elderId ? { ...p, [key]: value } : p))
    );
  }

  function applyAttendance(elderIds: string[]) {
    setParticipants(
      elderIds
        .filter((id) => elders.some((e) => e.id === id))
        .map((elderId) => participants.find((p) => p.elderId === elderId) ?? { elderId })
    );
  }

  function applySchedule(hint: ScheduleHint) {
    setTopic(hint.topic);
    setLeader(hint.leader ?? '');
  }

  const hasQuick =
    quickAttendance &&
    (quickAttendance.amElderIds.length > 0 || quickAttendance.pmElderIds.length > 0);

  const hasSchedule =
    scheduleHints && (scheduleHints.am.length > 0 || scheduleHints.pm.length > 0);

  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="participantsJson" value={JSON.stringify(participants)} />

      {/* Schedule hints banner */}
      {hasSchedule && (
        <div className="rounded-xl border border-sky-200 bg-sky-50 px-4 py-3">
          <div className="flex items-center gap-2 mb-2 text-sm font-semibold text-sky-700">
            <CalendarDays className="w-4 h-4" />
            今天（{scheduleHints!.weekdayName}）課表建議 — 點擊自動帶入
          </div>
          <div className="flex flex-wrap gap-2">
            {scheduleHints!.am.map((s, i) => (
              <button
                key={`am-${i}`}
                type="button"
                onClick={() => applySchedule(s)}
                className="rounded-lg border border-sky-300 bg-white px-3 py-1.5 text-xs text-sky-800 hover:bg-sky-100 transition"
              >
                上午 {s.timeSlot}｜{s.topic}
                {s.leader ? `｜${s.leader}` : ''}
              </button>
            ))}
            {scheduleHints!.pm.map((s, i) => (
              <button
                key={`pm-${i}`}
                type="button"
                onClick={() => applySchedule(s)}
                className="rounded-lg border border-indigo-300 bg-white px-3 py-1.5 text-xs text-indigo-800 hover:bg-indigo-50 transition"
              >
                下午 {s.timeSlot}｜{s.topic}
                {s.leader ? `｜${s.leader}` : ''}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="grid grid-cols-2 gap-3">
        <Field label="日期" name="date" type="date" defaultValue={defaultDate} required />
        <Field label="時間" name="time" placeholder="09:30-11:30" defaultValue={defaultValues.time} />
      </div>

      <div>
        <label htmlFor="topic" className="block text-sm font-medium text-gray-700 mb-1">
          活動主題 <span className="text-red-500">*</span>
        </label>
        <input
          id="topic"
          name="topic"
          list="topic-list"
          value={topic}
          onChange={(e) => setTopic(e.target.value)}
          required
          autoComplete="off"
          className="w-full rounded-lg border border-gray-300 px-3 py-2 focus:border-sky-500 focus-visible:ring-2 focus-visible:ring-sky-500/30"
          placeholder="請選擇或輸入活動主題…"
        />
        {topicSuggestions.length > 0 && (
          <datalist id="topic-list">
            {topicSuggestions.map((t) => (
              <option key={t} value={t} />
            ))}
          </datalist>
        )}
      </div>

      <Field
        label="活動名稱（選填）"
        name="activityName"
        defaultValue={defaultValues.activityName}
      />

      <Field
        label="活動目的（以「、」分隔）"
        name="purposes"
        defaultValue={defaultValues.purposes}
        placeholder="認知訓練、人際互動、肢體活動"
      />

      <div className="grid grid-cols-3 gap-3">
        <div>
          <label htmlFor="leader" className="block text-sm font-medium text-gray-700 mb-1">帶領者</label>
          <input
            id="leader"
            name="leader"
            value={leader}
            onChange={(e) => setLeader(e.target.value)}
            className="w-full rounded-lg border border-gray-300 px-3 py-2 focus:border-sky-500 focus-visible:ring-2 focus-visible:ring-sky-500/30"
          />
        </div>
        <Field label="協助者" name="coLeader" defaultValue={defaultValues.coLeader} />
        <Field label="記錄者" name="recorder" defaultValue={defaultValues.recorder} />
      </div>

      <Field label="所需材料" name="materials" defaultValue={defaultValues.materials} />

      <div>
        <div className="flex flex-wrap items-center gap-2 mb-1">
          <label className="text-sm font-medium text-gray-700">
            參與長者（{participants.length} 人）
          </label>
          {hasQuick && (
            <>
              {quickAttendance!.amElderIds.length > 0 && (
                <button
                  type="button"
                  onClick={() => applyAttendance(quickAttendance!.amElderIds)}
                  className="inline-flex items-center gap-1 rounded-full bg-green-100 px-3 py-0.5 text-xs font-semibold text-green-700 hover:bg-green-200 active:scale-95 transition-transform"
                >
                  ⚡ 帶入今日上午出席（{quickAttendance!.amElderIds.length} 人）
                </button>
              )}
              {quickAttendance!.pmElderIds.length > 0 && (
                <button
                  type="button"
                  onClick={() => applyAttendance(quickAttendance!.pmElderIds)}
                  className="inline-flex items-center gap-1 rounded-full bg-orange-100 px-3 py-0.5 text-xs font-semibold text-orange-700 hover:bg-orange-200 active:scale-95 transition-transform"
                >
                  ⚡ 帶入今日下午出席（{quickAttendance!.pmElderIds.length} 人）
                </button>
              )}
            </>
          )}
        </div>
        <div className="border border-gray-200 rounded-lg max-h-72 overflow-y-auto">
          {elders.length === 0 ? (
            <p className="p-4 text-sm text-gray-500 text-center">尚無長者，請先至「長者管理」建立</p>
          ) : (
            elders.map((elder) => {
              const p = participants.find((x) => x.elderId === elder.id);
              const checked = !!p;
              return (
                <div key={elder.id} className="border-b border-gray-100 last:border-0 p-3">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleParticipant(elder.id)}
                      className="w-4 h-4"
                    />
                    <span className="text-sm font-medium">{elder.name}</span>
                  </label>
                  {checked && (
                    <div className="mt-2 pl-6 grid grid-cols-3 gap-2">
                      <ScoreSelect
                        label="專注力"
                        value={p?.focusScore ?? null}
                        onChange={(v) => updateScore(elder.id, 'focusScore', v)}
                      />
                      <ScoreSelect
                        label="人際"
                        value={p?.interactionScore ?? null}
                        onChange={(v) => updateScore(elder.id, 'interactionScore', v)}
                      />
                      <ScoreSelect
                        label="注意力"
                        value={p?.attentionScore ?? null}
                        onChange={(v) => updateScore(elder.id, 'attentionScore', v)}
                      />
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>

      <TextArea label="活動紀錄 / 備註" name="notes" defaultValue={defaultValues.notes} />

      <TextArea
        label="照片 URL（每行一張，最多 4 張）"
        name="photos"
        defaultValue={defaultValues.photos}
        rows={4}
      />

        <SubmitButton
          pendingText="儲存中…"
          className="w-full rounded-lg bg-sky-600 py-3 font-semibold text-white hover:bg-sky-700 focus-visible:ring-2 focus-visible:ring-sky-500/40 disabled:opacity-60"
        >
          {submitLabel}
        </SubmitButton>
    </form>
  );
}

function Field({
  label,
  name,
  type = 'text',
  required,
  placeholder,
  defaultValue,
}: {
  label: string;
  name: string;
  type?: string;
  required?: boolean;
  placeholder?: string;
  defaultValue?: string;
}) {
  return (
    <div>
      <label htmlFor={name} className="block text-sm font-medium text-gray-700 mb-1">
        {label} {required && <span className="text-red-500">*</span>}
      </label>
      <input
        id={name}
        type={type}
        name={name}
        defaultValue={defaultValue}
        required={required}
        placeholder={placeholder}
        autoComplete="off"
        className="w-full rounded-lg border border-gray-300 px-3 py-2 focus:border-sky-500 focus-visible:ring-2 focus-visible:ring-sky-500/30"
      />
    </div>
  );
}

function TextArea({
  label,
  name,
  defaultValue,
  rows = 3,
}: {
  label: string;
  name: string;
  defaultValue?: string;
  rows?: number;
}) {
  return (
    <div>
      <label htmlFor={name} className="block text-sm font-medium text-gray-700 mb-1">
        {label}
      </label>
      <textarea
        id={name}
        name={name}
        defaultValue={defaultValue}
        rows={rows}
        className="w-full rounded-lg border border-gray-300 px-3 py-2 focus:border-sky-500 focus-visible:ring-2 focus-visible:ring-sky-500/30"
      />
    </div>
  );
}

function ScoreSelect({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number | null;
  onChange: (v: number | null) => void;
}) {
  return (
    <label className="block text-xs">
      <span className="text-gray-500">{label}</span>
      <select
        aria-label={label}
        value={value ?? ''}
        onChange={(e) => onChange(e.target.value ? Number(e.target.value) : null)}
        className="mt-0.5 w-full rounded border border-gray-300 bg-white px-2 py-1 text-sm text-gray-800 focus:border-sky-500 focus-visible:ring-2 focus-visible:ring-sky-500/30"
      >
        <option value="">-</option>
        {[1, 2, 3, 4, 5].map((n) => (
          <option key={n} value={n}>
            {n}
          </option>
        ))}
      </select>
    </label>
  );
}
