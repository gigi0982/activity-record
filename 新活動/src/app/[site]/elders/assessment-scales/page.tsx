import { FileSpreadsheet } from 'lucide-react';
import { prisma } from '@/lib/prisma';
import { formatDateInput } from '@/lib/date-utils';
import { SITE_ASSESSMENT_OPTIONS } from '@/lib/elder-support';
import {
  ElderTrackingCard,
  ElderTrackingPageShell,
  EmptyTrackingState,
} from '../ElderTrackingSummary';

const siteAssessmentMap = new Map(
  SITE_ASSESSMENT_OPTIONS.map((option) => [option.value, `${option.label}｜${option.description}`])
);

export default async function ElderAssessmentScalesPage({
  params,
}: {
  params: Promise<{ site: string }>;
}) {
  const { site: siteId } = await params;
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
          assessedAt: true,
          score: true,
          notes: true,
        },
        orderBy: [{ assessedAt: 'desc' }, { createdAt: 'desc' }],
        take: 1,
      },
    },
    orderBy: { name: 'asc' },
  });

  const items = elders
    .map((elder) => {
      const latestNpiq = elder.npiqAssessments[0] || null;
      const siteAssessmentText = elder.siteAssessment
        ? siteAssessmentMap.get(elder.siteAssessment) || elder.siteAssessment
        : '尚未填寫';

      return {
        hasRecord: !!latestNpiq || !!elder.siteAssessment || !!elder.cdrLevel || !!elder.cmsLevel,
        name: elder.name,
        element: (
          <ElderTrackingCard
            key={elder.id}
            id={elder.id}
            name={elder.name}
            caseNumber={elder.caseNumber}
            href={`/${siteId}/elders/${elder.id}`}
            actionLabel="前往查看"
            badges={[
              {
                label: elder.siteAssessment ? `據點評估 ${elder.siteAssessment}` : '據點評估未填',
                tone:
                  elder.siteAssessment === 'A'
                    ? 'emerald'
                    : elder.siteAssessment === 'B'
                      ? 'amber'
                      : elder.siteAssessment === 'C'
                        ? 'red'
                        : 'gray',
              },
              {
                label: latestNpiq ? '已有 NPIQ' : 'NPIQ 未填',
                tone: latestNpiq ? 'violet' : 'gray',
              },
            ]}
            rows={[
              {
                label: 'NPIQ 日期',
                value: latestNpiq ? formatDateInput(latestNpiq.assessedAt) : '尚未填寫',
                tone: latestNpiq ? 'gray' : 'amber',
              },
              {
                label: 'NPIQ 分數',
                value: latestNpiq ? String(latestNpiq.score) : '尚未填寫',
                tone: latestNpiq ? 'violet' : 'amber',
              },
              {
                label: 'CDR / CMS',
                value:
                  [elder.cdrLevel ? `CDR ${elder.cdrLevel}` : null, elder.cmsLevel ? `CMS ${elder.cmsLevel}` : null]
                    .filter(Boolean)
                    .join(' ｜ ') || '尚未填寫',
              },
              {
                label: '據點評估',
                value: siteAssessmentText,
                tone:
                  elder.siteAssessment === 'A'
                    ? 'emerald'
                    : elder.siteAssessment === 'B'
                      ? 'amber'
                      : elder.siteAssessment === 'C'
                        ? 'red'
                        : 'gray',
              },
              {
                label: '確診日期',
                value: formatDateInput(elder.diagnosisDate) || '尚未填寫',
              },
            ]}
            note={latestNpiq?.notes || null}
            noteLabel="最近 NPIQ 備註"
          />
        ),
      };
    })
    .sort((a, b) => Number(a.hasRecord) - Number(b.hasRecord) || a.name.localeCompare(b.name));

  return (
    <ElderTrackingPageShell
      siteId={siteId}
      title="長者評估量表"
      description="集中查看 NPIQ、CDR、CMS、據點評估與確診日期等長者評估資訊。"
      icon={FileSpreadsheet}
      count={elders.length}
    >
      {items.length === 0 ? (
        <EmptyTrackingState message="目前沒有長者資料，請先建立長者名單。" />
      ) : (
        items.map((item) => item.element)
      )}
    </ElderTrackingPageShell>
  );
}
