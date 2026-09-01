'use server';

import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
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
import { parseWelfareStatus } from '@/lib/transport-billing';
import { buildClosureReason } from '@/lib/elder-closure';
import { parseInterestValues } from '@/lib/elder-interests';
import { parseDateInput } from '@/lib/date-utils';
import { SITE_ASSESSMENT_OPTIONS, type SiteAssessmentGrade } from '@/lib/elder-support';
import {
  latestCdrLevel,
  latestSiteAssessment,
  parseAssessmentHistoryFormData,
} from '@/lib/elder-assessment-form';
import {
  normalizeCaregiverBurdenScaleRecords,
  normalizeCareVisitRecords,
  normalizeSatisfactionSurveyRecords,
  type CaregiverBurdenScaleRecord,
  type CareVisitRecord,
  type SatisfactionSurveyRecord,
} from '@/lib/elder-care';
import { writeAuditLog } from '@/lib/audit-log';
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

function parseCareVisitRecords(
  formData: FormData,
  existingRecords: CareVisitRecord[] = [],
  user?: Awaited<ReturnType<typeof requireUser>>
): { records: CareVisitRecord[]; deletedRecords: CareVisitRecord[] } {
  const ids = getFormValueList(formData, 'careVisitId');
  const dates = getFormValueList(formData, 'careVisitDate');
  const notes = getFormValueList(formData, 'careVisitNote');
  const deletedFlags = getFormValueList(formData, 'careVisitDeleted');
  const deleteReasons = getFormValueList(formData, 'careVisitDeleteReason');
  const existingById = new Map(existingRecords.flatMap((record) => (record.id ? [[record.id, record]] : [])));
  const rowCount = Math.max(ids.length, dates.length, notes.length, deletedFlags.length, deleteReasons.length);

  const rows: CareVisitRecord[] = [];
  const deletedRecords: CareVisitRecord[] = [];
  for (let index = 0; index < rowCount; index += 1) {
    const idValue = ids[index] || crypto.randomUUID();
    const previous = existingById.get(idValue);
    const dateValue = dates[index] || previous?.visitedAt || '';
    const noteValue = notes[index] || previous?.note || '';
    const submittedDeleteFlag = deletedFlags[index];
    const isDeleted = submittedDeleteFlag === '1' || (!ids.includes(idValue) && Boolean(previous?.deletedAt));
    if (!dateValue && !noteValue) continue;

    const visitedAt = parseDateInput(dateValue, `關懷訪視第 ${index + 1} 筆日期`);
    if (!visitedAt) throw new Error(`關懷訪視第 ${index + 1} 筆日期為必填`);
    if (!noteValue.trim()) throw new Error(`關懷訪視第 ${index + 1} 筆內容為必填`);

    const nextRecord: CareVisitRecord = {
      id: idValue,
      visitedAt: dateValue,
      note: noteValue.trim(),
    };

    if (isDeleted) {
      nextRecord.deletedAt = previous?.deletedAt || new Date().toISOString();
      nextRecord.deletedBy = previous?.deletedBy || user?.id;
      nextRecord.deletedByName = previous?.deletedByName || user?.name;
      nextRecord.deleteReason = previous?.deleteReason || assertDeleteReason(deleteReasons[index] || '', `關懷訪視第 ${index + 1} 筆`);
      if (!previous?.deletedAt) deletedRecords.push(nextRecord);
    }

    rows.push(nextRecord);
  }

  for (const existing of existingRecords) {
    if (existing.id && ids.includes(existing.id)) continue;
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
    const idValue = ids[index] || crypto.randomUUID();
    const previous = existingById.get(idValue);
    const dateValue = dates[index] || previous?.surveyedAt || '';
    const scoreValue = scores[index] || (typeof previous?.score === 'number' ? String(previous.score) : '');
    const noteValue = notes[index] || previous?.note || '';
    const isDeleted = deletedFlags[index] === '1' || (!ids.includes(idValue) && Boolean(previous?.deletedAt));
    if (!dateValue && !scoreValue && !noteValue) continue;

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

    if (isDeleted) {
      nextRecord.deletedAt = previous?.deletedAt || new Date().toISOString();
      nextRecord.deletedBy = previous?.deletedBy || user?.id;
      nextRecord.deletedByName = previous?.deletedByName || user?.name;
      nextRecord.deleteReason = previous?.deleteReason || assertDeleteReason(deleteReasons[index] || '', `滿意度調查第 ${index + 1} 筆`);
      if (!previous?.deletedAt) deletedRecords.push(nextRecord);
    }

    rows.push(nextRecord);
  }

  for (const existing of existingRecords) {
    if (existing.id && ids.includes(existing.id)) continue;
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
    const idValue = ids[index] || crypto.randomUUID();
    const previous = existingById.get(idValue);
    const dateValue = dates[index] || previous?.assessedAt || '';
    const scoreValue = scores[index] || (typeof previous?.score === 'number' ? String(previous.score) : '');
    const noteValue = notes[index] || previous?.note || '';
    const isDeleted = deletedFlags[index] === '1' || (!ids.includes(idValue) && Boolean(previous?.deletedAt));
    if (!dateValue && !scoreValue && !noteValue) continue;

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

    if (isDeleted) {
      nextRecord.deletedAt = previous?.deletedAt || new Date().toISOString();
      nextRecord.deletedBy = previous?.deletedBy || user?.id;
      nextRecord.deletedByName = previous?.deletedByName || user?.name;
      nextRecord.deleteReason = previous?.deleteReason || assertDeleteReason(deleteReasons[index] || '', `照顧者負荷量表第 ${index + 1} 筆`);
      if (!previous?.deletedAt) deletedRecords.push(nextRecord);
    }

    rows.push(nextRecord);
  }

  for (const existing of existingRecords) {
    if (existing.id && ids.includes(existing.id)) continue;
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

  const createdElder = await prisma.elder.create({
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
        emergencyName || emergencyPhone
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

  revalidatePath(`/${siteId}/elders`);
  revalidatePath(`/${siteId}/elders/assessment-scales`);
  if (postCreateAction === 'sign') {
    redirect(`/${siteId}/elders/${createdElder.id}/service-application`);
  }
  redirect(`/${siteId}/elders`);
}

export async function updateElder(siteId: string, elderId: string, formData: FormData) {
  const user = await requireUser();
  guard(siteId, user);

  const existing = await prisma.elder.findUnique({ where: { id: elderId } });
  if (!existing || existing.siteId !== siteId) throw new Error('長者不存在');

  const name = String(formData.get('name') || '').trim();
  if (!name) throw new Error('姓名為必填');

  const birthDate = parseOptionalDate(formData, 'birthDate', '出生日期');
  const closureDate = parseOptionalDate(formData, 'closureDate', '結案日期');
  const closureReason = parseClosureReason(formData);
  const closureNotes = String(formData.get('closureNotes') || '').trim() || null;
  const emergencyName = String(formData.get('emergencyName') || '') || null;
  const emergencyPhone = String(formData.get('emergencyPhone') || '') || null;
  const emergencyRelation = String(formData.get('emergencyRelation') || '') || null;
  const npiqAssessments = parseNpiqAssessments(formData);
  const diagnosisCertificates = parseDiagnosisCertificates(formData);
  const { records: satisfactionSurveys } = parseSatisfactionSurveys(
    formData,
    normalizeSatisfactionSurveyRecords(existing.satisfactionSurveys, { includeDeleted: true }),
    user
  );
  const { records: caregiverBurdenScales } = parseCaregiverBurdenScales(
    formData,
    normalizeCaregiverBurdenScaleRecords(existing.caregiverBurdenScales, { includeDeleted: true }),
    user
  );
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
  const hasClosureInfo = validateClosureFields({ closureDate, closureReason, closureNotes });
  const hadClosureInfo = Boolean(existing.closureDate || existing.closureReason || existing.closureNotes);
  const nextIsActive = hasClosureInfo ? false : hadClosureInfo ? true : existing.isActive;

  await prisma.elder.update({
    where: { id: elderId },
    data: {
      name,
      gender: String(formData.get('gender') || '') || null,
      birthDate,
      caseNumber: String(formData.get('caseNumber') || '').trim() || null,
      intakeDate: parseOptionalDate(formData, 'intakeDate', '收案日期'),
      closureDate,
      closureReason,
      closureNotes,
      diagnosisDate: parseOptionalDate(formData, 'diagnosisDate', '確診日期'),
      bankPaymentCode: String(formData.get('bankPaymentCode') || '').trim() || null,
      paymentAddress: String(formData.get('paymentAddress') || '').trim() || null,
      cdrLevel: latestCdrLevel(assessmentHistory.cdrAssessmentRecords) ?? (String(formData.get('cdrLevel') || '') || null),
      cmsLevel: String(formData.get('cmsLevel') || '') || null,
      siteAssessment: latestSiteAssessment(assessmentHistory.siteAssessmentRecords) ?? parseSiteAssessment(formData),
      caseSource: String(formData.get('caseSource') || '').trim() || null,
      followUpHospital: String(formData.get('followUpHospital') || '').trim() || null,
      bd03Quota: parseOptionalDecimal(formData, 'bd03Quota', 'BD03額度'),
      welfareStatus: parseWelfareStatus(formData.get('welfareStatus')),
      staticInterests: parseInterestValues(formData, 'staticInterests', 'staticInterestsOther'),
      dynamicInterests: parseInterestValues(formData, 'dynamicInterests', 'dynamicInterestsOther'),
      feeOverrides: getFeeOverrides(formData),
      isLivingAlone: formData.get('isLivingAlone') === 'on',
      isSelfFunded: formData.get('isSelfFunded') === 'on',
      isForeign: formData.get('isForeign') === 'on',
      isActive: nextIsActive,
      notes: String(formData.get('notes') || '') || null,
      emergencyContact:
        emergencyName || emergencyPhone
          ? { name: emergencyName, phone: emergencyPhone, relation: emergencyRelation }
          : Prisma.JsonNull,
      careVisitRecords:
        formData.has('careVisitDate') || formData.has('careVisitNote')
          ? parseCareVisitRecords(
              formData,
              normalizeCareVisitRecords(existing.careVisitRecords, { includeDeleted: true }),
              user
            ).records
          : existing.careVisitRecords ?? Prisma.JsonNull,
      satisfactionSurveys,
      caregiverBurdenScales,
      cdrAssessmentRecords:
        formData.has('cdrAssessmentDate') || formData.has('cdrAssessmentLevel') || formData.has('cdrAssessmentNote')
          ? assessmentHistory.cdrAssessmentRecords
          : normalizeCdrAssessmentRecords(existing.cdrAssessmentRecords),
      siteAssessmentRecords:
        formData.has('siteAssessmentDate') || formData.has('siteAssessmentGrade') || formData.has('siteAssessmentNote')
          ? assessmentHistory.siteAssessmentRecords
          : normalizeSiteAssessmentRecords(existing.siteAssessmentRecords),
      adlAssessmentRecords:
        formData.has('adlAssessmentDate') || formData.has('adlAssessmentScore') || formData.has('adlAssessmentNote')
          ? assessmentHistory.adlAssessmentRecords
          : normalizeAdlAssessmentRecords(existing.adlAssessmentRecords),
      iadlAssessmentRecords:
        formData.has('iadlAssessmentDate') || formData.has('iadlAssessmentScore') || formData.has('iadlAssessmentNote')
          ? assessmentHistory.iadlAssessmentRecords
          : normalizeIadlAssessmentRecords(existing.iadlAssessmentRecords),
      npiqAssessments: {
        deleteMany: {},
        create: npiqAssessments.map((assessment) => ({
          siteId,
          assessedAt: assessment.assessedAt,
          score: assessment.score,
          notes: assessment.notes,
        })),
      },
      diagnosisCertificates: {
        deleteMany: {},
        create: diagnosisCertificates.map((certificate) => ({
          siteId,
          documentDate: certificate.documentDate,
          notes: certificate.notes,
        })),
      },
    },
  });

  revalidatePath(`/${siteId}/elders`);
  revalidatePath(`/${siteId}/elders/${elderId}`);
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

export async function updateElderAssessmentTracking(siteId: string, elderId: string, formData: FormData) {
  const user = await requireUser();
  guard(siteId, user);

  const existing = await prisma.elder.findUnique({
    where: { id: elderId },
    include: {
      npiqAssessments: true,
      diagnosisCertificates: true,
    },
  });
  if (!existing || existing.siteId !== siteId) throw new Error('長者不存在');

  const npiqAssessments = parseNpiqAssessments(formData);
  const diagnosisCertificates = parseDiagnosisCertificates(formData);
  const { records: careVisitRecords, deletedRecords: deletedCareVisits } = parseCareVisitRecords(
    formData,
    normalizeCareVisitRecords(existing.careVisitRecords, { includeDeleted: true }),
    user
  );
  const { records: satisfactionSurveys, deletedRecords: deletedSatisfactionSurveys } = parseSatisfactionSurveys(
    formData,
    normalizeSatisfactionSurveyRecords(existing.satisfactionSurveys, { includeDeleted: true }),
    user
  );
  const { records: caregiverBurdenScales, deletedRecords: deletedCaregiverBurdenScales } = parseCaregiverBurdenScales(
    formData,
    normalizeCaregiverBurdenScaleRecords(existing.caregiverBurdenScales, { includeDeleted: true }),
    user
  );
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

  const cmsLevel = String(formData.get('cmsLevel') || '').trim() || null;

  await prisma.elder.update({
    where: { id: elderId },
    data: {
      cdrLevel: latestCdrLevel(assessmentHistory.cdrAssessmentRecords) ?? existing.cdrLevel,
      cmsLevel,
      siteAssessment: latestSiteAssessment(assessmentHistory.siteAssessmentRecords) ?? existing.siteAssessment,
      careVisitRecords,
      satisfactionSurveys,
      caregiverBurdenScales,
      cdrAssessmentRecords: assessmentHistory.cdrAssessmentRecords,
      siteAssessmentRecords: assessmentHistory.siteAssessmentRecords,
      adlAssessmentRecords: assessmentHistory.adlAssessmentRecords,
      iadlAssessmentRecords: assessmentHistory.iadlAssessmentRecords,
      npiqAssessments: {
        deleteMany: {},
        create: npiqAssessments.map((assessment) => ({
          siteId,
          assessedAt: assessment.assessedAt,
          score: assessment.score,
          notes: assessment.notes,
        })),
      },
      diagnosisCertificates: {
        deleteMany: {},
        create: diagnosisCertificates.map((certificate) => ({
          siteId,
          documentDate: certificate.documentDate,
          notes: certificate.notes,
        })),
      },
    },
  });

  const deletedCounts = {
    careVisits: deletedCareVisits.length,
    satisfactionSurveys: deletedSatisfactionSurveys.length,
    caregiverBurdenScales: deletedCaregiverBurdenScales.length,
    assessments: assessmentHistory.deletedRecords.length,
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
        assessmentRecords: assessmentHistory.deletedRecords,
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

  const existing = await prisma.elder.findUnique({ where: { id: elderId } });
  if (!existing || existing.siteId !== siteId) throw new Error('長者不存在');

  const { records: careVisitRecords, deletedRecords: deletedCareVisits } = parseCareVisitRecords(
    formData,
    normalizeCareVisitRecords(existing.careVisitRecords, { includeDeleted: true }),
    user
  );

  await prisma.elder.update({
    where: { id: elderId },
    data: {
      careVisitRecords,
    },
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

  const existing = await prisma.elder.findUnique({ where: { id: elderId } });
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

  await prisma.elder.update({ where: { id: elderId }, data });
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
