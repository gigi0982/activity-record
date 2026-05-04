'use server';

import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { requireUser } from '@/lib/session';
import { canAccessSite } from '@/lib/auth';
import { parseWelfareStatus } from '@/lib/transport-billing';
import { parseInterestValues } from '@/lib/elder-interests';
import { parseDateInput } from '@/lib/date-utils';
import { SITE_ASSESSMENT_OPTIONS, type SiteAssessmentGrade } from '@/lib/elder-support';
import {
  type CareVisitRecord,
  type SatisfactionSurveyRecord,
  type CaregiverBurdenScaleRecord,
} from '@/lib/elder-care';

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

    const assessedAt = parseDateInput(dateValue, `NPIQ 第 ${index + 1} 筆日期`);
    if (!assessedAt) throw new Error(`NPIQ 第 ${index + 1} 筆日期為必填`);
    if (!scoreValue) throw new Error(`NPIQ 第 ${index + 1} 筆分數為必填`);

    const score = Number(scoreValue);
    if (!Number.isInteger(score) || score < 0) {
      throw new Error(`NPIQ 第 ${index + 1} 筆分數格式錯誤`);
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

function parseCareVisitRecords(formData: FormData): CareVisitRecord[] {
  const dates = getFormValueList(formData, 'careVisitDate');
  const notes = getFormValueList(formData, 'careVisitNote');
  const rowCount = Math.max(dates.length, notes.length);

  const rows: CareVisitRecord[] = [];
  for (let index = 0; index < rowCount; index += 1) {
    const dateValue = dates[index] || '';
    const noteValue = notes[index] || '';
    if (!dateValue && !noteValue) continue;

    const visitedAt = parseDateInput(dateValue, `關懷訪視第 ${index + 1} 筆日期`);
    if (!visitedAt) throw new Error(`關懷訪視第 ${index + 1} 筆日期為必填`);
    if (!noteValue.trim()) throw new Error(`關懷訪視第 ${index + 1} 筆內容為必填`);

    rows.push({
      visitedAt: dateValue,
      note: noteValue.trim(),
    });
  }

  return rows.sort((a, b) => b.visitedAt.localeCompare(a.visitedAt));
}

function parseSatisfactionSurveys(formData: FormData): SatisfactionSurveyRecord[] {
  const dates = getFormValueList(formData, 'satisfactionDate');
  const scores = getFormValueList(formData, 'satisfactionScore');
  const notes = getFormValueList(formData, 'satisfactionNote');
  const rowCount = Math.max(dates.length, scores.length, notes.length);

  const rows: SatisfactionSurveyRecord[] = [];
  for (let index = 0; index < rowCount; index += 1) {
    const dateValue = dates[index] || '';
    const scoreValue = scores[index] || '';
    const noteValue = notes[index] || '';
    if (!dateValue && !scoreValue && !noteValue) continue;

    const surveyedAt = parseDateInput(dateValue, `滿意度調查第 ${index + 1} 筆日期`);
    if (!surveyedAt) throw new Error(`滿意度調查第 ${index + 1} 筆日期為必填`);
    if (!scoreValue) throw new Error(`滿意度調查第 ${index + 1} 筆分數為必填`);

    const score = Number(scoreValue);
    if (!Number.isInteger(score) || score < 0 || score > 5) {
      throw new Error(`滿意度調查第 ${index + 1} 筆分數格式錯誤`);
    }

    rows.push({
      surveyedAt: dateValue,
      score,
      note: noteValue.trim(),
    });
  }

  return rows.sort((a, b) => b.surveyedAt.localeCompare(a.surveyedAt));
}

function parseCaregiverBurdenScales(formData: FormData): CaregiverBurdenScaleRecord[] {
  const dates = getFormValueList(formData, 'caregiverBurdenDate');
  const scores = getFormValueList(formData, 'caregiverBurdenScore');
  const notes = getFormValueList(formData, 'caregiverBurdenNote');
  const rowCount = Math.max(dates.length, scores.length, notes.length);

  const rows: CaregiverBurdenScaleRecord[] = [];
  for (let index = 0; index < rowCount; index += 1) {
    const dateValue = dates[index] || '';
    const scoreValue = scores[index] || '';
    const noteValue = notes[index] || '';
    if (!dateValue && !scoreValue && !noteValue) continue;

    const assessedAt = parseDateInput(dateValue, `照顧者負荷量表第 ${index + 1} 筆日期`);
    if (!assessedAt) throw new Error(`照顧者負荷量表第 ${index + 1} 筆日期為必填`);
    if (!scoreValue) throw new Error(`照顧者負荷量表第 ${index + 1} 筆總分為必填`);

    const score = Number(scoreValue);
    if (!Number.isInteger(score) || score < 0) {
      throw new Error(`照顧者負荷量表第 ${index + 1} 筆總分格式錯誤`);
    }

    rows.push({
      assessedAt: dateValue,
      score,
      note: noteValue.trim(),
    });
  }

  return rows.sort((a, b) => b.assessedAt.localeCompare(a.assessedAt));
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

export async function createElder(siteId: string, formData: FormData) {
  const user = await requireUser();
  guard(siteId, user);

  const name = String(formData.get('name') || '').trim();
  if (!name) throw new Error('姓名為必填');

  const gender = String(formData.get('gender') || '') || null;
  const birthDate = parseOptionalDate(formData, 'birthDate', '出生日期');
  const caseNumber = String(formData.get('caseNumber') || '').trim() || null;
  const intakeDate = parseOptionalDate(formData, 'intakeDate', '收案日期');
  const diagnosisDate = parseOptionalDate(formData, 'diagnosisDate', '確診日期');
  const bankPaymentCode = String(formData.get('bankPaymentCode') || '').trim() || null;
  const paymentAddress = String(formData.get('paymentAddress') || '').trim() || null;
  const cdrLevel = String(formData.get('cdrLevel') || '') || null;
  const cmsLevel = String(formData.get('cmsLevel') || '') || null;
  const siteAssessment = parseSiteAssessment(formData);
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
  const careVisitRecords = parseCareVisitRecords(formData);
  const satisfactionSurveys = parseSatisfactionSurveys(formData);
  const caregiverBurdenScales = parseCaregiverBurdenScales(formData);

  await prisma.elder.create({
    data: {
      siteId,
      name,
      gender,
      birthDate,
      caseNumber,
      intakeDate,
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
      notes,
      emergencyContact:
        emergencyName || emergencyPhone
          ? { name: emergencyName, phone: emergencyPhone, relation: emergencyRelation }
          : Prisma.JsonNull,
      careVisitRecords,
      satisfactionSurveys,
      caregiverBurdenScales,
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
  });

  revalidatePath(`/${siteId}/elders`);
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
  const emergencyName = String(formData.get('emergencyName') || '') || null;
  const emergencyPhone = String(formData.get('emergencyPhone') || '') || null;
  const emergencyRelation = String(formData.get('emergencyRelation') || '') || null;
  const npiqAssessments = parseNpiqAssessments(formData);
  const diagnosisCertificates = parseDiagnosisCertificates(formData);
  const satisfactionSurveys = parseSatisfactionSurveys(formData);
  const caregiverBurdenScales = parseCaregiverBurdenScales(formData);

  await prisma.elder.update({
    where: { id: elderId },
    data: {
      name,
      gender: String(formData.get('gender') || '') || null,
      birthDate,
      caseNumber: String(formData.get('caseNumber') || '').trim() || null,
      intakeDate: parseOptionalDate(formData, 'intakeDate', '收案日期'),
      diagnosisDate: parseOptionalDate(formData, 'diagnosisDate', '確診日期'),
      bankPaymentCode: String(formData.get('bankPaymentCode') || '').trim() || null,
      paymentAddress: String(formData.get('paymentAddress') || '').trim() || null,
      cdrLevel: String(formData.get('cdrLevel') || '') || null,
      cmsLevel: String(formData.get('cmsLevel') || '') || null,
      siteAssessment: parseSiteAssessment(formData),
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
      isActive: formData.get('isActive') === 'on',
      notes: String(formData.get('notes') || '') || null,
      emergencyContact:
        emergencyName || emergencyPhone
          ? { name: emergencyName, phone: emergencyPhone, relation: emergencyRelation }
          : Prisma.JsonNull,
      careVisitRecords:
        formData.has('careVisitDate') || formData.has('careVisitNote')
          ? parseCareVisitRecords(formData)
          : existing.careVisitRecords ?? Prisma.JsonNull,
      satisfactionSurveys,
      caregiverBurdenScales,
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

export async function updateElderCareVisits(siteId: string, elderId: string, formData: FormData) {
  const user = await requireUser();
  guard(siteId, user);

  const existing = await prisma.elder.findUnique({ where: { id: elderId } });
  if (!existing || existing.siteId !== siteId) throw new Error('長者不存在');

  const careVisitRecords = parseCareVisitRecords(formData);

  await prisma.elder.update({
    where: { id: elderId },
    data: {
      careVisitRecords,
    },
  });

  revalidatePath(`/${siteId}/elders/care-visits`);
  revalidatePath(`/${siteId}/elders`);
  revalidatePath(`/${siteId}/elders/${elderId}`);
  revalidatePath(`/${siteId}`);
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
