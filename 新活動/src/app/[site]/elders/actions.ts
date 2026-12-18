'use server';

import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { BILLING_TX } from '@/lib/billing-lock';
import { assertCaseNumberAvailable, lockElderRegistry } from '@/lib/elder-case-number';
import { requireUser } from '@/lib/session';
import {
  ELDER_DOCUMENT_BUCKET,
  buildStorageObjectPath,
  isSupabaseStorageConfigured,
  parseDataUrl,
  toStorageRef,
  uploadToSupabaseStorage,
} from '@/lib/supabase-storage';
import { canAccessSite } from '@/lib/auth';
import { parseWelfareStatus, resolveWelfareStatusAsOf, normalizeWelfareStatusHistory, type WelfareStatusChange } from '@/lib/transport-billing';
import { todayTW } from '@/lib/utils';
import { getActiveMonthlyLock } from '@/lib/monthly-lock-server';
import { recalcMonthTransportCharges } from '@/lib/transport-recalc';
import { archiveClosureRecord, buildClosureReason, archiveServicePeriod } from '@/lib/elder-closure';
import { ELDER_MASTER_STALE_MESSAGE, elderMasterVersion } from '@/lib/elder-master';
import { parseInterestValues } from '@/lib/elder-interests';
import { formatDateInput, parseDateInput } from '@/lib/date-utils';
import { SITE_ASSESSMENT_OPTIONS, type SiteAssessmentGrade } from '@/lib/elder-support';
import {
  latestCdrLevel,
  masterScoreAfterSave,
  latestSiteAssessment,
  parseAssessmentHistoryFormData,
} from '@/lib/elder-assessment-form';
import {
  recordContent,
  shouldWriteRecord,
  submittedDate,
  normalizeCaregiverBurdenScaleRecords,
  normalizeCareVisitRecords,
  normalizeSatisfactionSurveyRecords,
  type CaregiverBurdenScaleRecord,
  type CareVisitRecord,
  type SatisfactionSurveyRecord,
} from '@/lib/elder-care';
import { writeAuditLog } from '@/lib/audit-log';
import {
  canonCertificate,
  canonNpiq,
  planHistorySync,
  type CertificateValue,
  type NpiqValue,
  type SubmittedHistoryRow,
} from '@/lib/elder-history-sync';
import { parseAssessmentSection, type AssessmentSectionName } from './assessment-sections';
import {
  normalizeAdlAssessmentRecords,
  normalizeCdrAssessmentRecords,
  normalizeIadlAssessmentRecords,
  normalizeSiteAssessmentRecords,
  type AdlAssessmentRecord,
  type CdrAssessmentRecord,
  type IadlAssessmentRecord,
  type SiteAssessmentRecord,
} from '@/lib/elder-assessment';
import {
  isSignedDocumentType,
} from '@/lib/elder-signed-documents';

function guard(siteId: string, user: Awaited<ReturnType<typeof requireUser>>) {
  if (!canAccessSite(user, siteId)) throw new Error('FORBIDDEN');
}

function parseOptionalFee(formData: FormData, name: string) {
  const raw = String(formData.get(name) || '').trim();
  if (!raw) return undefined;
  const value = Number(raw);
  if (!Number.isFinite(value) || value < 0) throw new Error('收費設定格式錯誤');
  return value;
}

function parseOptionalDecimal(formData: FormData, name: string, label: string) {
  const raw = String(formData.get(name) || '').trim();
  if (!raw) return null;
  const value = Number(raw);
  if (!Number.isFinite(value) || value < 0) throw new Error(`${label}格式錯誤`);
  return value;
}

function parseOptionalDate(formData: FormData, name: string, label: string) {
  return parseDateInput(String(formData.get(name) || ''), label);
}

function parseClosureReason(formData: FormData) {
  return buildClosureReason(
    String(formData.get('closureReason') || ''),
    String(formData.get('closureReasonOther') || '')
  );
}

function validateClosureFields({
  closureDate,
  closureReason,
  closureNotes,
}: {
  closureDate: Date | null;
  closureReason: string | null;
  closureNotes: string | null;
}) {
  const hasClosureInfo = Boolean(closureDate || closureReason || closureNotes);
  if (!hasClosureInfo) return false;
  if (!closureDate) throw new Error('請填寫結案日期');
  if (!closureReason) throw new Error('請選擇結案原因');
  return true;
}

const siteAssessmentValues = new Set<string>(SITE_ASSESSMENT_OPTIONS.map((option) => option.value));

function parseSiteAssessment(formData: FormData): SiteAssessmentGrade | null {
  const raw = String(formData.get('siteAssessment') || '')
    .trim()
    .toUpperCase();
  if (!raw) return null;
  if (!siteAssessmentValues.has(raw)) throw new Error('據點評估格式錯誤');
  return raw as SiteAssessmentGrade;
}

function getFormValueList(formData: FormData, name: string) {
  return formData.getAll(name).map((value) => String(value || '').trim());
}

function assertDeleteReason(value: string, label: string) {
  const reason = value.trim();
  if (!reason) throw new Error(`${label}刪除原因為必填`);
  if (reason.length > 200) throw new Error(`${label}刪除原因不可超過 200 字`);
  return reason;
}

function parseSignedDocumentType(value: FormDataEntryValue | null) {
  const documentType = String(value || '').trim();
  if (!isSignedDocumentType(documentType)) throw new Error('簽名文件類型錯誤');
  return documentType;
}

async function parseSignedDocumentPhotos(formData: FormData) {
  const photos = getFormValueList(formData, 'signedDocumentPhoto').filter(Boolean);
  if (photos.length === 0) throw new Error('請至少上傳 1 張簽名文件照片');
  if (photos.length > 2) throw new Error('簽名文件最多上傳 2 張照片');

  const stored: string[] = [];
  for (const [index, photo] of photos.entries()) {
    if (!/^data:image\/(jpeg|jpg|png|webp);base64,/i.test(photo)) {
      throw new Error(`第 ${index + 1} 張簽名文件格式錯誤`);
    }
    if (photo.length > 1_500_000) {
      throw new Error(`第 ${index + 1} 張簽名文件過大，請重新拍照或裁切後再上傳`);
    }

    // 簽名文件屬敏感個資，存進私有 bucket，資料庫只保留參照。
    // Storage 未設定時沿用原本的內嵌方式，功能不會中斷。
    const parsed = isSupabaseStorageConfigured() ? parseDataUrl(photo) : null;
    if (!parsed) {
      stored.push(photo);
      continue;
    }
    try {
      const objectPath = buildStorageObjectPath('signed-documents', parsed.contentType);
      await uploadToSupabaseStorage({
        bucket: ELDER_DOCUMENT_BUCKET,
        objectPath,
        bytes: parsed.bytes,
        contentType: parsed.contentType,
      });
      stored.push(toStorageRef(ELDER_DOCUMENT_BUCKET, objectPath));
    } catch {
      stored.push(photo);
    }
  }
  return stored;
}

const DAY_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;

