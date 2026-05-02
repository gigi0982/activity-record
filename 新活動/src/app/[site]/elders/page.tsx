import Link from 'next/link';
import { prisma } from '@/lib/prisma';
import {
  normalizeCaregiverBurdenScaleRecords,
  normalizeSatisfactionSurveyRecords,
} from '@/lib/elder-care';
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
        createdAt: true,
        diagnosisDate: true,
        cdrLevel: true,
        cmsLevel: true,
        siteAssessment: true,
        welfareStatus: true,
        bd03Quota: true,
        staticInterests: true,
        dynamicInterests: true,
        caseSource: true,
        followUpHospital: true,
        isSelfFunded: true,
        isForeign: true,
        isLivingAlone: true,
        satisfactionSurveys: true,
        caregiverBurdenScales: true,
        npiqAssessments: {
          select: {
            assessedAt: true,
            score: true,
          },
          orderBy: [{ assessedAt: 'desc' }, { createdAt: 'desc' }],
          take: 1,
        },
        diagnosisCertificates: {
          select: {
            documentDate: true,
          },
          orderBy: [{ documentDate: 'desc' }, { createdAt: 'desc' }],
          take: 1,
        },
      },
    orderBy: { name: 'asc' },
  });
  const elderItems: ElderListItem[] = elders.map((elder) => ({
    id: elder.id,
    name: elder.name,
    gender: elder.gender,
    caseNumber: elder.caseNumber,
    intakeDate: elder.intakeDate ? elder.intakeDate.toISOString().split('T')[0] : null,
    diagnosisDate: elder.diagnosisDate ? elder.diagnosisDate.toISOString().split('T')[0] : null,
    cdrLevel: elder.cdrLevel,
    cmsLevel: elder.cmsLevel,
    siteAssessment: elder.siteAssessment,
    welfareStatus: elder.welfareStatus,
    bd03Quota: elder.bd03Quota === null ? null : Number(elder.bd03Quota),
    staticInterests: elder.staticInterests,
    dynamicInterests: elder.dynamicInterests,
    caseSource: elder.caseSource,
    followUpHospital: elder.followUpHospital,
    isSelfFunded: elder.isSelfFunded,
    isForeign: elder.isForeign,
    isLivingAlone: elder.isLivingAlone,
    latestNpiqDate: elder.npiqAssessments[0]?.assessedAt.toISOString().split('T')[0] || null,
    latestNpiqScore: elder.npiqAssessments[0]?.score ?? null,
    latestCertificateDate:
      elder.diagnosisCertificates[0]?.documentDate.toISOString().split('T')[0] || null,
    latestSatisfactionDate:
      normalizeSatisfactionSurveyRecords(elder.satisfactionSurveys)[0]?.surveyedAt || null,
    latestCaregiverBurdenDate:
      normalizeCaregiverBurdenScaleRecords(elder.caregiverBurdenScales)[0]?.assessedAt || null,
  }));

  return (
    <div className="safe-area-x mx-auto max-w-6xl py-4 sm:py-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 sm:mb-6">
        <h1 className="text-xl font-bold text-gray-800 flex items-center gap-2">
          <Users className="w-5 h-5 text-emerald-600" />
          長者名單
        </h1>
        <div className="flex flex-wrap gap-2">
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
