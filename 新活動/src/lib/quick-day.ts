import type { Prisma } from '@prisma/client';
import { AM_LABEL, PM_LABEL, QUICK_AUTO_CREATED_BY, QUICK_AUTO_DRIVER_NOTE } from '@/lib/quick-registration';

/** 快速登記畫面某一天的現況。畫面顯示與儲存前比對用同一組查詢，兩邊的判讀才會一致。 */
export async function loadQuickDay(db: Prisma.TransactionClient, siteId: string, date: Date) {
  const [activities, driverTrips, autoFinanceRecords] = await Promise.all([
    db.activity.findMany({
      where: { siteId, date, time: { in: [AM_LABEL, PM_LABEL] } },
      // 不取 photos：舊活動的照片是 base64，這裡用不到。
      select: {
        time: true,
        topic: true,
        createdBy: true,
        participants: {
          select: { elderId: true, notes: true, focusScore: true, interactionScore: true, attentionScore: true, level: true },
        },
      },
      orderBy: { createdAt: 'desc' },
    }),
    db.driverTrip.findMany({
      where: { siteId, date, notes: { startsWith: QUICK_AUTO_DRIVER_NOTE } },
      select: { elderId: true, direction: true, notes: true },
    }),
    db.financeRecord.findMany({
      where: { siteId, date, createdBy: QUICK_AUTO_CREATED_BY, category: { in: ['餐費收入', '外傭餐費收入', '自費活動費'] } },
      select: { description: true },
    }),
  ]);
  return { activities, driverTrips, autoFinanceRecords };
}