/** 身份別切換紀錄：整列空白當作使用者加了又拿掉，略過；其他列身份別與生效日期為必填。 */
function parseWelfareStatusHistory(formData: FormData): WelfareStatusChange[] {
  const ids = getFormValueList(formData, 'welfareHistoryId');
  const statuses = getFormValueList(formData, 'welfareHistoryStatus');
  const effectiveFroms = getFormValueList(formData, 'welfareHistoryEffectiveFrom');
  const notes = getFormValueList(formData, 'welfareHistoryNote');
  const rowCount = Math.max(ids.length, statuses.length, effectiveFroms.length, notes.length);

  const rows: WelfareStatusChange[] = [];
  for (let index = 0; index < rowCount; index += 1) {
    const status = statuses[index] || '';
    const effectiveFrom = effectiveFroms[index] || '';
    const note = notes[index] || '';
    if (!status && !effectiveFrom && !note) continue;

    if (!effectiveFrom || !DAY_KEY_RE.test(effectiveFrom)) {
      throw new Error(`身份別切換紀錄第 ${index + 1} 筆生效日期為必填`);
    }
    const parsedStatus = parseWelfareStatus(status || null);
    if (!parsedStatus) throw new Error(`身份別切換紀錄第 ${index + 1} 筆身份別為必填`);

    rows.push({
      id: ids[index] || crypto.randomUUID(),
      status: parsedStatus,
      effectiveFrom,
      note: note.trim(),
      recordedAt: new Date().toISOString(),
    });
  }
  return rows;
}

function parseNpiqAssessments(formData: FormData) {
  const dates = getFormValueList(formData, 'npiqDate');
  const scores = getFormValueList(formData, 'npiqScore');
  const notes = getFormValueList(formData, 'npiqNote');
  const rowCount = Math.max(dates.length, scores.length, notes.length);

  const rows: { assessedAt: Date; score: number; notes: string | null }[] = [];
  for (let index = 0; index < rowCount; index += 1) {
    const dateValue = dates[index] || '';
    const scoreValue = scores[index] || '';
    const noteValue = notes[index] || '';
    if (!dateValue && !scoreValue && !noteValue) continue;

    const assessedAt = parseDateInput(dateValue, `NPI 第 ${index + 1} 筆日期`);
    if (!assessedAt) throw new Error(`NPI 第 ${index + 1} 筆日期為必填`);
    if (!scoreValue) throw new Error(`NPI 第 ${index + 1} 筆分數為必填`);

    const score = Number(scoreValue);
    if (!Number.isInteger(score) || score < 0) {
      throw new Error(`NPI 第 ${index + 1} 筆分數格式錯誤`);
    }

    rows.push({
      assessedAt,
      score,
      notes: noteValue || null,
    });
  }

  return rows.sort((a, b) => b.assessedAt.getTime() - a.assessedAt.getTime());
}

