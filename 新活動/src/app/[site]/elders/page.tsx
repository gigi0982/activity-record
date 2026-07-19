import Link from 'next/link';
import { prisma } from '@/lib/prisma';
import {
  normalizeAdlAssessmentRecords,
  normalizeCdrAssessmentRecords,
  normalizeIadlAssessmentRecords,
} from '@/lib/elder-assessment';
import {
  hasSignedDocumentForYear,
  latestSignedDocumentRecord,
  normalizeSignedDocumentRecords,
  SERVICE_APPLICATION_DOCUMENT_TYPE,
} from '@/lib/elder-signed-documents';
import { FileSpreadsheet, UserPlus, Users } from 'lucide-react';
import { ElderList, type ElderListItem } from './ElderList';

export default async function EldersPage({ params }: { params: Promise<{ site: string }> }) {
  const { site: siteId } = await params;
  const elders = await prisma.elder.findMany({
    where: { siteId, isActive: true },
      select: {
        id: true,
        name: true,
        gender: true,
        caseNumber: true,
        intakeDate: true,
        diagnosisDate: true,
        welfareStatus: true,
        bd03Quota: true,
        staticInterests: true,
        dynamicInterests: true,
        caseSource: true,
        followUpHospital: true,
        emergencyContact: true,
        feeOverrides: true,
        isSelfFunded: true,
        isForeign: true,
        isLivingAlone: true,
        cdrAssessmentRecords: true,
        adlAssessmentRecords: true,
        iadlAssessmentRecords: true,
        lineBindings: {
          where: { isActive: true },
          select: {
            id: true,
          },
          take: 1,
        },
      },
      orderBy: { name: 'asc' },
    });
  const currentYear = new Date().getFullYear();
  const elderIds = elders.map((elder) => elder.id);
  const signedApplicationLogs =
    elderIds.length > 0
      ? await prisma.auditLog.findMany({
          where: {
            siteId,
            targetType: {
              in: [
                'elder.service_application_signed_pdf',
                'elder.service_application_photo_upload',
                'elder.signed_document_upload',
              ],
            },
            targetId: { in: elderIds },
          },
          select: {
            targetType: true,
            targetId: true,
            createdAt: true,
            metadata: true,
          },
          orderBy: { createdAt: 'desc' },
        })
      : [];
  const signedPdfDateByElderId = new Map<string, string>();
  const uploadedSignedRecordsByElderId = new Map<string, ReturnType<typeof normalizeSignedDocumentRecords>>();
  for (const log of signedApplicationLogs) {
    if (!log.targetId) continue;
    if (log.targetType === 'elder.service_application_signed_pdf') {
      if (signedPdfDateByElderId.has(log.targetId)) continue;
      signedPdfDateByElderId.set(log.targetId, log.createdAt.toISOString().split('T')[0]);
      continue;
    }
    const current = uploadedSignedRecordsByElderId.get(log.targetId) || [];
    uploadedSignedRecordsByElderId.set(
      log.targetId,
      normalizeSignedDocumentRecords([...current, log.metadata])
    );
  }
  const elderItems: ElderListItem[] = elders.map((elder) => {
    const emergency =
      (elder.emergencyContact as { name?: string; phone?: string; relation?: string } | null) || {};
    const feeOverrides =
      (elder.feeOverrides as Record<string, unknown> | null) || {};
    const latestCdr = normalizeCdrAssessmentRecords(elder.cdrAssessmentRecords)[0] || null;
    const latestAdl = normalizeAdlAssessmentRecords(elder.adlAssessmentRecords)[0] || null;
    const latestIadl = normalizeIadlAssessmentRecords(elder.iadlAssessmentRecords)[0] || null;
    const signedDocumentRecords = uploadedSignedRecordsByElderId.get(elder.id) || [];
    const latestUploadedSignedDocument =
      latestSignedDocumentRecord(signedDocumentRecords, SERVICE_APPLICATION_DOCUMENT_TYPE);
    const latestSignedPdfDate = signedPdfDateByElderId.get(elder.id) || null;
    const signedApplicationDate =
      latestUploadedSignedDocument && latestSignedPdfDate
        ? latestUploadedSignedDocument.signedAt > latestSignedPdfDate
          ? latestUploadedSignedDocument.signedAt
          : latestSignedPdfDate
        : latestUploadedSignedDocument?.signedAt || latestSignedPdfDate;
    const hasCurrentYearSignedDocument =
      Boolean(latestSignedPdfDate?.startsWith(`${currentYear}-`)) ||
      hasSignedDocumentForYear(signedDocumentRecords, SERVICE_APPLICATION_DOCUMENT_TYPE, currentYear);

    return {
      id: elder.id,
      name: elder.name,
      gender: elder.gender,
      caseNumber: elder.caseNumber,
      intakeDate: elder.intakeDate ? elder.intakeDate.toISOString().split('T')[0] : null,
      diagnosisDate: elder.diagnosisDate ? elder.diagnosisDate.toISOString().split('T')[0] : null,
      welfareStatus: elder.welfareStatus,
      bd03Quota: elder.bd03Quota === null ? null : Number(elder.bd03Quota),
      staticInterests: elder.staticInterests,
      dynamicInterests: elder.dynamicInterests,
      caseSource: elder.caseSource,
      followUpHospital: elder.followUpHospital,
      isSelfFunded: elder.isSelfFunded,
      isForeign: elder.isForeign,
      isLivingAlone: elder.isLivingAlone,
      emergencyName: emergency.name || null,
      emergencyPhone: emergency.phone || null,
      emergencyRelation: emergency.relation || null,
      hasFeeOverride: Object.keys(feeOverrides).length > 0,
      hasLineBinding: elder.lineBindings.length > 0,
      latestCdrLevel: latestCdr?.level || null,
      latestCdrDate: latestCdr?.assessedAt || null,
      latestAdlScore: latestAdl?.score ?? null,
      latestAdlDate: latestAdl?.assessedAt || null,
      latestIadlScore: latestIadl?.score ?? null,
      latestIadlDate: latestIadl?.assessedAt || null,
      hasSignedServiceApplication: hasCurrentYearSignedDocument,
      signedServiceApplicationDate: signedApplicationDate,
    };
  });

  return (
    <div className="safe-area-x mx-auto max-w-6xl py-4 sm:py-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 sm:mb-6">
        <h1 className="text-xl font-bold text-gray-800 flex items-center gap-2">
          <Users className="w-5 h-5 text-emerald-600" />
          長者名單・個案主檔
        </h1>
        <div className="flex flex-wrap gap-2">
          <Link
            href={`/${siteId}/elders/assessment-scales`}
            className="flex min-h-11 items-center gap-2 rounded-lg border border-emerald-200 bg-white px-4 py-2 text-sm font-medium text-emerald-700 transition hover:bg-emerald-50"
          >
            <FileSpreadsheet className="w-4 h-4" />
            據點評估
          </Link>
          <Link
            href={`/${siteId}/elders/import`}
            className="flex min-h-11 items-center gap-2 rounded-lg border border-emerald-200 bg-white px-4 py-2 text-sm font-medium text-emerald-700 transition hover:bg-emerald-50"
          >
            <FileSpreadsheet className="w-4 h-4" />
            匯入 Excel
          </Link>
          <Link
            href={`/${siteId}/elders/new`}
            className="flex min-h-11 items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-emerald-700"
          >
            <UserPlus className="w-4 h-4" />
            新增
          </Link>
        </div>
      </div>

      <div className="mb-4 rounded-2xl border border-emerald-100 bg-emerald-50/70 p-4 text-sm text-emerald-900">
        <div className="font-semibold">欄位重整原則</div>
        <p className="mt-1 text-emerald-800">
          長者名單只放新個案建檔、工作史、動靜態興趣與目前摘要；CDR、CMS、NPI、診斷書等定期評估改到「據點評估」集中查看。
        </p>
      </div>

      {elders.length === 0 ? (
        <div className="bg-white rounded-xl p-12 text-center shadow-sm">
          <Users className="w-12 h-12 text-gray-300 mx-auto mb-3" />
          <p className="text-gray-500 text-sm">尚無長者資料</p>
        </div>
      ) : (
        <ElderList siteId={siteId} elders={elderItems} />
      )}

      <p className="text-center text-xs text-gray-400 mt-6">共 {elders.length} 位長者</p>
    </div>
  );
}
