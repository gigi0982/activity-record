'use client';

import Link from 'next/link';
import { type FormEvent, useActionState, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CalendarDays, ImagePlus, RotateCcw, Save, Trash2 } from 'lucide-react';
import { SubmitButton } from '@/components/SubmitButton';
import { compressImageToDataUrl } from '@/lib/client-image';
import { uploadActivityPhoto } from '@/lib/activity-photo-upload';
import { MAX_ACTIVITY_PHOTOS, parseActivityPhotos } from '@/lib/activity-photos';
import {
  type ActivityDraft as BaseActivityDraft,
  readActivityDraft as readDraft,
  resolveDraftPhotos,
  writeActivityDraft as writeDraft,
} from '@/lib/activity-draft';
import {
  type ActivityScheduleHint,
  findScheduleHintForActivity,
  getActivityPeriodFromTime,
  getWeekdayFromDateInput,
  weekdayLabel,
} from '@/lib/activity-schedule';

export interface Participant {
  elderId: string;
  focusScore?: number | null;
  interactionScore?: number | null;
  attentionScore?: number | null;
  level?: string | null;
  notes?: string | null;
}

interface Props {
  /** 預期內的失敗用回傳 errorMessage；更新成功回傳新的版本指紋。 */
  action: (formData: FormData) => Promise<void | { errorMessage?: string; version?: string }>;
  /** 編輯既有活動時的版本指紋，儲存時伺服器用它判斷這段期間有沒有人改過。 */
  version?: string;
  elders: { id: string; name: string }[];
  topicSuggestions?: string[];
  topicManageHref?: string;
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
  scheduleHints?: ActivityScheduleHint[];
  submitLabel: string;
  draftStorageKey?: string;
}

type ActivityFormState = {
  errorMessage: string | null;
  responseId: number;
  saved: boolean;
};

type ActivityDraft = BaseActivityDraft<Participant>;