function parseDiagnosisCertificates(formData: FormData) {
  const dates = getFormValueList(formData, 'certificateDate');
  const notes = getFormValueList(formData, 'certificateNote');
  const rowCount = Math.max(dates.length, notes.length);

  const rows: { documentDate: Date; notes: string | null }[] = [];
  for (let index = 0; index < rowCount; index += 1) {
    const dateValue = dates[index] || '';
    const noteValue = notes[index] || '';
    if (!dateValue && !noteValue) continue;

    const documentDate = parseDateInput(dateValue, `診斷書第 ${index + 1} 筆日期`);
    if (!documentDate) throw new Error(`診斷書第 ${index + 1} 筆日期為必填`);

    rows.push({
      documentDate,
      notes: noteValue || null,
    });
  }

  return rows.sort((a, b) => b.documentDate.getTime() - a.documentDate.getTime());
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const HISTORY_FORM_STALE = 'NPI／診斷書欄位不完整（可能是舊版畫面），請按「清除本機草稿」重新載入後再儲存。';

function readHistoryRowMeta(formData: FormData, prefix: 'npiq' | 'certificate', rowCount: number) {
  const rowIds = formData.getAll(`${prefix}RowId`).map((value) => String(value || '').trim());
  const bases = formData.getAll(`${prefix}Base`).map((value) => String(value || ''));
  const removed = formData.getAll(`${prefix}Removed`).map((value) => String(value || ''));
  if (rowIds.length !== rowCount || bases.length !== rowCount || removed.length !== rowCount) {
    throw new Error(HISTORY_FORM_STALE);
  }
  if (rowIds.some((id) => id && !UUID_PATTERN.test(id))) throw new Error(HISTORY_FORM_STALE);
  return rowIds.map((rowId, index) => ({ rowId, base: bases[index], removed: removed[index] === '1' }));
}

function parseNpiqRows(formData: FormData): SubmittedHistoryRow<NpiqValue>[] {
  const dates = getFormValueList(formData, 'npiqDate');
  const scores = getFormValueList(formData, 'npiqScore');
  const notes = getFormValueList(formData, 'npiqNote');
  if (scores.length !== dates.length || notes.length !== dates.length) throw new Error(HISTORY_FORM_STALE);
  const meta = readHistoryRowMeta(formData, 'npiq', dates.length);

  return dates.map((date, index) => {
    const { rowId, base, removed } = meta[index];
    // 已標記刪除，或把既有的一列清空，都是「刪掉這一筆」。
    if (removed || (!date && !scores[index] && !notes[index])) return { rowId, base, remove: true, value: null };

    const assessedAt = parseDateInput(date, `NPI 第 ${index + 1} 筆日期`);
    if (!assessedAt) throw new Error(`NPI 第 ${index + 1} 筆日期為必填`);
    if (!scores[index]) throw new Error(`NPI 第 ${index + 1} 筆分數為必填`);
    const score = Number(scores[index]);
    if (!Number.isInteger(score) || score < 0) throw new Error(`NPI 第 ${index + 1} 筆分數格式錯誤`);
    return { rowId, base, remove: false, value: { date: formatDateInput(assessedAt), score, notes: notes[index] } };
  });
}

function parseCertificateRows(formData: FormData): SubmittedHistoryRow<CertificateValue>[] {
  const dates = getFormValueList(formData, 'certificateDate');
  const notes = getFormValueList(formData, 'certificateNote');
  if (notes.length !== dates.length) throw new Error(HISTORY_FORM_STALE);
  const meta = readHistoryRowMeta(formData, 'certificate', dates.length);

  return dates.map((date, index) => {
    const { rowId, base, removed } = meta[index];
    if (removed || (!date && !notes[index])) return { rowId, base, remove: true, value: null };

    const documentDate = parseDateInput(date, `診斷書第 ${index + 1} 筆日期`);
    if (!documentDate) throw new Error(`診斷書第 ${index + 1} 筆日期為必填`);
    return { rowId, base, remove: false, value: { date: formatDateInput(documentDate), notes: notes[index] } };
  });
}

const CMS_CONFLICT_MESSAGE =
  'CMS 等級在你開啟畫面後已被其他人更新，為避免蓋掉對方的資料，這次沒有儲存。請重新整理頁面確認目前的等級後再填。';

const HISTORY_CONFLICT_MESSAGE =
  'NPI／診斷書在你開啟畫面後已被其他人更新或刪除，為避免蓋掉對方的紀錄，這次沒有儲存。請重新整理頁面載入最新資料（你打過的內容會列在該區的舊草稿提示裡），核對後再填一次。';

function parseCareVisitRecords(
  formData: FormData,
  existingRecords: CareVisitRecord[] = [],
  user?: Awaited<ReturnType<typeof requireUser>>
): { records: CareVisitRecord[]; deletedRecords: CareVisitRecord[] } {
  const ids = getFormValueList(formData, 'careVisitId');
  const bases = getFormValueList(formData, 'careVisitBase');
  const dates = getFormValueList(formData, 'careVisitDate');
  const notes = getFormValueList(formData, 'careVisitNote');
  const deletedFlags = getFormValueList(formData, 'careVisitDeleted');
  const deleteReasons = getFormValueList(formData, 'careVisitDeleteReason');
  const existingById = new Map(existingRecords.flatMap((record) => (record.id ? [[record.id, record]] : [])));
  const rowCount = Math.max(ids.length, dates.length, notes.length, deletedFlags.length, deleteReasons.length);

  const rows: CareVisitRecord[] = [];
  const deletedRecords: CareVisitRecord[] = [];
  for (let index = 0; index < rowCount; index += 1) {
    const markedDeleted = deletedFlags[index] === '1';
    const idValue = ids[index] || crypto.randomUUID();
    const previous = existingById.get(idValue);
    const dateValue = submittedDate(dates[index], previous?.visitedAt || '');
    const noteValue = notes[index] ?? previous?.note ?? '';
    if (!previous && !dateValue && !noteValue) continue;
    const write = shouldWriteRecord(
      `關懷訪視第 ${index + 1} 筆`,
      { opened: bases[index] || '', submitted: recordContent(dates[index] || '', '', notes[index] || '', markedDeleted), next: recordContent(dateValue, '', noteValue, markedDeleted) },
      previous ? { content: recordContent(previous.visitedAt, '', previous.note, Boolean(previous.deletedAt)), deleted: Boolean(previous.deletedAt) } : null
    );
    if (!write) continue;

    const visitedAt = parseDateInput(dateValue, `關懷訪視第 ${index + 1} 筆日期`);
    if (!visitedAt) throw new Error(`關懷訪視第 ${index + 1} 筆日期為必填`);
    if (!noteValue.trim()) throw new Error(`關懷訪視第 ${index + 1} 筆內容為必填`);

    const nextRecord: CareVisitRecord = {
      id: idValue,
      visitedAt: dateValue,
      note: noteValue.trim(),
    };

    if (markedDeleted) {
      nextRecord.deletedAt = new Date().toISOString();
      nextRecord.deletedBy = user?.id;
      nextRecord.deletedByName = user?.name;
      nextRecord.deleteReason = assertDeleteReason(deleteReasons[index] || '', `關懷訪視第 ${index + 1} 筆`);
      deletedRecords.push(nextRecord);
    }

    rows.push(nextRecord);
  }

  const written = new Set(rows.map((row) => row.id));
  for (const existing of existingRecords) {
    if (existing.id && written.has(existing.id)) continue;
    rows.push(existing);
  }

  return {
    records: rows.sort((a, b) => b.visitedAt.localeCompare(a.visitedAt)),
    deletedRecords,
  };
}

function parseSatisfactionSurveys(
  formData: FormData,
  existingRecords: SatisfactionSurveyRecord[] = [],
  user?: Awaited<ReturnType<typeof requireUser>>
): { records: SatisfactionSurveyRecord[]; deletedRecords: SatisfactionSurveyRecord[] } {
  const ids = getFormValueList(formData, 'satisfactionId');
  const bases = getFormValueList(formData, 'satisfactionBase');
  const dates = getFormValueList(formData, 'satisfactionDate');
  const scores = getFormValueList(formData, 'satisfactionScore');
  const notes = getFormValueList(formData, 'satisfactionNote');
  const deletedFlags = getFormValueList(formData, 'satisfactionDeleted');
  const deleteReasons = getFormValueList(formData, 'satisfactionDeleteReason');
  const existingById = new Map(existingRecords.flatMap((record) => (record.id ? [[record.id, record]] : [])));
  const rowCount = Math.max(ids.length, dates.length, scores.length, notes.length, deletedFlags.length, deleteReasons.length);

  const rows: SatisfactionSurveyRecord[] = [];
  const deletedRecords: SatisfactionSurveyRecord[] = [];
  for (let index = 0; index < rowCount; index += 1) {
    const markedDeleted = deletedFlags[index] === '1';
    const idValue = ids[index] || crypto.randomUUID();
    const previous = existingById.get(idValue);
    const dateValue = submittedDate(dates[index], previous?.surveyedAt || '');
    const scoreValue = scores[index] ?? String(previous?.score ?? '');
    const noteValue = notes[index] ?? previous?.note ?? '';
    if (!previous && !dateValue && !scoreValue && !noteValue) continue;
    const write = shouldWriteRecord(
      `滿意度調查第 ${index + 1} 筆`,
      { opened: bases[index] || '', submitted: recordContent(dates[index] || '', scores[index] || '', notes[index] || '', markedDeleted), next: recordContent(dateValue, scoreValue, noteValue, markedDeleted) },
      previous ? { content: recordContent(previous.surveyedAt, previous.score, previous.note, Boolean(previous.deletedAt)), deleted: Boolean(previous.deletedAt) } : null
    );
    if (!write) continue;

    const surveyedAt = parseDateInput(dateValue, `滿意度調查第 ${index + 1} 筆日期`);
    if (!surveyedAt) throw new Error(`滿意度調查第 ${index + 1} 筆日期為必填`);
    if (!scoreValue) throw new Error(`滿意度調查第 ${index + 1} 筆分數為必填`);

    const score = Number(scoreValue);
    if (!Number.isInteger(score) || score < 0 || score > 5) {
      throw new Error(`滿意度調查第 ${index + 1} 筆分數格式錯誤`);
    }

    const nextRecord: SatisfactionSurveyRecord = {
      id: idValue,
      surveyedAt: dateValue,
      score,
      note: noteValue.trim(),
    };

    if (markedDeleted) {
      nextRecord.deletedAt = new Date().toISOString();
      nextRecord.deletedBy = user?.id;
      nextRecord.deletedByName = user?.name;
      nextRecord.deleteReason = assertDeleteReason(deleteReasons[index] || '', `滿意度調查第 ${index + 1} 筆`);
      deletedRecords.push(nextRecord);
    }

    rows.push(nextRecord);
  }

  const written = new Set(rows.map((row) => row.id));
  for (const existing of existingRecords) {
    if (existing.id && written.has(existing.id)) continue;
    rows.push(existing);
  }

  return {
    records: rows.sort((a, b) => b.surveyedAt.localeCompare(a.surveyedAt)),
    deletedRecords,
  };
}

function parseCaregiverBurdenScales(
  formData: FormData,
  existingRecords: CaregiverBurdenScaleRecord[] = [],
  user?: Awaited<ReturnType<typeof requireUser>>
): { records: CaregiverBurdenScaleRecord[]; deletedRecords: CaregiverBurdenScaleRecord[] } {
  const ids = getFormValueList(formData, 'caregiverBurdenId');
  const bases = getFormValueList(formData, 'caregiverBurdenBase');
  const dates = getFormValueList(formData, 'caregiverBurdenDate');
  const scores = getFormValueList(formData, 'caregiverBurdenScore');
  const notes = getFormValueList(formData, 'caregiverBurdenNote');
  const deletedFlags = getFormValueList(formData, 'caregiverBurdenDeleted');
  const deleteReasons = getFormValueList(formData, 'caregiverBurdenDeleteReason');
  const existingById = new Map(existingRecords.flatMap((record) => (record.id ? [[record.id, record]] : [])));
  const rowCount = Math.max(ids.length, dates.length, scores.length, notes.length, deletedFlags.length, deleteReasons.length);

  const rows: CaregiverBurdenScaleRecord[] = [];
  const deletedRecords: CaregiverBurdenScaleRecord[] = [];
  for (let index = 0; index < rowCount; index += 1) {
    const markedDeleted = deletedFlags[index] === '1';
    const idValue = ids[index] || crypto.randomUUID();
    const previous = existingById.get(idValue);
    const dateValue = submittedDate(dates[index], previous?.assessedAt || '');
    const scoreValue = scores[index] ?? String(previous?.score ?? '');
    const noteValue = notes[index] ?? previous?.note ?? '';
    if (!previous && !dateValue && !scoreValue && !noteValue) continue;
    const write = shouldWriteRecord(
      `照顧者負荷量表第 ${index + 1} 筆`,
      { opened: bases[index] || '', submitted: recordContent(dates[index] || '', scores[index] || '', notes[index] || '', markedDeleted), next: recordContent(dateValue, scoreValue, noteValue, markedDeleted) },
      previous ? { content: recordContent(previous.assessedAt, previous.score, previous.note, Boolean(previous.deletedAt)), deleted: Boolean(previous.deletedAt) } : null
    );
    if (!write) continue;

    const assessedAt = parseDateInput(dateValue, `照顧者負荷量表第 ${index + 1} 筆日期`);
    if (!assessedAt) throw new Error(`照顧者負荷量表第 ${index + 1} 筆日期為必填`);
    if (!scoreValue) throw new Error(`照顧者負荷量表第 ${index + 1} 筆總分為必填`);

    const score = Number(scoreValue);
    if (!Number.isInteger(score) || score < 0) {
      throw new Error(`照顧者負荷量表第 ${index + 1} 筆總分格式錯誤`);
    }

    const nextRecord: CaregiverBurdenScaleRecord = {
      id: idValue,
      assessedAt: dateValue,
      score,
      note: noteValue.trim(),
    };

    if (markedDeleted) {
      nextRecord.deletedAt = new Date().toISOString();
      nextRecord.deletedBy = user?.id;
      nextRecord.deletedByName = user?.name;
      nextRecord.deleteReason = assertDeleteReason(deleteReasons[index] || '', `照顧者負荷量表第 ${index + 1} 筆`);
      deletedRecords.push(nextRecord);
    }

    rows.push(nextRecord);
  }

  const written = new Set(rows.map((row) => row.id));
  for (const existing of existingRecords) {
    if (existing.id && written.has(existing.id)) continue;
    rows.push(existing);
  }

  return {
    records: rows.sort((a, b) => b.assessedAt.localeCompare(a.assessedAt)),
    deletedRecords,
  };
}

function getFeeOverrides(formData: FormData) {
  const feeOverrides = {
    mealFee: parseOptionalFee(formData, 'feeMealFee'),
    transportFee: parseOptionalFee(formData, 'feeTransportFee'),
    foreignTransportFee: parseOptionalFee(formData, 'feeForeignTransportFee'),
    selfFundedFee: parseOptionalFee(formData, 'feeSelfFundedFee'),
    driverFee: parseOptionalFee(formData, 'feeDriverFee'),
    caregiverMealFee: parseOptionalFee(formData, 'feeCaregiverMealFee'),
    caregiverTransportFee: parseOptionalFee(formData, 'feeCaregiverTransportFee'),
    caregiverDriverFee: parseOptionalFee(formData, 'feeCaregiverDriverFee'),
    notes: String(formData.get('feeNotes') || '').trim() || undefined,
  };
  const cleaned = Object.fromEntries(
    Object.entries(feeOverrides).filter(([, value]) => value !== undefined)
  );
  return Object.keys(cleaned).length > 0 ? cleaned : Prisma.JsonNull;
}

const ELDER_DELETE_REQUEST_CATEGORY = '長者刪除申請';

function elderDeleteMarker(elderId: string) {
  return `[elderDelete:${elderId}]`;
}

function assertSuperAdmin(user: Awaited<ReturnType<typeof requireUser>>) {
  if (user.role !== 'superAdmin') throw new Error('需要超級管理員審查');
}

type RestorableAssessmentRecordType =
  | 'careVisit'
  | 'satisfaction'
  | 'caregiverBurden'
  | 'cdr'
  | 'siteAssessment'
  | 'adl'
  | 'iadl';

type RestorableAssessmentRecord =
  | CareVisitRecord
  | SatisfactionSurveyRecord
  | CaregiverBurdenScaleRecord
  | CdrAssessmentRecord
  | SiteAssessmentRecord
  | AdlAssessmentRecord
  | IadlAssessmentRecord;

function stripSoftDeleteFields<TRecord extends RestorableAssessmentRecord>(record: TRecord): TRecord {
  const { deletedAt, deletedBy, deletedByName, deleteReason, ...rest } = record;
  void deletedAt;
  void deletedBy;
  void deletedByName;
  void deleteReason;
  return rest as TRecord;
}

function parseRestoreRecordType(value: FormDataEntryValue | null): RestorableAssessmentRecordType {
  const recordType = String(value || '').trim();
  const allowedTypes = new Set<RestorableAssessmentRecordType>([
    'careVisit',
    'satisfaction',
    'caregiverBurden',
    'cdr',
    'siteAssessment',
    'adl',
    'iadl',
  ]);
  if (!allowedTypes.has(recordType as RestorableAssessmentRecordType)) throw new Error('復原紀錄類型錯誤');
  return recordType as RestorableAssessmentRecordType;
}

function restoreRecordById<TRecord extends RestorableAssessmentRecord>(records: TRecord[], recordId: string) {
  let restoredRecord: TRecord | null = null;
  const nextRecords = records.map((record) => {
    if (record.id !== recordId) return record;
    if (!record.deletedAt) throw new Error('此紀錄未被刪除，無需復原');
    restoredRecord = record;
    return stripSoftDeleteFields(record);
  });

  if (!restoredRecord) throw new Error('找不到要復原的已刪除紀錄');
  return { nextRecords, restoredRecord };
}

export async function createElder(siteId: string, formData: FormData) {
  const user = await requireUser();
  guard(siteId, user);
  const postCreateAction = String(formData.get('postCreateAction') || '').trim();

  const name = String(formData.get('name') || '').trim();
  if (!name) throw new Error('姓名為必填');

  const gender = String(formData.get('gender') || '') || null;
  const birthDate = parseOptionalDate(formData, 'birthDate', '出生日期');
  const caseNumber = String(formData.get('caseNumber') || '').trim() || null;
  const intakeDate = parseOptionalDate(formData, 'intakeDate', '收案日期');
  const closureDate = parseOptionalDate(formData, 'closureDate', '結案日期');
  const closureReason = parseClosureReason(formData);
  const closureNotes = String(formData.get('closureNotes') || '').trim() || null;
  const diagnosisDate = parseOptionalDate(formData, 'diagnosisDate', '確診日期');
  const bankPaymentCode = String(formData.get('bankPaymentCode') || '').trim() || null;
  const paymentAddress = String(formData.get('paymentAddress') || '').trim() || null;
  const assessmentHistory = parseAssessmentHistoryFormData(formData);
  const cdrLevel = latestCdrLevel(assessmentHistory.cdrAssessmentRecords) ?? (String(formData.get('cdrLevel') || '') || null);
  const cmsLevel = String(formData.get('cmsLevel') || '') || null;
  const siteAssessment = latestSiteAssessment(assessmentHistory.siteAssessmentRecords) ?? parseSiteAssessment(formData);
  const caseSource = String(formData.get('caseSource') || '').trim() || null;
  const followUpHospital = String(formData.get('followUpHospital') || '').trim() || null;
  const bd03Quota = parseOptionalDecimal(formData, 'bd03Quota', 'BD03額度');
  const welfareStatus = parseWelfareStatus(formData.get('welfareStatus'));
  const isSelfFunded = formData.get('isSelfFunded') === 'on';
  const isForeign = formData.get('isForeign') === 'on';
  const notes = String(formData.get('notes') || '') || null;
  const emergencyName = String(formData.get('emergencyName') || '') || null;
  const emergencyPhone = String(formData.get('emergencyPhone') || '') || null;
  const emergencyRelation = String(formData.get('emergencyRelation') || '') || null;
  const npiqAssessments = parseNpiqAssessments(formData);
  const diagnosisCertificates = parseDiagnosisCertificates(formData);
  const { records: careVisitRecords } = parseCareVisitRecords(formData);
  const { records: satisfactionSurveys } = parseSatisfactionSurveys(formData);
  const { records: caregiverBurdenScales } = parseCaregiverBurdenScales(formData);
  const hasClosureInfo = validateClosureFields({ closureDate, closureReason, closureNotes });

  const createdElder = await prisma.$transaction(async (tx) => {
    if (!hasClosureInfo) {
      await lockElderRegistry(tx, siteId);
      await assertCaseNumberAvailable(tx, siteId, caseNumber);
    }
    return tx.elder.create({
      data: {
        siteId,
        name,
        gender,
        birthDate,
        caseNumber,
        intakeDate,
        closureDate,
        closureReason,
        closureNotes,
        diagnosisDate,
        bankPaymentCode,
        paymentAddress,
        cdrLevel,
        cmsLevel,
        siteAssessment,
        caseSource,
        followUpHospital,
        bd03Quota,
        welfareStatus,
        staticInterests: parseInterestValues(formData, 'staticInterests', 'staticInterestsOther'),
        dynamicInterests: parseInterestValues(formData, 'dynamicInterests', 'dynamicInterestsOther'),
        feeOverrides: getFeeOverrides(formData),
        isLivingAlone: formData.get('isLivingAlone') === 'on',
        isSelfFunded,
        isForeign,
        isActive: !hasClosureInfo,
        notes,
        emergencyContact:
          emergencyName || emergencyPhone || emergencyRelation
            ? { name: emergencyName, phone: emergencyPhone, relation: emergencyRelation }
            : Prisma.JsonNull,
        careVisitRecords,
        satisfactionSurveys,
        caregiverBurdenScales,
        cdrAssessmentRecords: assessmentHistory.cdrAssessmentRecords,
        siteAssessmentRecords: assessmentHistory.siteAssessmentRecords,
        adlAssessmentRecords: assessmentHistory.adlAssessmentRecords,
        iadlAssessmentRecords: assessmentHistory.iadlAssessmentRecords,
        npiqAssessments: npiqAssessments.length
          ? {
              create: npiqAssessments.map((assessment) => ({
                siteId,
                assessedAt: assessment.assessedAt,
                score: assessment.score,
                notes: assessment.notes,
              })),
            }
          : undefined,
        diagnosisCertificates: diagnosisCertificates.length
          ? {
              create: diagnosisCertificates.map((certificate) => ({
                siteId,
                documentDate: certificate.documentDate,
                notes: certificate.notes,
              })),
            }
          : undefined,
      },
      select: {
        id: true,
      },
    });
  }, BILLING_TX);

  revalidatePath(`/${siteId}/elders`);
  revalidatePath(`/${siteId}/elders/assessment-scales`);
  if (postCreateAction === 'sign') {
    redirect(`/${siteId}/elders/${createdElder.id}/service-application`);
  }
  redirect(`/${siteId}/elders`);
}

// 主檔只寫自己表單有的欄位。CDR / CMS / 據點評估、NPI、診斷書、關懷訪視、滿意度、
// 照顧者負荷與各項量表歷程都在「據點評估」頁維護（updateElderAssessmentTracking 等），
// 這裡若一併覆寫，只改個聯絡電話也會把那些紀錄清掉。
export async function updateElder(siteId: string, elderId: string, formData: FormData) {
  const user = await requireUser();
  guard(siteId, user);

  await prisma.$transaction(async (tx) => {
    await lockElderRegistry(tx, siteId);
    // 鎖住這位長者後才比對畫面版本，比對完到寫入之間不會被別人插進來。
    await tx.$queryRaw`SELECT id FROM elders WHERE id = ${elderId}::uuid FOR UPDATE`;
    const existing = await tx.elder.findUnique({ where: { id: elderId } });
    if (!existing || existing.siteId !== siteId) throw new Error('長者不存在');
    // 整張主檔一起送出，舊畫面會把別人剛做的結案、返案或修改寫回原樣。
    if (formData.get('masterVersion') !== elderMasterVersion(existing)) throw new Error(ELDER_MASTER_STALE_MESSAGE);

    const name = String(formData.get('name') || '').trim();
    if (!name) throw new Error('姓名為必填');

    const birthDate = parseOptionalDate(formData, 'birthDate', '出生日期');
    const closureDate = parseOptionalDate(formData, 'closureDate', '結案日期');
    const closureReason = parseClosureReason(formData);
    let closureNotes = String(formData.get('closureNotes') || '').trim() || null;
    let notes = String(formData.get('notes') || '') || null;
    const emergencyName = String(formData.get('emergencyName') || '') || null;
    const emergencyPhone = String(formData.get('emergencyPhone') || '') || null;
    const emergencyRelation = String(formData.get('emergencyRelation') || '') || null;
    // 舊版匯入返案只清了日期與原因，在案長者身上留著結案備註而存不了檔：原樣送回時併入個案備註。
    const unifyLines = (text: string | null) => text?.replace(/\r\n/g, '\n').trim() ?? null;
    if (
      existing.isActive &&
      !existing.closureDate &&
      !existing.closureReason &&
      !closureDate &&
      !closureReason &&
      closureNotes &&
      unifyLines(closureNotes) === unifyLines(existing.closureNotes)
    ) {
      notes = archiveClosureRecord(notes, { closureDate: null, closureReason: null, closureNotes });
      closureNotes = null;
    }
    const hasClosureInfo = validateClosureFields({ closureDate, closureReason, closureNotes });
    const hadClosureInfo = Boolean(existing.closureDate || existing.closureReason || existing.closureNotes);
    const nextIsActive = hasClosureInfo ? false : hadClosureInfo ? true : existing.isActive;
    const caseNumber = String(formData.get('caseNumber') || '').trim() || null;
    // 只擋「新佔用」案號（改號或返案）；原本就重複的在案資料仍可修改其他欄位。
    if (nextIsActive && (!existing.isActive || caseNumber !== existing.caseNumber)) {
      await assertCaseNumberAvailable(tx, siteId, caseNumber, elderId);
    }
    const intakeDate = parseOptionalDate(formData, 'intakeDate', '收案日期');
    // 返案會覆寫收案日與結案資料：原服務期間另外保留，過去月份的報表才不會漏人。
    const serviceHistory = archiveServicePeriod(existing, { intakeDate, closureDate });
    const welfareStatusHistory = parseWelfareStatusHistory(formData);
    // 身份別欄位存「今天適用」的值：有切換紀錄時以紀錄為準，讓畫面重新整理後和記帳用的值一致。
    const nextWelfareStatus = resolveWelfareStatusAsOf(parseWelfareStatus(formData.get('welfareStatus')), welfareStatusHistory, todayTW());
    const welfareStatusChanged =
      nextWelfareStatus !== (existing.welfareStatus ?? null) ||
      JSON.stringify(welfareStatusHistory) !== JSON.stringify(normalizeWelfareStatusHistory(existing.welfareStatusHistory));

    await tx.elder.update({
      where: { id: elderId },
      data: {
        name,
        gender: String(formData.get('gender') || '') || null,
        birthDate,
        caseNumber,
        intakeDate,
        closureDate,
        closureReason,
        closureNotes,
        ...(serviceHistory ? { serviceHistory } : {}),
        diagnosisDate: parseOptionalDate(formData, 'diagnosisDate', '確診日期'),
        bankPaymentCode: String(formData.get('bankPaymentCode') || '').trim() || null,
        paymentAddress: String(formData.get('paymentAddress') || '').trim() || null,
        caseSource: String(formData.get('caseSource') || '').trim() || null,
        followUpHospital: String(formData.get('followUpHospital') || '').trim() || null,
        bd03Quota: parseOptionalDecimal(formData, 'bd03Quota', 'BD03額度'),
        welfareStatus: nextWelfareStatus,
        welfareStatusHistory,
        staticInterests: parseInterestValues(formData, 'staticInterests', 'staticInterestsOther'),
        dynamicInterests: parseInterestValues(formData, 'dynamicInterests', 'dynamicInterestsOther'),
        feeOverrides: getFeeOverrides(formData),
        isLivingAlone: formData.get('isLivingAlone') === 'on',
        isSelfFunded: formData.get('isSelfFunded') === 'on',
        isForeign: formData.get('isForeign') === 'on',
        isActive: nextIsActive,
        notes,
        emergencyContact:
          emergencyName || emergencyPhone || emergencyRelation
            ? { name: emergencyName, phone: emergencyPhone, relation: emergencyRelation }
            : Prisma.JsonNull,
      },
    });

    // 身份別真的變了：當月若已登記過的交通自付額要跟著換，不是只有之後新登記的才對；
    // 已鎖定的月份維持凍結（不在這裡重算），之後解鎖重算會依切換紀錄正確分段。
    if (welfareStatusChanged) {
      const month = todayTW().slice(0, 7);
      if (!(await getActiveMonthlyLock(siteId, month, 'finance', tx))) {
        await recalcMonthTransportCharges(tx, siteId, month);
      }
    }
  }, BILLING_TX);

  revalidatePath(`/${siteId}/elders`);
  revalidatePath(`/${siteId}/elders/${elderId}`);
  revalidatePath(`/${siteId}/fees`);
}

export async function uploadElderSignedDocument(siteId: string, elderId: string, formData: FormData) {
  const user = await requireUser();
  guard(siteId, user);

  const existing = await prisma.elder.findUnique({
    where: { id: elderId },
    select: {
      id: true,
      siteId: true,
    },
  });
  if (!existing || existing.siteId !== siteId) throw new Error('長者不存在');

  const documentType = parseSignedDocumentType(formData.get('signedDocumentType'));
  const signedAt = parseOptionalDate(formData, 'signedDocumentSignedAt', '簽署日期');
  if (!signedAt) throw new Error('請填寫簽署日期');
  const photos = await parseSignedDocumentPhotos(formData);
  const note = String(formData.get('signedDocumentNote') || '').trim();
  if (note.length > 300) throw new Error('備註不可超過 300 字');

  const nextRecord = {
    id: crypto.randomUUID(),
    documentType,
    signedAt: signedAt.toISOString().split('T')[0],
    photos,
    note,
    uploadedAt: new Date().toISOString(),
    uploadedBy: user.id,
    uploadedByName: user.name,
  };
  await prisma.auditLog.create({
    data: {
      siteId,
      userId: user.id,
      userName: user.name,
      userRole: user.role,
      action: 'elder.signed_document.upload',
      targetType: 'elder.signed_document_upload',
      targetId: elderId,
      metadata: nextRecord as Prisma.InputJsonValue,
      severity: 'info',
    },
  });

  revalidatePath(`/${siteId}/elders`);
  revalidatePath(`/${siteId}/elders/${elderId}`);
}

type TrackingOutcome =
  | { conflict: string }
  | {
      conflict?: undefined;
      deletedCareVisits: CareVisitRecord[];
      deletedSatisfactionSurveys: SatisfactionSurveyRecord[];
      deletedCaregiverBurdenScales: CaregiverBurdenScaleRecord[];
      deletedAssessments: ReturnType<typeof parseAssessmentHistoryFormData>['deletedRecords'];
    };

export async function updateElderAssessmentTracking(
  siteId: string,
  elderId: string,
  formData: FormData
): Promise<{ errorMessage: string } | void> {
  const user = await requireUser();
  guard(siteId, user);

  // 每個區塊的儲存鈕只寫自己的欄位；畫面最下方的「儲存評估紀錄」才是全部（all）。
  // 舊版畫面送出整張表單時，別的區塊若停在舊資料，就會把同事剛存的內容蓋掉。
  const section = parseAssessmentSection(formData.get('section'));
  const wants = (name: AssessmentSectionName) => section === 'all' || section === name;

  const outcome = await prisma.$transaction(async (tx): Promise<TrackingOutcome> => {
    // 同一位長者的評估儲存一次只跑一個，讀到的現值才不會在寫入前被別人改掉。
    await tx.$queryRaw`SELECT id FROM elders WHERE id = ${elderId}::uuid FOR UPDATE`;
    const existing = await tx.elder.findUnique({
      where: { id: elderId },
      include: { npiqAssessments: true, diagnosisCertificates: true },
    });
    if (!existing || existing.siteId !== siteId) throw new Error('長者不存在');

    const data: Prisma.ElderUpdateInput = {};
    let deletedCareVisits: CareVisitRecord[] = [];
    let deletedSatisfactionSurveys: SatisfactionSurveyRecord[] = [];
    let deletedCaregiverBurdenScales: CaregiverBurdenScaleRecord[] = [];
    let deletedAssessments: ReturnType<typeof parseAssessmentHistoryFormData>['deletedRecords'] = [];

    if (wants('npiq')) {
      const npiqPlan = planHistorySync(
        parseNpiqRows(formData),
        existing.npiqAssessments.map((row) => ({
          id: row.id,
          value: { date: formatDateInput(row.assessedAt), score: row.score, notes: row.notes ?? '' },
        })),
        canonNpiq
      );
      const certificatePlan = planHistorySync(
        parseCertificateRows(formData),
        existing.diagnosisCertificates.map((row) => ({
          id: row.id,
          value: { date: formatDateInput(row.documentDate), notes: row.notes ?? '' },
        })),
        canonCertificate
      );
      if (npiqPlan.conflicts.length > 0 || certificatePlan.conflicts.length > 0) {
        return { conflict: HISTORY_CONFLICT_MESSAGE };
      }

      const day = (date: string) => new Date(`${date}T00:00:00.000Z`);
      data.npiqAssessments = {
        ...(npiqPlan.deletes.length > 0 ? { deleteMany: { id: { in: npiqPlan.deletes } } } : {}),
        update: npiqPlan.updates.map(({ id, value }) => ({
          where: { id },
          data: { assessedAt: day(value.date), score: value.score, notes: value.notes || null },
        })),
        create: npiqPlan.creates.map((value) => ({
          siteId,
          assessedAt: day(value.date),
          score: value.score,
          notes: value.notes || null,
        })),
      };
      data.diagnosisCertificates = {
        ...(certificatePlan.deletes.length > 0 ? { deleteMany: { id: { in: certificatePlan.deletes } } } : {}),
        update: certificatePlan.updates.map(({ id, value }) => ({
          where: { id },
          data: { documentDate: day(value.date), notes: value.notes || null },
        })),
        create: certificatePlan.creates.map((value) => ({
          siteId,
          documentDate: day(value.date),
          notes: value.notes || null,
        })),
      };
    }

    if (wants('careVisit')) {
      const parsed = parseCareVisitRecords(
        formData,
        normalizeCareVisitRecords(existing.careVisitRecords, { includeDeleted: true }),
        user
      );
      data.careVisitRecords = parsed.records;
      deletedCareVisits = parsed.deletedRecords;
    }

    if (wants('feedback')) {
      const satisfaction = parseSatisfactionSurveys(
        formData,
        normalizeSatisfactionSurveyRecords(existing.satisfactionSurveys, { includeDeleted: true }),
        user
      );
      const burden = parseCaregiverBurdenScales(
        formData,
        normalizeCaregiverBurdenScaleRecords(existing.caregiverBurdenScales, { includeDeleted: true }),
        user
      );
      data.satisfactionSurveys = satisfaction.records;
      data.caregiverBurdenScales = burden.records;
      deletedSatisfactionSurveys = satisfaction.deletedRecords;
      deletedCaregiverBurdenScales = burden.deletedRecords;
    }

    if (wants('level')) {
      const assessmentHistory = parseAssessmentHistoryFormData(
        formData,
        {
          cdrAssessmentRecords: normalizeCdrAssessmentRecords(existing.cdrAssessmentRecords, { includeDeleted: true }),
          siteAssessmentRecords: normalizeSiteAssessmentRecords(existing.siteAssessmentRecords, { includeDeleted: true }),
          adlAssessmentRecords: normalizeAdlAssessmentRecords(existing.adlAssessmentRecords, { includeDeleted: true }),
          iadlAssessmentRecords: normalizeIadlAssessmentRecords(existing.iadlAssessmentRecords, { includeDeleted: true }),
        },
        user
      );
      data.cdrLevel = masterScoreAfterSave(
        existing.cdrLevel,
        latestCdrLevel(normalizeCdrAssessmentRecords(existing.cdrAssessmentRecords)),
        latestCdrLevel(assessmentHistory.cdrAssessmentRecords)
      );
      data.siteAssessment = masterScoreAfterSave(
        existing.siteAssessment,
        latestSiteAssessment(normalizeSiteAssessmentRecords(existing.siteAssessmentRecords)),
        latestSiteAssessment(assessmentHistory.siteAssessmentRecords)
      );
      data.cdrAssessmentRecords = assessmentHistory.cdrAssessmentRecords;
      data.siteAssessmentRecords = assessmentHistory.siteAssessmentRecords;
      data.adlAssessmentRecords = assessmentHistory.adlAssessmentRecords;
      data.iadlAssessmentRecords = assessmentHistory.iadlAssessmentRecords;
      deletedAssessments = assessmentHistory.deletedRecords;
    }

    if (wants('cms')) {
      const submitted = String(formData.get('cmsLevel') || '').trim();
      const opened = String(formData.get('cmsBase') || '').trim();
      const current = existing.cmsLevel ?? '';
      if (submitted !== opened && submitted !== current) {
        if (current !== opened) return { conflict: CMS_CONFLICT_MESSAGE };
        data.cmsLevel = submitted || null;
      }
    }

    if (Object.keys(data).length > 0) {
      await tx.elder.update({ where: { id: elderId }, data });
    }
    return { deletedCareVisits, deletedSatisfactionSurveys, deletedCaregiverBurdenScales, deletedAssessments };
  });

  if (outcome.conflict !== undefined) return { errorMessage: outcome.conflict };

  const { deletedCareVisits, deletedSatisfactionSurveys, deletedCaregiverBurdenScales, deletedAssessments } = outcome;
  const deletedCounts = {
    careVisits: deletedCareVisits.length,
    satisfactionSurveys: deletedSatisfactionSurveys.length,
    caregiverBurdenScales: deletedCaregiverBurdenScales.length,
    assessments: deletedAssessments.length,
  };
  const totalDeletedCount = Object.values(deletedCounts).reduce((sum, count) => sum + count, 0);
  if (totalDeletedCount > 0) {
    await writeAuditLog({
      action: 'elder.assessment_record.soft_delete',
      siteId,
      user,
      targetType: 'elder',
      targetId: elderId,
      metadata: {
        deletedCounts,
        careVisitDates: deletedCareVisits.map((record) => record.visitedAt),
        satisfactionDates: deletedSatisfactionSurveys.map((record) => record.surveyedAt),
        caregiverBurdenDates: deletedCaregiverBurdenScales.map((record) => record.assessedAt),
        assessmentRecords: deletedAssessments,
      },
      severity: 'warning',
    });
  }

  revalidatePath(`/${siteId}/elders/assessment-scales`);
  revalidatePath(`/${siteId}/elders/${elderId}`);
}

export async function updateElderCareVisits(siteId: string, elderId: string, formData: FormData) {
  const user = await requireUser();
  guard(siteId, user);

  const deletedCareVisits = await prisma.$transaction(async (tx) => {
    // 和據點評估的儲存一樣鎖住這位長者：兩台裝置同時按儲存時，後者要讀得到前者剛寫入的紀錄。
    await tx.$queryRaw`SELECT id FROM elders WHERE id = ${elderId}::uuid FOR UPDATE`;
    const existing = await tx.elder.findUnique({ where: { id: elderId } });
    if (!existing || existing.siteId !== siteId) throw new Error('長者不存在');

    const { records: careVisitRecords, deletedRecords } = parseCareVisitRecords(
      formData,
      normalizeCareVisitRecords(existing.careVisitRecords, { includeDeleted: true }),
      user
    );
    await tx.elder.update({ where: { id: elderId }, data: { careVisitRecords } });
    return deletedRecords;
  });

  if (deletedCareVisits.length > 0) {
    await writeAuditLog({
      action: 'elder.care_visit.soft_delete',
      siteId,
      user,
      targetType: 'elder',
      targetId: elderId,
      metadata: { deletedCount: deletedCareVisits.length, deletedDates: deletedCareVisits.map((record) => record.visitedAt) },
      severity: 'warning',
    });
  }

  revalidatePath(`/${siteId}/elders/care-visits`);
  revalidatePath(`/${siteId}/elders`);
  revalidatePath(`/${siteId}/elders/${elderId}`);
  revalidatePath(`/${siteId}`);
}

export async function restoreElderAssessmentRecord(siteId: string, elderId: string, formData: FormData) {
  const user = await requireUser();
  guard(siteId, user);
  assertSuperAdmin(user);

  const recordType = parseRestoreRecordType(formData.get('recordType'));
  const recordId = String(formData.get('recordId') || '').trim();
  if (!recordId) throw new Error('缺少要復原的紀錄 ID');

  const restoredRecord = await prisma.$transaction(async (tx) => {
    // 紀錄清單是整份覆寫：和一般儲存鎖同一位長者、鎖到之後才讀，才不會蓋掉別人剛存的紀錄。
    await tx.$queryRaw`SELECT id FROM elders WHERE id = ${elderId}::uuid FOR UPDATE`;
    const existing = await tx.elder.findUnique({ where: { id: elderId } });
    if (!existing || existing.siteId !== siteId) throw new Error('長者不存在');

    let restoredRecord: RestorableAssessmentRecord;
    const data: Prisma.ElderUpdateInput = {};

    if (recordType === 'careVisit') {
      const result = restoreRecordById(normalizeCareVisitRecords(existing.careVisitRecords, { includeDeleted: true }), recordId);
      data.careVisitRecords = result.nextRecords;
      restoredRecord = result.restoredRecord;
    } else if (recordType === 'satisfaction') {
      const result = restoreRecordById(normalizeSatisfactionSurveyRecords(existing.satisfactionSurveys, { includeDeleted: true }), recordId);
      data.satisfactionSurveys = result.nextRecords;
      restoredRecord = result.restoredRecord;
    } else if (recordType === 'caregiverBurden') {
      const result = restoreRecordById(normalizeCaregiverBurdenScaleRecords(existing.caregiverBurdenScales, { includeDeleted: true }), recordId);
      data.caregiverBurdenScales = result.nextRecords;
      restoredRecord = result.restoredRecord;
    } else if (recordType === 'cdr') {
      const result = restoreRecordById(normalizeCdrAssessmentRecords(existing.cdrAssessmentRecords, { includeDeleted: true }), recordId);
      data.cdrAssessmentRecords = result.nextRecords;
      data.cdrLevel = latestCdrLevel(result.nextRecords) ?? existing.cdrLevel;
      restoredRecord = result.restoredRecord;
    } else if (recordType === 'siteAssessment') {
      const result = restoreRecordById(normalizeSiteAssessmentRecords(existing.siteAssessmentRecords, { includeDeleted: true }), recordId);
      data.siteAssessmentRecords = result.nextRecords;
      data.siteAssessment = latestSiteAssessment(result.nextRecords) ?? existing.siteAssessment;
      restoredRecord = result.restoredRecord;
    } else if (recordType === 'adl') {
      const result = restoreRecordById(normalizeAdlAssessmentRecords(existing.adlAssessmentRecords, { includeDeleted: true }), recordId);
      data.adlAssessmentRecords = result.nextRecords;
      restoredRecord = result.restoredRecord;
    } else {
      const result = restoreRecordById(normalizeIadlAssessmentRecords(existing.iadlAssessmentRecords, { includeDeleted: true }), recordId);
      data.iadlAssessmentRecords = result.nextRecords;
      restoredRecord = result.restoredRecord;
    }

    await tx.elder.update({ where: { id: elderId }, data });
    return restoredRecord;
  });
  await writeAuditLog({
    action: 'elder.assessment_record.restore',
    siteId,
    user,
    targetType: 'elder',
    targetId: elderId,
    metadata: {
      recordType,
      recordId,
      restoredRecord,
    },
    severity: 'info',
  });

  revalidatePath(`/${siteId}/elders/assessment-scales`);
  revalidatePath(`/${siteId}/elders/${elderId}`);
  revalidatePath(`/${siteId}/elders/${elderId}/care-visits/print`);
}

export async function deleteElder(siteId: string, elderId: string) {
  const user = await requireUser();
  guard(siteId, user);

  const existing = await prisma.elder.findUnique({ where: { id: elderId } });
  if (!existing || existing.siteId !== siteId) throw new Error('長者不存在');

  // 軟刪除：改為 isActive = false
  await prisma.elder.update({ where: { id: elderId }, data: { isActive: false } });

  revalidatePath(`/${siteId}/elders`);
}

export async function requestElderDeletion(siteId: string, elderId: string) {
  const user = await requireUser();
  guard(siteId, user);

  const elder = await prisma.elder.findUnique({ where: { id: elderId } });
  if (!elder || elder.siteId !== siteId) throw new Error('長者不存在');

  const marker = elderDeleteMarker(elderId);
  const pendingRequest = await prisma.trackingItem.findFirst({
    where: {
      siteId,
      category: ELDER_DELETE_REQUEST_CATEGORY,
      status: { in: ['pending', 'in_progress'] },
      description: { contains: marker },
    },
  });

  if (!pendingRequest) {
    await prisma.trackingItem.create({
      data: {
        siteId,
        title: `刪除申請｜${elder.name}`,
        category: ELDER_DELETE_REQUEST_CATEGORY,
        description: `${marker}\n長者姓名：${elder.name}\n申請人：${user.name}\n狀態：待超級管理員審查`,
        progress: 0,
        status: 'pending',
      },
    });
  }

  revalidatePath(`/${siteId}/elders`);
  revalidatePath(`/${siteId}/elders/${elderId}`);
  revalidatePath(`/${siteId}/tracking`);
}

export async function approveElderDeletion(siteId: string, elderId: string) {
  const user = await requireUser();
  guard(siteId, user);
  assertSuperAdmin(user);

  const elder = await prisma.elder.findUnique({ where: { id: elderId } });
  if (!elder || elder.siteId !== siteId) throw new Error('長者不存在');

  const marker = elderDeleteMarker(elderId);
  const request = await prisma.trackingItem.findFirst({
    where: {
      siteId,
      category: ELDER_DELETE_REQUEST_CATEGORY,
      status: { in: ['pending', 'in_progress'] },
      description: { contains: marker },
    },
  });

  await prisma.$transaction([
    prisma.elder.update({
      where: { id: elderId },
      data: { isActive: false },
    }),
    ...(request
      ? [
          prisma.trackingItem.update({
            where: { id: request.id },
            data: {
              progress: 100,
              status: 'done',
              description: `${request.description || marker}\n審查結果：已核准停用\n審查人：${user.name}`,
            },
          }),
        ]
      : []),
  ]);

  revalidatePath(`/${siteId}/elders`);
  revalidatePath(`/${siteId}/elders/${elderId}`);
  revalidatePath(`/${siteId}/tracking`);
  redirect(`/${siteId}/elders`);
}

export async function rejectElderDeletion(siteId: string, elderId: string) {
  const user = await requireUser();
  guard(siteId, user);
  assertSuperAdmin(user);

  const marker = elderDeleteMarker(elderId);
  const request = await prisma.trackingItem.findFirst({
    where: {
      siteId,
      category: ELDER_DELETE_REQUEST_CATEGORY,
      status: { in: ['pending', 'in_progress'] },
      description: { contains: marker },
    },
  });
  if (!request) throw new Error('找不到待審查的刪除申請');

  await prisma.trackingItem.update({
    where: { id: request.id },
    data: {
      progress: 0,
      status: 'done',
      description: `${request.description || marker}\n審查結果：已駁回\n審查人：${user.name}`,
    },
  });

  revalidatePath(`/${siteId}/elders/${elderId}`);
  revalidatePath(`/${siteId}/tracking`);
}

export async function generateBurdenSurveyLink(
  siteId: string,
  elderId: string
): Promise<{ token: string }> {
  const user = await requireUser();
  guard(siteId, user);

  const elder = await prisma.elder.findUnique({ where: { id: elderId } });
  if (!elder || elder.siteId !== siteId) throw new Error('長者不存在');

  const survey = await prisma.caregiverBurdenSurvey.create({
    data: {
      siteId,
      elderId,
      elderName: elder.name,
    },
  });

  revalidatePath(`/${siteId}/elders/caregiver-burden-scales`);
  return { token: survey.token };
}
