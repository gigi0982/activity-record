import { FileSpreadsheet } from 'lucide-react';
import { prisma } from '@/lib/prisma';
import { formatDateInput } from '@/lib/date-utils';
import {
  mergeCaregiverBurdenHistory,
  normalizeCareVisitRecords,
  normalizeCaregiverBurdenScaleRecords,
  normalizeSatisfactionSurveyRecords,
} from '@/lib/elder-care';
import {
  normalizeAdlAssessmentRecords,
  normalizeCdrAssessmentRecords,
  normalizeIadlAssessmentRecords,
  normalizeSiteAssessmentRecords,
} from '@/lib/elder-assessment';
import { getCertificateReminder } from '@/lib/elder-support';
import { requirePageUser } from '@/lib/session';
import {
  AssessmentScalesCenter,
  type AssessmentCenterItem,
  type AssessmentFocus,
  type DeletedAssessmentRecordSummary,
} from '../AssessmentScalesCenter';
import {
  ElderTrackingPageShell,
  EmptyTrackingState,
} from '../ElderTrackingSummary';
import { restoreElderAssessmentRecord, updateElderAssessmentTracking } from '../actions';
import { returnFormError } from '@/lib/form-error';

export default async function ElderAssessmentScalesPage({
  params,
  searchParams,
}: {
  params: Promise<{ site: string }>;
  searchParams?: Promise<{ elder?: string; focus?: string; edit?: string }>;
}) {
  const { site: siteId } = await params;
  const sp = (await searchParams) || {};
  const focusedElderId = sp.elder || null;
  const focusedItem = parseAssessmentFocus(sp.focus);
  const shouldOpenEditor = sp.edit === '1';
  const currentUser = await requirePageUser();
  const isSuperAdmin = currentUser.role === 'superAdmin';

  async function updateTrackingAction(elderId: string, formData: FormData) {
    'use server';
    return returnFormError(() => updateElderAssessmentTracking(siteId, elderId, formData));
  }
  // 線上填寫的照顧者負荷量表放在獨立資料表，要和人工登錄合併才是完整歷程。
  const submittedBurdenSurveys = await prisma.caregiverBurdenSurvey.findMany({
    where: { siteId, submittedAt: { not: null }, totalScore: { not: null } },
    select: { elderId: true, submittedAt: true, totalScore: true, note: true },
  });
  const onlineBurdenByElder = new Map<string, typeof submittedBurdenSurveys>();
  for (const survey of submittedBurdenSurveys) {
    onlineBurdenByElder.set(survey.elderId, [...(onlineBurdenByElder.get(survey.elderId) ?? []), survey]);
  }
  const elders = await prisma.elder.findMany({
    where: { siteId, isActive: true },
    select: {
      id: true,
      name: true,
      caseNumber: true,
      diagnosisDate: true,
      cdrLevel: true,
      cmsLevel: true,
      siteAssessment: true,
      npiqAssessments: {
        select: {
          id: true,
          assessedAt: true,
          score: true,
          notes: true,
        },
        orderBy: [{ assessedAt: 'desc' }, { createdAt: 'desc' }],
      },
      diagnosisCertificates: {
        select: {
          id: true,
          documentDate: true,
          notes: true,
        },
        orderBy: [{ documentDate: 'desc' }, { createdAt: 'desc' }],
      },
      careVisitRecords: true,
      satisfactionSurveys: true,
      caregiverBurdenScales: true,
      cdrAssessmentRecords: true,
      siteAssessmentRecords: true,
      adlAssessmentRecords: true,
      iadlAssessmentRecords: true,
    },
    orderBy: { name: 'asc' },
  });

  const items: AssessmentCenterItem[] = elders
    .map((elder) => {
      const npiqHistory = elder.npiqAssessments.map((record) => ({
        id: record.id,
        assessedAt: formatDateInput(record.assessedAt),
        score: record.score,
        note: record.notes || '',
      }));
      const certificateHistory = elder.diagnosisCertificates.map((record) => ({
        id: record.id,
        assessedAt: formatDateInput(record.documentDate),
        note: record.notes || '',
      }));
      const careVisitHistory = normalizeCareVisitRecords(elder.careVisitRecords).map((record) => ({
        assessedAt: record.visitedAt,
        note: record.note,
      }));
      const satisfactionHistory = normalizeSatisfactionSurveyRecords(elder.satisfactionSurveys).map((record) => ({
        assessedAt: record.surveyedAt,
        score: record.score,
        note: record.note,
      }));
      const caregiverBurdenHistory = mergeCaregiverBurdenHistory(
        normalizeCaregiverBurdenScaleRecords(elder.caregiverBurdenScales),
        onlineBurdenByElder.get(elder.id) ?? []
      );
      const allCareVisitRecords = normalizeCareVisitRecords(elder.careVisitRecords, { includeDeleted: true });
      const allSatisfactionSurveys = normalizeSatisfactionSurveyRecords(elder.satisfactionSurveys, { includeDeleted: true });
      const allCaregiverBurdenScales = normalizeCaregiverBurdenScaleRecords(elder.caregiverBurdenScales, { includeDeleted: true });
      const allCdrAssessments = normalizeCdrAssessmentRecords(elder.cdrAssessmentRecords, { includeDeleted: true });
      const allSiteAssessments = normalizeSiteAssessmentRecords(elder.siteAssessmentRecords, { includeDeleted: true });
      const allAdlAssessments = normalizeAdlAssessmentRecords(elder.adlAssessmentRecords, { includeDeleted: true });
      const allIadlAssessments = normalizeIadlAssessmentRecords(elder.iadlAssessmentRecords, { includeDeleted: true });
      const cdrAssessments = allCdrAssessments.filter((record) => !record.deletedAt);
      const siteAssessments = allSiteAssessments.filter((record) => !record.deletedAt);
      const adlAssessments = allAdlAssessments.filter((record) => !record.deletedAt);
      const iadlAssessments = allIadlAssessments.filter((record) => !record.deletedAt);
      const deletedRecords: DeletedAssessmentRecordSummary[] = isSuperAdmin
        ? [
            ...allCareVisitRecords
              .filter((record) => record.deletedAt && record.id)
              .map((record) => ({
                recordType: 'careVisit' as const,
                recordId: record.id || '',
                label: '關懷訪視',
                assessedAt: record.visitedAt,
                note: record.note,
                deletedAt: record.deletedAt || '',
                deletedByName: record.deletedByName || '',
                deleteReason: record.deleteReason || '',
              })),
            ...allSatisfactionSurveys
              .filter((record) => record.deletedAt && record.id)
              .map((record) => ({
                recordType: 'satisfaction' as const,
                recordId: record.id || '',
                label: `滿意度調查｜${record.score} 分`,
                assessedAt: record.surveyedAt,
                note: record.note,
                deletedAt: record.deletedAt || '',
                deletedByName: record.deletedByName || '',
                deleteReason: record.deleteReason || '',
              })),
            ...allCaregiverBurdenScales
              .filter((record) => record.deletedAt && record.id)
              .map((record) => ({
                recordType: 'caregiverBurden' as const,
                recordId: record.id || '',
                label: `照顧者負荷｜${record.score} 分`,
                assessedAt: record.assessedAt,
                note: record.note,
                deletedAt: record.deletedAt || '',
                deletedByName: record.deletedByName || '',
                deleteReason: record.deleteReason || '',
              })),
            ...allCdrAssessments
              .filter((record) => record.deletedAt && record.id)
              .map((record) => ({
                recordType: 'cdr' as const,
                recordId: record.id || '',
                label: `CDR｜${record.level}`,
                assessedAt: record.assessedAt,
                note: record.note,
                deletedAt: record.deletedAt || '',
                deletedByName: record.deletedByName || '',
                deleteReason: record.deleteReason || '',
              })),
            ...allSiteAssessments
              .filter((record) => record.deletedAt && record.id)
              .map((record) => ({
                recordType: 'siteAssessment' as const,
                recordId: record.id || '',
                label: `據點評估｜${record.grade}`,
                assessedAt: record.assessedAt,
                note: record.note,
                deletedAt: record.deletedAt || '',
                deletedByName: record.deletedByName || '',
                deleteReason: record.deleteReason || '',
              })),
            ...allAdlAssessments
              .filter((record) => record.deletedAt && record.id)
              .map((record) => ({
                recordType: 'adl' as const,
                recordId: record.id || '',
                label: `ADL｜${record.score} 分`,
                assessedAt: record.assessedAt,
                note: record.note,
                deletedAt: record.deletedAt || '',
                deletedByName: record.deletedByName || '',
                deleteReason: record.deleteReason || '',
              })),
            ...allIadlAssessments
              .filter((record) => record.deletedAt && record.id)
              .map((record) => ({
                recordType: 'iadl' as const,
                recordId: record.id || '',
                label: `IADL｜${record.score} 分`,
                assessedAt: record.assessedAt,
                note: record.note,
                deletedAt: record.deletedAt || '',
                deletedByName: record.deletedByName || '',
                deleteReason: record.deleteReason || '',
              })),
          ].sort((a, b) => b.deletedAt.localeCompare(a.deletedAt))
        : [];
      const cdrHistory = cdrAssessments.map((record) => ({
        assessedAt: record.assessedAt,
        value: record.level,
        note: record.note,
      }));
      const siteHistory = siteAssessments.map((record) => ({
        assessedAt: record.assessedAt,
        value: record.grade,
        note: record.note,
      }));
      const latestCertificate = certificateHistory[0] || null;
      const latestBurden = caregiverBurdenHistory[0] || null;
      const assessmentAlerts: string[] = [];

      if (cdrHistory.length === 0 && !elder.cdrLevel) assessmentAlerts.push('未填 CDR');
      if (siteHistory.length === 0 && !elder.siteAssessment) assessmentAlerts.push('未填據點評估');
      if (!latestCertificate) {
        assessmentAlerts.push('缺診斷書');
      } else {
        const reminder = getCertificateReminder(latestCertificate.assessedAt);
        if (reminder.isExpired) assessmentAlerts.push('診斷書逾期');
        else if (reminder.isDueSoon) assessmentAlerts.push('診斷書快到期');
      }
      if (latestBurden && latestBurden.score >= 41) assessmentAlerts.push('高負荷');

      return {
        id: elder.id,
        name: elder.name,
        caseNumber: elder.caseNumber,
        cmsLevel: elder.cmsLevel,
        diagnosisDate: formatDateInput(elder.diagnosisDate),
        npiqHistory,
        cdrHistory,
        siteHistory,
        adlHistory: adlAssessments.map((record) => ({
          assessedAt: record.assessedAt,
          score: record.score,
          note: record.note,
        })),
        iadlHistory: iadlAssessments.map((record) => ({
          assessedAt: record.assessedAt,
          score: record.score,
          note: record.note,
        })),
        certificateHistory,
        careVisitHistory,
        satisfactionHistory,
        caregiverBurdenHistory,
        cdrAssessments,
        siteAssessments,
        adlAssessments,
        iadlAssessments,
        careVisitRecords: normalizeCareVisitRecords(elder.careVisitRecords),
        satisfactionSurveys: normalizeSatisfactionSurveyRecords(elder.satisfactionSurveys),
        caregiverBurdenScales: normalizeCaregiverBurdenScaleRecords(elder.caregiverBurdenScales),
        deletedRecords,
        legacyCdrLevel: elder.cdrLevel,
        legacySiteAssessment: elder.siteAssessment,
        assessmentAlerts,
      };
    })
    .sort((a, b) => {
      const aCount =
        a.npiqHistory.length +
        a.cdrHistory.length +
        a.siteHistory.length +
        Number(!!a.legacyCdrLevel) +
        Number(!!a.legacySiteAssessment) +
        a.certificateHistory.length +
        a.satisfactionHistory.length +
        a.caregiverBurdenHistory.length;
      const bCount =
        b.npiqHistory.length +
        b.cdrHistory.length +
        b.siteHistory.length +
        Number(!!b.legacyCdrLevel) +
        Number(!!b.legacySiteAssessment) +
        b.certificateHistory.length +
        b.satisfactionHistory.length +
        b.caregiverBurdenHistory.length;
      return Number(aCount === 0) - Number(bCount === 0) || a.name.localeCompare(b.name);
    });

  return (
    <ElderTrackingPageShell
      siteId={siteId}
      title="據點評估"
      description="集中查看定期追蹤資料與分析摘要；每頁顯示 10 位長者，搜尋與篩選會涵蓋完整名單。"
      icon={FileSpreadsheet}
      count={elders.length}
    >
      {items.length === 0 ? (
        <EmptyTrackingState message="目前沒有長者資料，請先建立長者名單。" />
      ) : (
        <AssessmentScalesCenter
          siteId={siteId}
          elders={items}
          updateTrackingAction={updateTrackingAction}
          restoreRecordAction={restoreElderAssessmentRecord.bind(null, siteId)}
          isSuperAdmin={isSuperAdmin}
          focusedElderId={focusedElderId}
          focusedItem={focusedItem}
          shouldOpenEditor={shouldOpenEditor}
        />
      )}
    </ElderTrackingPageShell>
  );
}

function parseAssessmentFocus(value: string | undefined): AssessmentFocus | null {
  switch (value) {
    case 'npiq':
    case 'cdr':
    case 'site':
    case 'adl':
    case 'iadl':
    case 'certificate':
    case 'careVisit':
    case 'satisfaction':
    case 'caregiverBurden':
    case 'levelAlert':
      return value;
    default:
      return null;
  }
}
