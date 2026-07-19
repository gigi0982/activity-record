import type { SiteAssessmentGrade } from '@prisma/client';
import {
  type AdlAssessmentRecord,
  type CdrAssessmentRecord,
  type IadlAssessmentRecord,
  type SiteAssessmentRecord,
} from './elder-assessment';
import { SITE_ASSESSMENT_OPTIONS } from './elder-support';
import type { SessionUser } from './auth';
import type { SoftDeletedRecordFields } from './elder-care';

export type AssessmentHistoryFormRecords = {
  cdrAssessmentRecords: CdrAssessmentRecord[];
  siteAssessmentRecords: SiteAssessmentRecord[];
  adlAssessmentRecords: AdlAssessmentRecord[];
  iadlAssessmentRecords: IadlAssessmentRecord[];
  deletedRecords: Array<{ type: string; id: string; assessedAt: string }>;
};

export type AssessmentHistoryExistingRecords = {
  cdrAssessmentRecords?: CdrAssessmentRecord[];
  siteAssessmentRecords?: SiteAssessmentRecord[];
  adlAssessmentRecords?: AdlAssessmentRecord[];
  iadlAssessmentRecords?: IadlAssessmentRecord[];
};

const siteAssessmentValues = new Set<string>(SITE_ASSESSMENT_OPTIONS.map((option) => option.value));

type SoftDeleteUser = Pick<SessionUser, 'id' | 'name'>;

type SelectParseConfig<TRecord extends SoftDeletedRecordFields> = {
  type: string;
  label: string;
  idName: string;
  dateName: string;
  valueName: string;
  noteName: string;
  deletedName: string;
  deleteReasonName: string;
  existingRecords: TRecord[];
  user?: SoftDeleteUser;
  getPreviousValue: (record: TRecord) => string;
  buildRecord: (base: SoftDeletedRecordFields, assessedAt: string, value: string, note: string) => TRecord;
  validateValue: (value: string, rowLabel: string) => string;
  sortKey: (record: TRecord) => string;
};

type NumericParseConfig<TRecord extends SoftDeletedRecordFields> = {
  type: string;
  label: string;
  idName: string;
  dateName: string;
  scoreName: string;
  noteName: string;
  deletedName: string;
  deleteReasonName: string;
  existingRecords: TRecord[];
  user?: SoftDeleteUser;
  sortKey: (record: TRecord) => string;
  buildRecord: (base: SoftDeletedRecordFields, assessedAt: string, score: number, note: string) => TRecord;
};

function getFormValueList(formData: FormData, name: string) {
  return formData.getAll(name).map((value) => String(value || '').trim());
}

function assertDateValue(value: string, label: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Error(`${label}日期格式錯誤`);
  return value;
}

function assertDeleteReason(value: string, label: string) {
  const reason = value.trim();
  if (!reason) throw new Error(`${label}刪除原因為必填`);
  if (reason.length > 200) throw new Error(`${label}刪除原因不可超過 200 字`);
  return reason;
}

function softDeleteFields({
  previous,
  isDeleted,
  deleteReason,
  user,
  label,
}: {
  previous?: SoftDeletedRecordFields;
  isDeleted: boolean;
  deleteReason: string;
  user?: SoftDeleteUser;
  label: string;
}): SoftDeletedRecordFields {
  if (!isDeleted) return { id: previous?.id };

  return {
    id: previous?.id,
    deletedAt: previous?.deletedAt || new Date().toISOString(),
    deletedBy: previous?.deletedBy || user?.id,
    deletedByName: previous?.deletedByName || user?.name,
    deleteReason: previous?.deleteReason || assertDeleteReason(deleteReason, label),
  };
}

