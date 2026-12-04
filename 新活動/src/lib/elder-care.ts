import { formatDateInput, parseDateInput, startOfUtcDay } from './date-utils';
import { todayTW, todayTWDate } from './utils';

export type SoftDeletedRecordFields = {
  id?: string;
  deletedAt?: string;
  deletedBy?: string;
  deletedByName?: string;
  deleteReason?: string;
};

export type CareVisitRecord = SoftDeletedRecordFields & {
  visitedAt: string;
  note: string;
};

export type SatisfactionSurveyRecord = SoftDeletedRecordFields & {
  surveyedAt: string;
  score: number;
  note: string;
};

export type CaregiverBurdenScaleRecord = SoftDeletedRecordFields & {
  assessedAt: string;
  score: number;
  note: string;
};

export type SoftDeleteNormalizeOptions = { includeDeleted?: boolean };

export const CARE_VISIT_NOTE_EXAMPLES = [
  '最近天氣變化大，至據點上課請多準備外套。',
  '提醒近期早晚溫差明顯，外出時請留意保暖與補充水分。',
  '鼓勵維持規律到點，若近期身體不適可先和據點聯繫調整安排。',
  '最近胃口較差時，建議少量多餐並留意是否有體力下降情形。',
  '若近日睡眠不穩或情緒起伏較大，請家屬多留意並與據點保持聯繫。',
  '提醒按時服藥並攜帶常用藥資訊，以利據點掌握照顧狀況。',
  '最近活動量較少，建議在家可做簡單伸展與步行，維持基本體力。',
  '如有回診或檢查安排，請提前告知據點，以便協助課程與接送調整。',
  '家中環境請持續留意地面濕滑與照明，避免跌倒風險。',
  '若近期與家人互動或照顧壓力增加，可主動向據點反映，共同討論協助方式。',
  '致電照顧者關心近期照顧情形，若夜間作息受影響，可再與據點討論支持方式。',
  '向照顧者確認長者最近食慾與飲水狀況，若明顯下降建議盡早回診評估。',
  '提醒照顧者留意長者是否有拒食、拒藥或情緒躁動情形，必要時請先通知據點。',
  '與照顧者確認本週回診與用藥是否順利，如需協助接送安排可提前告知。',
  '關心照顧者近期壓力與休息情形，若負擔較大可評估喘息服務或其他資源。',
  '提醒照顧者持續觀察長者是否有跌倒、走失或夜間頻繁起身情況，並加強居家安全。',
  '致電照顧者了解長者最近在家活動與互動狀況，鼓勵維持簡單日常活動與陪伴。',
  '提醒照顧者若長者近期有感冒、發燒或腸胃不適，請先讓據點掌握出席安排。',
  '與照顧者確認長者最近情緒與睡眠品質，若明顯改變可記錄後回診時提供醫師參考。',
  '關心照顧者接送與陪診安排是否順利，如有臨時困難可先與據點討論協助方式。',
] as const;

