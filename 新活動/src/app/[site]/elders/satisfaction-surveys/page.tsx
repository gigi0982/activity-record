import { Heart } from 'lucide-react';
import { prisma } from '@/lib/prisma';
import { normalizeSatisfactionSurveyRecords } from '@/lib/elder-care';
import { normalizePage, paginateItems } from '@/lib/pagination';
import { Pagination } from '@/components/Pagination';
import {
  ElderTrackingCard,
  ElderTrackingPageShell,
  EmptyTrackingState,
} from '../ElderTrackingSummary';
import { requirePageUser } from '@/lib/session';

export default async function ElderSatisfactionSurveysPage({
  params,
  searchParams,
}: {
  params: Promise<{ site: string }>;
  searchParams: Promise<{ page?: string }>;
}) {
  await requirePageUser();
  const { site: siteId } = await params;
  const requestedPage = normalizePage((await searchParams).page);
  const elders = await prisma.elder.findMany({
    where: { siteId, isActive: true },
    select: {
      id: true,
      name: true,
      caseNumber: true,
      satisfactionSurveys: true,
    },
    orderBy: { name: 'asc' },
  });

  const items = elders
    .map((elder) => {
      const records = normalizeSatisfactionSurveyRecords(elder.satisfactionSurveys);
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
                tone: latestRecord ? 'fuchsia' : 'gray',
              },
            ]}
            rows={[
              {
                label: '最近調查',
                value: latestRecord?.surveyedAt || '尚未填寫',
                tone: latestRecord ? 'gray' : 'amber',
              },
              {
                label: '最近分數',
                value: latestRecord ? `${latestRecord.score} / 5` : '尚未填寫',
                tone: latestRecord ? 'fuchsia' : 'amber',
              },
            ]}
            note={latestRecord?.note || null}
            noteLabel="最近補充意見"
          />
        ),
      };
    })
    .sort((a, b) => Number(a.hasRecord) - Number(b.hasRecord) || a.name.localeCompare(b.name));
  const paginatedItems = paginateItems(items, requestedPage, 10);

  return (
    <ElderTrackingPageShell
      siteId={siteId}
      title="滿意度調查"
      description="查看各長者最近一次滿意度調查日期、分數與補充意見；每頁顯示 10 位長者。"
      icon={Heart}
      count={elders.length}
    >
      {items.length === 0 ? (
        <EmptyTrackingState message="目前沒有長者資料，請先建立長者名單。" />
      ) : (
        <div className="space-y-4">
          <div className="text-center text-sm text-gray-500">
            顯示第 {(paginatedItems.page - 1) * 10 + 1}–{Math.min(paginatedItems.page * 10, items.length)} 位，共 {items.length} 位
          </div>
          {paginatedItems.items.map((item) => item.element)}
          <Pagination
            pathname={`/${siteId}/elders/satisfaction-surveys`}
            params={{}}
            page={paginatedItems.page}
            totalPages={paginatedItems.totalPages}
          />
        </div>
      )}
    </ElderTrackingPageShell>
  );
}