export function ActivityForm({
  action,
  version,
  elders,
  topicSuggestions = [],
  topicManageHref,
  defaultDate,
  defaultValues = {},
  quickAttendance,
  scheduleHints,
  submitLabel,
  draftStorageKey,
}: Props) {
  const formRef = useRef<HTMLFormElement | null>(null);
  const hasUnsavedChangesRef = useRef(false);
  const isSubmittingRef = useRef(false);
  const handledResponseIdRef = useRef(0);
  const lastSubmittedDraftRef = useRef<ActivityDraft | null>(null);
  const didPersistControlledStateRef = useRef(false);
  const [initialDraft, setInitialDraft] = useState(() => readActivityDraft(draftStorageKey));
  // 草稿要沿用它填寫當時的版本，舊草稿才不會被當成基於最新資料。
  const baseVersionRef = useRef(initialDraft ? initialDraft.values.baseVersion ?? '' : version ?? '');
  const saveFailedRef = useRef(false);
  const [draftWarning, setDraftWarning] = useState<string | null>(null);
  const [participants, setParticipants] = useState<Participant[]>(
    initialDraft?.participants ?? defaultValues.participants ?? []
  );
  const initialActivityTime = initialDraft?.values.time ?? defaultValues.time ?? '上午';
  const initialSchedule = findScheduleHintForActivity({
    date: initialDraft?.values.date ?? defaultDate,
    time: initialActivityTime,
    schedules: scheduleHints ?? [],
  });
  const [activityDate, setActivityDate] = useState(initialDraft?.values.date ?? defaultDate);
  const [activityTime, setActivityTime] = useState(initialActivityTime);
  const [topic, setTopic] = useState(initialDraft?.values.topic ?? defaultValues.topic ?? initialSchedule?.topic ?? '');
  const [leader, setLeader] = useState(initialDraft?.values.leader ?? defaultValues.leader ?? initialSchedule?.leader ?? '');
  const [coLeader, setCoLeader] = useState(initialDraft?.values.coLeader ?? defaultValues.coLeader ?? '');
  const [recorder, setRecorder] = useState(initialDraft?.values.recorder ?? defaultValues.recorder ?? '');
  // 草稿若沒能暫存照片，要沿用活動已保存的照片，而不是當成使用者刪光了。
  const [photos, setPhotos] = useState<string[]>(() =>
    resolveDraftPhotos(initialDraft, parsePhotoList(defaultValues.photos))
  );
  const [manualPhotoText, setManualPhotoText] = useState('');
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [isProcessingPhotos, setIsProcessingPhotos] = useState(false);
  const [formState, formAction] = useActionState(
    async (prevState: ActivityFormState, formData: FormData): Promise<ActivityFormState> => {
      const failed = (errorMessage: string) => {
        saveFailedRef.current = true;
        return { errorMessage, responseId: prevState.responseId + 1, saved: false };
      };
      try {
        saveFailedRef.current = false;
        formData.set('baseVersion', baseVersionRef.current);
        const result = await action(formData);
        if (result && result.errorMessage) return failed(result.errorMessage);
        if (result && result.version) baseVersionRef.current = result.version;
        // 存成功後欄位改跟著最新資料，不再沿用載入時的草稿。
        setInitialDraft(null);
        return { errorMessage: null, responseId: prevState.responseId + 1, saved: true };
      } catch (error) {
        if (isNextNavigationError(error)) throw error;
        // 走到這裡的是網路中斷或系統錯誤，訊息是英文或在正式環境被遮蔽，不拿來顯示。
        return failed('儲存失敗，請確認網路連線或重新登入後再試。');
      }
    },
    { errorMessage: null, responseId: 0, saved: false }
  );

  useEffect(() => {
    hasUnsavedChangesRef.current = Boolean(initialDraft);
  }, [initialDraft]);

  useEffect(() => {
    // React 在 form action 結束後會重設表單；儲存失敗時擋下來，剛填的內容才不會從畫面消失。
    const form = formRef.current;
    const keepInputAfterFailure = (event: Event) => {
      if (saveFailedRef.current) event.preventDefault();
    };
    form?.addEventListener('reset', keepInputAfterFailure);
    return () => form?.removeEventListener('reset', keepInputAfterFailure);
  }, []);

  useEffect(() => {
    if (formState.responseId === 0 || handledResponseIdRef.current === formState.responseId) return;
    handledResponseIdRef.current = formState.responseId;
    isSubmittingRef.current = false;

    if (formState.errorMessage) {
      if (draftStorageKey && lastSubmittedDraftRef.current) {
        writeActivityDraft(draftStorageKey, lastSubmittedDraftRef.current, setDraftWarning);
      }
      hasUnsavedChangesRef.current = true;
      return;
    }

    if (formState.saved && draftStorageKey) {
      clearActivityDraft(draftStorageKey);
    }
    lastSubmittedDraftRef.current = null;
    hasUnsavedChangesRef.current = false;
  }, [draftStorageKey, formState.errorMessage, formState.responseId, formState.saved]);

  const persistDraft = useCallback(() => {
    if (!draftStorageKey || !formRef.current) return;
    const draft = buildActivityDraft(formRef.current, {
      activityDate,
      activityTime,
      topic,
      leader,
      coLeader,
      recorder,
      participants,
      photos,
      baseVersion: baseVersionRef.current,
    });
    writeActivityDraft(draftStorageKey, draft, setDraftWarning);
  }, [draftStorageKey, activityDate, activityTime, topic, leader, coLeader, recorder, participants, photos]);

  useEffect(() => {
    if (!draftStorageKey) return;
    if (!didPersistControlledStateRef.current) {
      didPersistControlledStateRef.current = true;
      return;
    }
    persistDraft();
    hasUnsavedChangesRef.current = true;
  }, [draftStorageKey, persistDraft]);

  useEffect(() => {
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      if (!hasUnsavedChangesRef.current || isSubmittingRef.current) return;
      event.preventDefault();
      event.returnValue = '';
    };
    const handleDocumentClick = (event: MouseEvent) => {
      if (!hasUnsavedChangesRef.current || isSubmittingRef.current) return;
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;

      const target = event.target;
      if (!(target instanceof Element)) return;

      const anchor = target.closest('a[href]');
      if (!(anchor instanceof HTMLAnchorElement)) return;
      if (anchor.target && anchor.target !== '_self') return;

      const nextUrl = new URL(anchor.href, window.location.href);
      const currentUrl = new URL(window.location.href);
      if (nextUrl.href === currentUrl.href) return;

      const shouldLeave = window.confirm('活動紀錄尚未儲存，確定要離開這個畫面嗎？草稿會保存在這台裝置。');
      if (!shouldLeave) {
        event.preventDefault();
        event.stopPropagation();
        return;
      }

      hasUnsavedChangesRef.current = false;
    };
    const handlePopState = () => {
      if (!hasUnsavedChangesRef.current || isSubmittingRef.current) return;

      const shouldLeave = window.confirm('活動紀錄尚未儲存，確定要離開這個畫面嗎？草稿會保存在這台裝置。');
      if (shouldLeave) {
        hasUnsavedChangesRef.current = false;
        return;
      }

      window.history.forward();
    };

    window.addEventListener('beforeunload', handleBeforeUnload);
    document.addEventListener('click', handleDocumentClick, true);
    window.addEventListener('popstate', handlePopState);
    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
      document.removeEventListener('click', handleDocumentClick, true);
      window.removeEventListener('popstate', handlePopState);
    };
  }, []);

  function handleFormChange() {
    hasUnsavedChangesRef.current = true;
    window.setTimeout(() => persistDraft(), 0);
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    if (draftStorageKey) {
      lastSubmittedDraftRef.current = buildActivityDraft(event.currentTarget, {
        activityDate,
        activityTime,
        topic,
        leader,
        coLeader,
        recorder,
        participants,
        photos,
        baseVersion: baseVersionRef.current,
      });
      clearActivityDraft(draftStorageKey);
    }
    isSubmittingRef.current = true;
    hasUnsavedChangesRef.current = false;
  }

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

  function applySchedule(hint: ActivityScheduleHint) {
    setTopic(hint.topic);
    setLeader(hint.leader ?? '');
    setActivityTime(hint.timeSlot);
  }

  function applyScheduleForDateTime(date: string, time: string) {
    const nextSchedule = findScheduleHintForActivity({ date, time, schedules: scheduleHints ?? [] });
    if (!nextSchedule) return;
    setTopic(nextSchedule.topic);
    setLeader(nextSchedule.leader ?? '');
  }

  function updateActivityDate(date: string) {
    setActivityDate(date);
    applyScheduleForDateTime(date, activityTime);
  }

  function updateActivityTime(time: string) {
    setActivityTime(time);
    applyScheduleForDateTime(activityDate, time);
  }

  function appendPhotos(nextEntries: string[]) {
    setPhotos((current) => {
      const merged = [...current, ...nextEntries.filter(Boolean)];
      const deduped = Array.from(new Set(merged));
      if (deduped.length > MAX_ACTIVITY_PHOTOS) {
        setPhotoError(`最多可放 ${MAX_ACTIVITY_PHOTOS} 張照片。`);
      } else {
        setPhotoError(null);
      }
      return deduped.slice(0, MAX_ACTIVITY_PHOTOS);
    });
  }

  async function handlePhotoFiles(event: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files || []);
    if (files.length === 0) return;
    const remaining = MAX_ACTIVITY_PHOTOS - photos.length;
    if (files.length > remaining) {
      setPhotoError(`目前還可加入 ${remaining} 張照片，請重新選擇。`);
      event.target.value = '';
      return;
    }

    setIsProcessingPhotos(true);
    setPhotoError(null);
    try {
      const nextEntries: string[] = [];
      let storageFallbackNotice = false;
      for (const file of files) {
        const dataUrl = await compressImageToDataUrl(file);
        // 優先存到 Supabase Storage，資料庫只留 URL；Storage 未設定時仍沿用內嵌 base64。
        const uploaded = await uploadActivityPhoto(dataUrl);
        if (uploaded.ok) {
          nextEntries.push(uploaded.url);
          continue;
        }
        if (uploaded.error !== 'storage-not-configured') throw new Error(uploaded.error);
        storageFallbackNotice = true;
        nextEntries.push(dataUrl);
      }
      appendPhotos(nextEntries);
      if (storageFallbackNotice) {
        setPhotoError('提醒：尚未設定照片儲存空間，照片暫時存在資料庫中。');
      }
    } catch (error) {
      setPhotoError(error instanceof Error ? error.message : '照片處理失敗，請換一張再試。');
    } finally {
      setIsProcessingPhotos(false);
      event.target.value = '';
    }
  }

  function addManualPhotoUrls() {
    try {
      const entries = parseActivityPhotos(manualPhotoText);
      if (entries.length === 0) {
        setPhotoError('請先貼上照片網址。');
        return;
      }
      if (entries.length > MAX_ACTIVITY_PHOTOS - photos.length) {
        setPhotoError(`目前還可加入 ${MAX_ACTIVITY_PHOTOS - photos.length} 張照片。`);
        return;
      }
      appendPhotos(entries);
      setManualPhotoText('');
    } catch (error) {
      setPhotoError(error instanceof Error ? error.message : '照片網址格式錯誤。');
    }
  }

  function removePhoto(index: number) {
    setPhotos((current) => current.filter((_, itemIndex) => itemIndex !== index));
    setPhotoError(null);
  }

  const selectedWeekday = getWeekdayFromDateInput(activityDate);
  const selectedWeekdayLabel = weekdayLabel(selectedWeekday);
  const selectedDateSchedules = useMemo(
    () => (scheduleHints ?? []).filter((schedule) => schedule.weekday === selectedWeekday),
    [scheduleHints, selectedWeekday]
  );
  const selectedAmSchedules = selectedDateSchedules.filter(
    (schedule) => getActivityPeriodFromTime(schedule.timeSlot) === 'am'
  );
  const selectedPmSchedules = selectedDateSchedules.filter(
    (schedule) => getActivityPeriodFromTime(schedule.timeSlot) === 'pm'
  );
  const matchedSchedule = findScheduleHintForActivity({
    date: activityDate,
    time: activityTime,
    schedules: scheduleHints ?? [],
  });

  const hasQuick =
    quickAttendance &&
    (quickAttendance.amElderIds.length > 0 || quickAttendance.pmElderIds.length > 0);

  const hasSchedule = selectedDateSchedules.length > 0;
  const hasTopicSuggestions = topicSuggestions.length > 0;
  const selectedTopicOption = hasTopicSuggestions && topicSuggestions.includes(topic) ? topic : '';

  return (
    <form ref={formRef} action={formAction} onChangeCapture={handleFormChange} onSubmit={handleSubmit} className="space-y-4">
      <input type="hidden" name="participantsJson" value={JSON.stringify(participants)} />
      <input type="hidden" name="photos" value={photos.join('\n')} />

      {draftStorageKey ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <div className="flex items-center gap-2">
            <Save className="h-4 w-4" />
            {initialDraft && version && initialDraft.values.baseVersion !== version
              ? '這台裝置的草稿是依較舊的內容填寫，直接儲存會被擋下；請記下要改的內容，再按「清除本機草稿」。'
              : initialDraft
                ? '已載入這台裝置上的活動草稿；編輯內容會持續自動暫存。'
                : '編輯中的活動紀錄會自動保存在這台裝置，避免跳出或重新整理後遺失。'}
          </div>
          <button
            type="button"
            onClick={() => {
              if (!window.confirm('要清除這份活動紀錄草稿，並重新載入最新資料嗎？')) return;
              clearActivityDraft(draftStorageKey);
              window.location.reload();
            }}
            className="inline-flex items-center gap-1 rounded-lg border border-amber-200 bg-white px-3 py-2 text-xs font-medium text-amber-800 hover:bg-amber-100"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            清除本機草稿
          </button>
        </div>
      ) : null}

      {draftWarning ? (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          {draftWarning}
        </div>
      ) : null}

      {formState.errorMessage ? (
        <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          ⚠️ {formState.errorMessage}
          <div className="mt-1 text-xs text-red-600">草稿已保留，修正後可再按一次儲存。</div>
        </div>
      ) : null}

      {formState.saved ? (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
          活動紀錄已儲存，本機草稿已清除。
        </div>
      ) : null}

      <nav
        aria-label="活動表單段落"
        className="sticky top-[62px] z-20 grid grid-cols-3 gap-1 rounded-xl border border-gray-200 bg-white/95 p-1.5 shadow-sm backdrop-blur"
      >
        {[
          ['#activity-basic', '基本資訊'],
          ['#activity-participants', '出席與評分'],
          ['#activity-photos', '活動照片'],
        ].map(([href, label]) => (
          <a
            key={href}
            href={href}
            className="inline-flex min-h-11 items-center justify-center rounded-lg px-2 py-2 text-center text-sm font-semibold text-gray-700 hover:bg-sky-50 hover:text-sky-700 focus-visible:ring-2 focus-visible:ring-sky-500/30"
          >
            {label}
          </a>
        ))}
      </nav>

      <div id="activity-basic" className="scroll-mt-28 border-b border-gray-100 pb-2">
        <h2 className="text-lg font-bold text-gray-900">基本資訊</h2>
        <p className="mt-1 text-sm text-gray-500">日期、主題、人員與活動內容。</p>
      </div>

      {/* Schedule hints banner */}
      {hasSchedule && (
        <div className="rounded-xl border border-sky-200 bg-sky-50 px-4 py-3">
          <div className="flex items-center gap-2 mb-2 text-sm font-semibold text-sky-700">
            <CalendarDays className="w-4 h-4" />
            {activityDate}（{selectedWeekdayLabel}）課表建議 — 依日期與時間自動帶入，也可點擊切換
          </div>
          {matchedSchedule ? (
            <p className="mb-2 text-xs text-sky-700">
              已自動帶入：{matchedSchedule.timeSlot}｜{matchedSchedule.topic}
              {matchedSchedule.leader ? `｜${matchedSchedule.leader}` : ''}
            </p>
          ) : null}
          <div className="flex flex-wrap gap-2">
            {selectedAmSchedules.map((s, i) => (
              <button
                key={`am-${s.timeSlot}-${i}`}
                type="button"
                onClick={() => applySchedule(s)}
                className="rounded-lg border border-sky-300 bg-white px-3 py-1.5 text-xs text-sky-800 hover:bg-sky-100 transition"
              >
                上午 {s.timeSlot}｜{s.topic}
                {s.leader ? `｜${s.leader}` : ''}
              </button>
            ))}
            {selectedPmSchedules.map((s, i) => (
              <button
                key={`pm-${s.timeSlot}-${i}`}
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

      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor="date" className="block text-sm font-medium text-gray-700 mb-1">
            日期 <span className="text-red-500">*</span>
          </label>
          <input
            id="date"
            type="date"
            name="date"
            value={activityDate}
            onChange={(event) => updateActivityDate(event.target.value)}
            required
            className="w-full rounded-lg border border-gray-300 px-3 py-2 focus:border-sky-500 focus-visible:ring-2 focus-visible:ring-sky-500/30"
          />
        </div>
        <div>
          <label htmlFor="time" className="block text-sm font-medium text-gray-700 mb-1">
            時間
          </label>
          <input
            id="time"
            name="time"
            value={activityTime}
            onChange={(event) => updateActivityTime(event.target.value)}
            placeholder="上午、下午或 09:30-11:30"
            autoComplete="off"
            className="w-full rounded-lg border border-gray-300 px-3 py-2 focus:border-sky-500 focus-visible:ring-2 focus-visible:ring-sky-500/30"
          />
          <div className="mt-2 flex gap-2">
            {['上午', '下午'].map((period) => (
              <button
                key={period}
                type="button"
                onClick={() => updateActivityTime(period)}
                className="rounded-lg border border-gray-200 bg-white px-3 py-1 text-xs font-medium text-gray-700 hover:bg-gray-50"
              >
                {period}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div>
        <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
          <label htmlFor="topic" className="block text-sm font-medium text-gray-700">
            活動主題 <span className="text-red-500">*</span>
          </label>
          {topicManageHref ? (
            <Link href={topicManageHref} className="text-xs font-medium text-sky-700 hover:text-sky-900">
              編輯活動主題庫
            </Link>
          ) : null}
        </div>
        <div className="space-y-2">
          <select
            value={selectedTopicOption}
            onChange={(e) => setTopic(e.target.value)}
            className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 focus:border-sky-500 focus-visible:ring-2 focus-visible:ring-sky-500/30"
            disabled={!hasTopicSuggestions}
          >
            <option value="">
              {hasTopicSuggestions
                ? topic
                  ? '從主題庫重新選擇'
                  : '請選擇活動主題'
                : '目前尚無主題，請先到活動主題庫新增'}
            </option>
            {topicSuggestions.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
          <input
            id="topic"
            name="topic"
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
            required
            autoComplete="off"
            className="w-full rounded-lg border border-gray-300 px-3 py-2 focus:border-sky-500 focus-visible:ring-2 focus-visible:ring-sky-500/30"
            placeholder={hasTopicSuggestions ? '可直接輸入自訂活動主題…' : '請輸入活動主題…'}
          />
          <p className="text-xs text-gray-500">
            下拉選單來自活動主題庫；若要讓新主題固定出現在選單，請點「編輯活動主題庫」新增。
          </p>
        </div>
      </div>

      <Field
        label="活動名稱（選填）"
        name="activityName"
        defaultValue={getDraftValue(initialDraft, 'activityName', defaultValues.activityName)}
      />

      <Field
        label="活動目的（以「、」分隔）"
        name="purposes"
        defaultValue={getDraftValue(initialDraft, 'purposes', defaultValues.purposes)}
        placeholder="認知訓練、人際互動、肢體活動"
      />

      <div className="grid gap-3 sm:grid-cols-3">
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
        <div>
          <label htmlFor="coLeader" className="block text-sm font-medium text-gray-700 mb-1">協助者</label>
          <input
            id="coLeader"
            name="coLeader"
            value={coLeader}
            onChange={(e) => setCoLeader(e.target.value)}
            className="w-full rounded-lg border border-gray-300 px-3 py-2 focus:border-sky-500 focus-visible:ring-2 focus-visible:ring-sky-500/30"
          />
        </div>
        <div>
          <label htmlFor="recorder" className="block text-sm font-medium text-gray-700 mb-1">記錄者</label>
          <input
            id="recorder"
            name="recorder"
            value={recorder}
            onChange={(e) => setRecorder(e.target.value)}
            className="w-full rounded-lg border border-gray-300 px-3 py-2 focus:border-sky-500 focus-visible:ring-2 focus-visible:ring-sky-500/30"
          />
        </div>
      </div>

      <Field label="所需材料" name="materials" defaultValue={getDraftValue(initialDraft, 'materials', defaultValues.materials)} />

      <div id="activity-participants" className="scroll-mt-28">
        <div className="mb-3 border-b border-gray-100 pb-2">
          <h2 className="text-lg font-bold text-gray-900">出席與評分</h2>
          <p className="mt-1 text-sm text-gray-500">勾選參與長者，再依需要填寫專注力、人際與注意力。</p>
        </div>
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

      <TextArea label="活動紀錄 / 備註" name="notes" defaultValue={getDraftValue(initialDraft, 'notes', defaultValues.notes)} />

      <div id="activity-photos" className="scroll-mt-28 rounded-xl border border-sky-200 bg-sky-50/60 p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-sm font-semibold text-sky-800">
          <span className="inline-flex items-center gap-2">
            <ImagePlus className="h-4 w-4" />
            活動照片（最多 {MAX_ACTIVITY_PHOTOS} 張）
          </span>
          <span className="rounded-full bg-white px-3 py-1 text-xs">已選 {photos.length} / {MAX_ACTIVITY_PHOTOS}</span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className={`inline-flex min-h-11 items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium text-white ${
            isProcessingPhotos || photos.length >= MAX_ACTIVITY_PHOTOS
              ? 'cursor-not-allowed bg-sky-300'
              : 'cursor-pointer bg-sky-600 hover:bg-sky-700'
          }`}>
            <ImagePlus className="h-4 w-4" />
            {isProcessingPhotos ? '處理照片中…' : '選擇照片'}
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp,image/heic,image/heif"
              multiple
              onChange={handlePhotoFiles}
              className="hidden"
              disabled={isProcessingPhotos || photos.length >= MAX_ACTIVITY_PHOTOS}
            />
          </label>
          <span className="text-xs text-sky-700">支援 JPG、PNG、WebP、HEIC；系統會自動壓縮後儲存。</span>
        </div>
        <p aria-live="polite" className="mt-2 text-xs text-sky-700">
          {isProcessingPhotos ? '正在逐張壓縮，完成前請勿送出表單。' : '單張原始照片上限 20MB，可一次選取剩餘張數。'}
        </p>

        <div className="mt-4 rounded-lg border border-sky-100 bg-white p-3">
          <label className="block text-sm font-medium text-gray-700 mb-1">照片網址（選填）</label>
          <textarea
            value={manualPhotoText}
            onChange={(event) => setManualPhotoText(event.currentTarget.value)}
            rows={2}
            placeholder="若照片已經有網址，可每行貼一張再按加入。"
            className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-sky-500 focus-visible:ring-2 focus-visible:ring-sky-500/30"
          />
          <button
            type="button"
            onClick={addManualPhotoUrls}
            className="mt-2 rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-xs font-medium text-sky-800 hover:bg-sky-100"
          >
            加入網址
          </button>
        </div>

        {photoError ? (
          <div role="alert" className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
            {photoError}
          </div>
        ) : null}

        {photos.length > 0 ? (
          <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {photos.map((photo, index) => (
              <div key={`${photo.slice(0, 24)}-${index}`} className="overflow-hidden rounded-xl border border-gray-200 bg-white">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={photo} alt={`活動照片 ${index + 1}`} className="h-36 w-full object-cover bg-gray-100" />
                <div className="flex items-center justify-between px-3 py-2">
                  <span className="text-xs text-gray-500">第 {index + 1} 張</span>
                  <button
                    type="button"
                    onClick={() => removePhoto(index)}
                    className="inline-flex min-h-11 min-w-11 items-center justify-center rounded p-1 text-red-500 hover:bg-red-50"
                    aria-label={`刪除第 ${index + 1} 張照片`}
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="mt-4 rounded-lg border border-dashed border-sky-200 bg-white px-4 py-6 text-center text-sm text-sky-700">
            尚未加入照片
          </div>
        )}
      </div>

        <SubmitButton
          pendingText="儲存中…"
          disabled={isProcessingPhotos}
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

function parsePhotoList(value?: string) {
  return String(value || '')
    .split('\n')
    .map((entry) => entry.trim())
    .filter(Boolean);
}

function getDraftValue(draft: ActivityDraft | null, name: string, fallback?: string) {
  return draft?.values[name] ?? fallback;
}

function readActivityDraft(storageKey?: string) {
  return readDraft<Participant>(typeof window === 'undefined' ? null : window.localStorage, storageKey);
}

function writeActivityDraft(
  storageKey: string,
  draft: ActivityDraft,
  setWarning?: (message: string | null) => void
) {
  if (typeof window === 'undefined') return;
  const result = writeDraft(window.localStorage, storageKey, draft);
  if (result === 'full') setWarning?.(null);
  else if (result === 'photos-omitted') setWarning?.('照片資料較大，本機草稿已先保留文字與長者出席資料；照片請盡早儲存。');
  else setWarning?.('這台裝置的暫存空間不足，請先儲存活動紀錄，避免資料遺失。');
}

function clearActivityDraft(storageKey: string) {
  if (typeof window === 'undefined') return;
  window.localStorage.removeItem(storageKey);
}

function buildActivityDraft(
  form: HTMLFormElement,
  overrides: {
    activityDate: string;
    activityTime: string;
    topic: string;
    leader: string;
    coLeader: string;
    recorder: string;
    participants: Participant[];
    photos: string[];
    baseVersion: string;
  }
) {
  const values: Record<string, string> = {};
  const formData = new FormData(form);
  formData.forEach((value, key) => {
    if (typeof value === 'string') values[key] = value;
  });

  values.date = overrides.activityDate;
  values.time = overrides.activityTime;
  values.topic = overrides.topic;
  values.leader = overrides.leader;
  values.coLeader = overrides.coLeader;
  values.recorder = overrides.recorder;
  values.participantsJson = JSON.stringify(overrides.participants);
  values.photos = overrides.photos.join('\n');
  values.baseVersion = overrides.baseVersion;

  return {
    version: 1,
    savedAt: Date.now(),
    values,
    participants: overrides.participants,
    photos: overrides.photos,
    photosOmitted: false,
  } satisfies ActivityDraft;
}


function isNextNavigationError(error: unknown) {
  if (!error || typeof error !== 'object') return false;
  const digest = 'digest' in error ? String(error.digest) : '';
  return digest.startsWith('NEXT_REDIRECT') || digest.startsWith('NEXT_NOT_FOUND');
}
