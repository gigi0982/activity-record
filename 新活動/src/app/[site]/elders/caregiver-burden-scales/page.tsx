import { BarChart3 } from 'lucide-react';
import { prisma } from '@/lib/prisma';
import { normalizeCaregiverBurdenScaleRecords } from '@/lib/elder-care';
import {
  ElderTrackingCard,
  ElderTrackingPageShell,
  EmptyTrackingState,
} from '../ElderTrackingSummary';

export default async function ElderCaregiverBurdenScalesPage({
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
      caregiverBurdenScales: true,
    },
    orderBy: { name: 'asc' },
  });

  const items = elders
    .map((elder) => {
      const records = normalizeCaregiverBurdenScaleRecords(elder.caregiverBurdenScales);
      const latestRecord = records[0] || null;

      return {
        hasRecord: !!latestRecord,
        name: elder.name,
        element: (
          <ElderTrackingCard
            key={elder.id}
            id={elder.id}
            name={elder.name}
            caseNumber={elder.caseNumber}
            href={`/${siteId}/elders/${elder.id}`}
            actionLabel="前往填寫"
            badges={[
              {
                label: latestRecord ? `已填 ${records.length} 筆` : '尚未填寫',
                tone: latestRecord ? 'orange' : 'gray',
              },
            ]}
            rows={[
              {
                label: '最近量表',
                value: latestRecord?.assessedAt || '尚未填寫',
                tone: latestRecord ? 'gray' : 'amber',
              },
              {
                label: '最近總分',
                value: latestRecord ? String(latestRecord.score) : '尚未填寫',
                tone: latestRecord ? 'orange' : 'amber',
              },
            ]}
            note={latestRecord?.note || null}
            noteLabel="最近補充說明"
          />
        ),
      };
    })
    .sort((a, b) => Number(a.hasRecord) - Number(b.hasRecord) || a.name.localeCompare(b.name));

  return (
    <ElderTrackingPageShell
      siteId={siteId}
      title="照顧者負荷量表"
      description="查看每位長者最近一次照顧者負荷量表日期、總分與補充說明。"
      icon={BarChart3}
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