function parseSelectAssessmentRecords<TRecord extends SoftDeletedRecordFields>(
  formData: FormData,
  config: SelectParseConfig<TRecord>
): { records: TRecord[]; deletedRecords: Array<{ type: string; id: string; assessedAt: string }> } {
  const ids = getFormValueList(formData, config.idName);
  const dates = getFormValueList(formData, config.dateName);
  const values = getFormValueList(formData, config.valueName);
  const notes = getFormValueList(formData, config.noteName);
  const deletedFlags = getFormValueList(formData, config.deletedName);
  const deleteReasons = getFormValueList(formData, config.deleteReasonName);
  const existingById = new Map(config.existingRecords.flatMap((record) => (record.id ? [[record.id, record]] : [])));
  const rowCount = Math.max(ids.length, dates.length, values.length, notes.length, deletedFlags.length, deleteReasons.length);
  const rows: TRecord[] = [];
  const deletedRecords: Array<{ type: string; id: string; assessedAt: string }> = [];

  for (let index = 0; index < rowCount; index += 1) {
    const idValue = ids[index] || crypto.randomUUID();
    const previous = existingById.get(idValue);
    const previousRecord = previous as (TRecord & { note?: string }) | undefined;
    const dateValue = dates[index] || (previous ? config.sortKey(previous) : '');
    const value = values[index] || (previous ? config.getPreviousValue(previous) : '');
    const noteValue = notes[index] || previousRecord?.note || '';
    const isDeleted = deletedFlags[index] === '1';
    if (!dateValue && !value && !noteValue) continue;
    const rowLabel = `${config.label}第 ${index + 1} 筆`;
    if (!dateValue) throw new Error(`${rowLabel}日期為必填`);
    if (!value) throw new Error(`${rowLabel}分級為必填`);

    const base = softDeleteFields({
      previous: { ...previous, id: idValue },
      isDeleted,
      deleteReason: deleteReasons[index] || '',
      user: config.user,
      label: rowLabel,
    });
    const record = config.buildRecord(base, assertDateValue(dateValue, rowLabel), config.validateValue(value, rowLabel), noteValue.trim());
    rows.push(record);
    if (isDeleted && !previous?.deletedAt) deletedRecords.push({ type: config.type, id: idValue, assessedAt: dateValue });
  }

  for (const existing of config.existingRecords) {
    if (existing.id && ids.includes(existing.id)) continue;
    rows.push(existing);
  }

  return {
    records: rows.sort((a, b) => config.sortKey(b).localeCompare(config.sortKey(a))),
    deletedRecords,
  };
}

function parseNumericAssessmentRecords<TRecord extends SoftDeletedRecordFields>(
  formData: FormData,
  config: NumericParseConfig<TRecord>
): { records: TRecord[]; deletedRecords: Array<{ type: string; id: string; assessedAt: string }> } {
  const ids = getFormValueList(formData, config.idName);
  const dates = getFormValueList(formData, config.dateName);
  const scores = getFormValueList(formData, config.scoreName);
  const notes = getFormValueList(formData, config.noteName);
  const deletedFlags = getFormValueList(formData, config.deletedName);
  const deleteReasons = getFormValueList(formData, config.deleteReasonName);
  const existingById = new Map(config.existingRecords.flatMap((record) => (record.id ? [[record.id, record]] : [])));
  const rowCount = Math.max(ids.length, dates.length, scores.length, notes.length, deletedFlags.length, deleteReasons.length);
  const rows: TRecord[] = [];
  const deletedRecords: Array<{ type: string; id: string; assessedAt: string }> = [];

  for (let index = 0; index < rowCount; index += 1) {
    const idValue = ids[index] || crypto.randomUUID();
    const previous = existingById.get(idValue);
    const previousRecord = previous as (TRecord & { note?: string; score?: number }) | undefined;
    const dateValue = dates[index] || (previous ? config.sortKey(previous) : '');
    const scoreValue = scores[index] || (typeof previousRecord?.score === 'number' ? String(previousRecord.score) : '');
    const noteValue = notes[index] || previousRecord?.note || '';
    const isDeleted = deletedFlags[index] === '1';
    if (!dateValue && !scoreValue && !noteValue) continue;
    const rowLabel = `${config.label} 第 ${index + 1} 筆`;
    if (!dateValue) throw new Error(`${rowLabel}日期為必填`);
    if (!scoreValue) throw new Error(`${rowLabel}分數為必填`);

    const score = Number(scoreValue);
    if (!Number.isInteger(score) || score < 0) throw new Error(`${rowLabel}分數格式錯誤`);

    const base = softDeleteFields({
      previous: { ...previous, id: idValue },
      isDeleted,
      deleteReason: deleteReasons[index] || '',
      user: config.user,
      label: rowLabel,
    });
    const record = config.buildRecord(base, assertDateValue(dateValue, rowLabel), score, noteValue.trim());
    rows.push(record);
    if (isDeleted && !previous?.deletedAt) deletedRecords.push({ type: config.type, id: idValue, assessedAt: dateValue });
  }

  for (const existing of config.existingRecords) {
    if (existing.id && ids.includes(existing.id)) continue;
    rows.push(existing);
  }

  return {
    records: rows.sort((a, b) => config.sortKey(b).localeCompare(config.sortKey(a))),
    deletedRecords,
  };
}