function asRecord(value: unknown) {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

function readSoftDeleteFields(record: Record<string, unknown>): SoftDeletedRecordFields {
  return {
    id: typeof record.id === 'string' ? record.id : undefined,
    deletedAt: typeof record.deletedAt === 'string' ? record.deletedAt : undefined,
    deletedBy: typeof record.deletedBy === 'string' ? record.deletedBy : undefined,
    deletedByName: typeof record.deletedByName === 'string' ? record.deletedByName : undefined,
    deleteReason: typeof record.deleteReason === 'string' ? record.deleteReason : undefined,
  };
}

/**
 * 早期存的紀錄沒有 id，表單送回時對不到原紀錄，每存一次就多一份，還可能讓兩筆共用同一個 id。
 * 讀取時依原始陣列位置補上固定且不重複的 id，下次儲存就會寫回資料庫。
 */
export function ensureRecordIds(items: unknown[]) {
  const explicit = new Set(items.map((item) => asRecord(item)?.id));
  const seen = new Set<string>();
  return items.map((item, index) => {
    const record = asRecord(item);
    if (!record) return item;
    let id = typeof record.id === 'string' ? record.id : '';
    if (!id || seen.has(id)) {
      id = `legacy-${index}`;
      while (explicit.has(id) || seen.has(id)) id += '~';
    }
    seen.add(id);
    return { ...record, id };
  });
}

/** 一列紀錄的內容指紋。表單開啟時隨每一列送回，儲存時用來分辨使用者改過沒有、別人改過沒有。 */
export function recordContent(date: string, score: string | number, note: string, deleted: boolean) {
  return JSON.stringify([date.trim(), String(score).trim(), note.replace(/\r\n?/g, '\n').trim(), deleted]);
}

/** 送回的日期：清空就是清空（交給必填檢查）；只有日期框顯示不出來的舊格式日期才沿用原值。 */
export function submittedDate(submitted: string | undefined, stored: string) {
  if (submitted === undefined) return stored;
  return submitted || (/^\d{4}-\d{2}-\d{2}$/.test(stored) ? '' : stored);
}

/**
 * 表單的一列要不要寫入。舊畫面沒改過的列一律不寫，別人後來的更正與刪除才不會被蓋掉；
 * 兩邊都改了同一筆就丟錯請使用者核對。已刪除的紀錄不能由表單改寫。
 */
export function shouldWriteRecord(
  rowLabel: string,
  row: {
    /** 開啟畫面時的內容；新增的列為空字串。 */
    opened: string;
    /** 畫面送回的內容。 */
    submitted: string;
    /** 準備寫入的內容。 */
    next: string;
  },
  stored: { content: string; deleted: boolean } | null
) {
  const current = stored?.content ?? '';
  if (row.submitted === row.opened || row.next === current) return false;
  if (row.opened !== current || stored?.deleted) {
    throw new Error(`${rowLabel}在你開啟畫面後已被其他人修改或刪除，為避免蓋掉對方的紀錄，這次沒有儲存。請記下要改的內容，重新整理頁面核對後再填。`);
  }
  return true;
}

function includeRecord(record: SoftDeletedRecordFields, options: SoftDeleteNormalizeOptions) {
  return !record.deletedAt || Boolean(options.includeDeleted);
}

export function normalizeCareVisitRecords(value: unknown, options: SoftDeleteNormalizeOptions = {}): CareVisitRecord[] {
  if (!Array.isArray(value)) return [];

  const rows = ensureRecordIds(value).flatMap((item) => {
    const record = asRecord(item);
    if (!record) return [];
    const softDeleteFields = readSoftDeleteFields(record);
    const visitedAt = typeof record.visitedAt === 'string' ? record.visitedAt : '';
    const note = typeof record.note === 'string' ? record.note : '';
    if (!visitedAt || !includeRecord(softDeleteFields, options)) return [];
    return [{ ...softDeleteFields, visitedAt, note }];
  });

  return [...rows].sort((a, b) => b.visitedAt.localeCompare(a.visitedAt));
}

export function normalizeSatisfactionSurveyRecords(value: unknown, options: SoftDeleteNormalizeOptions = {}): SatisfactionSurveyRecord[] {
  if (!Array.isArray(value)) return [];

  const rows = ensureRecordIds(value).flatMap((item) => {
    const record = asRecord(item);
    if (!record) return [];
    const softDeleteFields = readSoftDeleteFields(record);
    const surveyedAt = typeof record.surveyedAt === 'string' ? record.surveyedAt : '';
    const score = typeof record.score === 'number' ? record.score : null;
    const note = typeof record.note === 'string' ? record.note : '';
    if (!surveyedAt || score === null || !includeRecord(softDeleteFields, options)) return [];
    return [{ ...softDeleteFields, surveyedAt, score, note }];
  });

  return [...rows].sort((a, b) => b.surveyedAt.localeCompare(a.surveyedAt));
}

export function normalizeCaregiverBurdenScaleRecords(value: unknown, options: SoftDeleteNormalizeOptions = {}): CaregiverBurdenScaleRecord[] {
  if (!Array.isArray(value)) return [];

  const rows = ensureRecordIds(value).flatMap((item) => {
    const record = asRecord(item);
    if (!record) return [];
    const softDeleteFields = readSoftDeleteFields(record);
    const assessedAt = typeof record.assessedAt === 'string' ? record.assessedAt : '';
    const score = typeof record.score === 'number' ? record.score : null;
    const note = typeof record.note === 'string' ? record.note : '';
    if (!assessedAt || score === null || !includeRecord(softDeleteFields, options)) return [];
    return [{ ...softDeleteFields, assessedAt, score, note }];
  });

  return [...rows].sort((a, b) => b.assessedAt.localeCompare(a.assessedAt));
}

export type CaregiverBurdenEntry = {
  assessedAt: string;
  score: number;
  note: string;
  source: 'manual' | 'online';
};

export type OnlineCaregiverBurdenSurvey = {
  submittedAt: Date | null;
  totalScore: number | null;
  note?: string | null;
};

/**
 * 人工登錄（長者 JSON 欄位）與線上填寫（caregiver_burden_surveys）合併成同一條歷程，最新在前。
 * 線上以「提交日」（台灣時間）為評估日；同一天線上提交排在人工登錄前面（它是較晚產生的）。
 * 尚未提交或沒有分數的連結不算。據點評估頁、量表頁與提醒都用這個，避免各自只讀一邊。
 */
export function mergeCaregiverBurdenHistory(
  manual: CaregiverBurdenScaleRecord[],
  online: OnlineCaregiverBurdenSurvey[]
): CaregiverBurdenEntry[] {
  const onlineEntries = online
    .flatMap((survey) =>
      survey.submittedAt && survey.totalScore !== null
        ? [{ time: survey.submittedAt.getTime(), entry: {
            assessedAt: todayTW(survey.submittedAt),
            score: survey.totalScore,
            note: survey.note ?? '',
            source: 'online' as const,
          } }]
        : []
    )
    .sort((a, b) => b.time - a.time)
    .map(({ entry }) => entry);
  const manualEntries = manual.map((record) => ({
    assessedAt: record.assessedAt,
    score: record.score,
    note: record.note,
    source: 'manual' as const,
  }));
  // Array.prototype.sort 是穩定排序：同日時維持 online 在前。
  return [...onlineEntries, ...manualEntries].sort((a, b) => b.assessedAt.localeCompare(a.assessedAt));
}

function addMonths(date: Date, months: number) {
  const next = new Date(date.getTime());
  const originalDay = next.getUTCDate();
  next.setUTCDate(1);
  next.setUTCMonth(next.getUTCMonth() + months);
  const lastDay = new Date(Date.UTC(next.getUTCFullYear(), next.getUTCMonth() + 1, 0)).getUTCDate();
  next.setUTCDate(Math.min(originalDay, lastDay));
  return next;
}

export function getCareVisitIntervalMonths(isLivingAlone: boolean) {
  return isLivingAlone ? 1 : 3;
}

export function getCareVisitReminder({
  isLivingAlone,
  intakeDate,
  createdAt,
  careVisitRecords,
  referenceDate = todayTWDate(),
}: {
  isLivingAlone: boolean;
  intakeDate: Date | string | null | undefined;
  createdAt: Date | string;
  careVisitRecords: CareVisitRecord[];
  referenceDate?: Date;
}) {
  const intervalMonths = getCareVisitIntervalMonths(isLivingAlone);
  const latestVisit = careVisitRecords[0]?.visitedAt || null;
  const baseDate =
    parseDateInput(latestVisit || formatDateInput(intakeDate) || formatDateInput(createdAt), '關懷訪視基準日') ||
    startOfUtcDay(referenceDate);
  const dueDate = addMonths(baseDate, intervalMonths);
  const today = startOfUtcDay(referenceDate);
  const daysUntilDue = Math.ceil((dueDate.getTime() - today.getTime()) / 86_400_000);
  const isOverdue = daysUntilDue < 0;

  let statusLabel = '追蹤中';
  if (!latestVisit) {
    statusLabel = isOverdue ? `尚未填寫，已逾期 ${Math.abs(daysUntilDue)} 天` : `尚未填寫，${daysUntilDue} 天後到期`;
  } else if (isOverdue) {
    statusLabel = `已逾期 ${Math.abs(daysUntilDue)} 天`;
  } else if (daysUntilDue === 0) {
    statusLabel = '今天到期';
  } else {
    statusLabel = `${daysUntilDue} 天後到期`;
  }

  return {
    latestVisitedAt: latestVisit,
    nextDueDate: formatDateInput(dueDate),
    intervalMonths,
    intervalLabel: isLivingAlone ? '獨居，每月訪視' : '一般，每三個月訪視',
    isOverdue,
    statusLabel,
  };
}
