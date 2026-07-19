import { formatDateInput, parseDateInput, startOfUtcDay } from './date-utils';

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

function includeRecord(record: SoftDeletedRecordFields, options: SoftDeleteNormalizeOptions) {
  return !record.deletedAt || Boolean(options.includeDeleted);
}

export function normalizeCareVisitRecords(value: unknown, options: SoftDeleteNormalizeOptions = {}): CareVisitRecord[] {
  if (!Array.isArray(value)) return [];

  const rows = value.flatMap((item) => {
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

  const rows = value.flatMap((item) => {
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

  const rows = value.flatMap((item) => {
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
  referenceDate = new Date(),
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