export function parseAssessmentHistoryFormData(
  formData: FormData,
  existingRecords: AssessmentHistoryExistingRecords = {},
  user?: SoftDeleteUser
): AssessmentHistoryFormRecords {
  const cdr = parseSelectAssessmentRecords<CdrAssessmentRecord>(formData, {
    type: 'CDR',
    label: 'CDR ',
    idName: 'cdrAssessmentId',
    dateName: 'cdrAssessmentDate',
    valueName: 'cdrAssessmentLevel',
    noteName: 'cdrAssessmentNote',
    deletedName: 'cdrAssessmentDeleted',
    deleteReasonName: 'cdrAssessmentDeleteReason',
    existingRecords: existingRecords.cdrAssessmentRecords || [],
    user,
    getPreviousValue: (record) => record.level,
    sortKey: (record) => record.assessedAt,
    validateValue: (value) => value,
    buildRecord: (base, assessedAt, level, note) => ({ ...base, assessedAt, level, note }),
  });
  const site = parseSelectAssessmentRecords<SiteAssessmentRecord>(formData, {
    type: '據點評估',
    label: '據點評估 ',
    idName: 'siteAssessmentId',
    dateName: 'siteAssessmentDate',
    valueName: 'siteAssessmentGrade',
    noteName: 'siteAssessmentNote',
    deletedName: 'siteAssessmentDeleted',
    deleteReasonName: 'siteAssessmentDeleteReason',
    existingRecords: existingRecords.siteAssessmentRecords || [],
    user,
    getPreviousValue: (record) => record.grade,
    sortKey: (record) => record.assessedAt,
    validateValue: (value, rowLabel) => {
      const grade = value.toUpperCase();
      if (!siteAssessmentValues.has(grade)) throw new Error(`${rowLabel}等級格式錯誤`);
      return grade;
    },
    buildRecord: (base, assessedAt, grade, note) => ({ ...base, assessedAt, grade: grade as SiteAssessmentGrade, note }),
  });
  const adl = parseNumericAssessmentRecords<AdlAssessmentRecord>(formData, {
    type: 'ADL',
    label: 'ADL',
    idName: 'adlAssessmentId',
    dateName: 'adlAssessmentDate',
    scoreName: 'adlAssessmentScore',
    noteName: 'adlAssessmentNote',
    deletedName: 'adlAssessmentDeleted',
    deleteReasonName: 'adlAssessmentDeleteReason',
    existingRecords: existingRecords.adlAssessmentRecords || [],
    user,
    sortKey: (record) => record.assessedAt,
    buildRecord: (base, assessedAt, score, note) => ({ ...base, assessedAt, score, note }),
  });
  const iadl = parseNumericAssessmentRecords<IadlAssessmentRecord>(formData, {
    type: 'IADL',
    label: 'IADL',
    idName: 'iadlAssessmentId',
    dateName: 'iadlAssessmentDate',
    scoreName: 'iadlAssessmentScore',
    noteName: 'iadlAssessmentNote',
    deletedName: 'iadlAssessmentDeleted',
    deleteReasonName: 'iadlAssessmentDeleteReason',
    existingRecords: existingRecords.iadlAssessmentRecords || [],
    user,
    sortKey: (record) => record.assessedAt,
    buildRecord: (base, assessedAt, score, note) => ({ ...base, assessedAt, score, note }),
  });

  return {
    cdrAssessmentRecords: cdr.records,
    siteAssessmentRecords: site.records,
    adlAssessmentRecords: adl.records,
    iadlAssessmentRecords: iadl.records,
    deletedRecords: [...cdr.deletedRecords, ...site.deletedRecords, ...adl.deletedRecords, ...iadl.deletedRecords],
  };
}

export function latestCdrLevel(records: CdrAssessmentRecord[]) {
  return records.find((record) => !record.deletedAt)?.level || null;
}

export function latestSiteAssessment(records: SiteAssessmentRecord[]) {
  return records.find((record) => !record.deletedAt)?.grade || null;
}
