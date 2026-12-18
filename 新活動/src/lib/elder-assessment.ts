import type { SiteAssessmentGrade } from '@prisma/client';
import { SITE_ASSESSMENT_OPTIONS } from './elder-support';
import { ensureRecordIds, type SoftDeletedRecordFields, type SoftDeleteNormalizeOptions } from './elder-care';

export const CDR_ASSESSMENT_OPTIONS = ['0.5', '1', '2', '3'] as const;

export type CdrAssessmentRecord = SoftDeletedRecordFields & {
  assessedAt: string;
  level: string;
  note: string;
};

export type SiteAssessmentRecord = SoftDeletedRecordFields & {
  assessedAt: string;
  grade: SiteAssessmentGrade;
  note: string;
};

export type AdlAssessmentRecord = SoftDeletedRecordFields & {
  assessedAt: string;
  score: number;
  note: string;
};

export type IadlAssessmentRecord = SoftDeletedRecordFields & {
  assessedAt: string;
  score: number;
  note: string;
};

/** 排「哪一筆最新」用：舊格式（2026/5/1、115.05.01）換成西元 YYYY-MM-DD 再比；認不出的排最舊，不能蓋過有效日期。 */
export function assessmentDateKey(value: string) {
  const match = value.trim().match(/^(\d{2,4})[-/.年](\d{1,2})[-/.月](\d{1,2})(?!\d)/);
  if (!match) return '';
  const year = Number(match[1]);
  const key = `${year < 1911 ? year + 1911 : year}-${match[2].padStart(2, '0')}-${match[3].padStart(2, '0')}`;
  const date = new Date(`${key}T00:00:00.000Z`);
  // 13 月、2/30 這類誤植日期不能排在有效紀錄前面。
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(key) ? key : '';
}

export function newestAssessmentFirst(a: { assessedAt: string }, b: { assessedAt: string }) {
  return assessmentDateKey(b.assessedAt).localeCompare(assessmentDateKey(a.assessedAt));
}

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

export function normalizeCdrAssessmentRecords(value: unknown, options: SoftDeleteNormalizeOptions = {}): CdrAssessmentRecord[] {
  if (!Array.isArray(value)) return [];

  const rows = ensureRecordIds(value).flatMap((item) => {
    const record = asRecord(item);
    if (!record) return [];
    const softDeleteFields = readSoftDeleteFields(record);
    const assessedAt = typeof record.assessedAt === 'string' ? record.assessedAt : '';
    const level = typeof record.level === 'string' ? record.level : '';
    const note = typeof record.note === 'string' ? record.note : '';
    if (!assessedAt || !level || !includeRecord(softDeleteFields, options)) return [];
    return [{ ...softDeleteFields, assessedAt, level, note }];
  });

  return [...rows].sort(newestAssessmentFirst);
}

export function normalizeSiteAssessmentRecords(value: unknown, options: SoftDeleteNormalizeOptions = {}): SiteAssessmentRecord[] {
  if (!Array.isArray(value)) return [];

  const siteAssessmentValues = new Set<string>(SITE_ASSESSMENT_OPTIONS.map((option) => option.value));
  const rows = ensureRecordIds(value).flatMap((item) => {
    const record = asRecord(item);
    if (!record) return [];
    const softDeleteFields = readSoftDeleteFields(record);
    const assessedAt = typeof record.assessedAt === 'string' ? record.assessedAt : '';
    const grade = typeof record.grade === 'string' ? record.grade.toUpperCase() : '';
    const note = typeof record.note === 'string' ? record.note : '';
    if (!assessedAt || !siteAssessmentValues.has(grade) || !includeRecord(softDeleteFields, options)) return [];
    return [{ ...softDeleteFields, assessedAt, grade: grade as SiteAssessmentGrade, note }];
  });

  return [...rows].sort(newestAssessmentFirst);
}

function normalizeNumericRecords<T extends AdlAssessmentRecord | IadlAssessmentRecord>(
  value: unknown,
  options: SoftDeleteNormalizeOptions = {}
): T[] {
  if (!Array.isArray(value)) return [];

  const rows = ensureRecordIds(value).flatMap((item) => {
    const record = asRecord(item);
    if (!record) return [];
    const softDeleteFields = readSoftDeleteFields(record);
    const assessedAt = typeof record.assessedAt === 'string' ? record.assessedAt : '';
    const score = typeof record.score === 'number' ? record.score : null;
    const note = typeof record.note === 'string' ? record.note : '';
    if (!assessedAt || score === null || !includeRecord(softDeleteFields, options)) return [];
    return [{ ...softDeleteFields, assessedAt, score, note } as T];
  });

  return [...rows].sort(newestAssessmentFirst);
}

export function normalizeAdlAssessmentRecords(value: unknown, options: SoftDeleteNormalizeOptions = {}): AdlAssessmentRecord[] {
  return normalizeNumericRecords<AdlAssessmentRecord>(value, options);
}

export function normalizeIadlAssessmentRecords(value: unknown, options: SoftDeleteNormalizeOptions = {}): IadlAssessmentRecord[] {
  return normalizeNumericRecords<IadlAssessmentRecord>(value, options);
}

const siteAssessmentMap = new Map<string, string>(
  SITE_ASSESSMENT_OPTIONS.map((option) => [option.value, `${option.label}｜${option.description}`])
);

export function formatSiteAssessmentText(value: string | null | undefined) {
  if (!value) return '尚未填寫';
  return siteAssessmentMap.get(value) || value;
}

export function siteAssessmentTone(value: string | null | undefined) {
  if (value === 'A') return 'emerald';
  if (value === 'B') return 'amber';
  if (value === 'C') return 'red';
  return 'gray';
}
