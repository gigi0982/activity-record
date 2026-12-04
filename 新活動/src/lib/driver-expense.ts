import type { Prisma } from '@prisma/client';
import { QUICK_AUTO_CREATED_BY } from '@/lib/quick-registration';
import { calculateDriverDailyFee, getDriverSalaryRates } from '@/lib/driver-weekly-line';

export const DRIVER_SALARY_CATEGORY = '駕駛薪資';

/**
 * 依當日所有車趟重算「駕駛薪資」支出（含保底，每日只計一次）。
 * 快速登記與司機報表的手動新增／刪除共用，讓車趟與支出帳在同一個交易內一起更新。
 *
 * 只動系統自動產生的那一筆；若財務頁已有人工登打的當日駕駛薪資，保持不動，避免重複計算。
 * 呼叫端須先檢查月結鎖定與司機週確認。
 */
export async function syncDriverDailyExpense(tx: Prisma.TransactionClient, siteId: string, date: Date) {
  const [site, dayTrips, manualRecords] = await Promise.all([
    tx.site.findUnique({ where: { id: siteId }, select: { feeRates: true } }),
    tx.driverTrip.findMany({ where: { siteId, date }, select: { fee: true } }),
    tx.financeRecord.count({
      // created_by 可為 NULL，NOT 比較會漏掉它，所以明確列出。
      where: {
        siteId,
        date,
        category: DRIVER_SALARY_CATEGORY,
        OR: [{ createdBy: null }, { createdBy: { not: QUICK_AUTO_CREATED_BY } }],
      },
    }),
  ]);
  if (!site) throw new Error('據點不存在');

  await tx.financeRecord.deleteMany({
    where: { siteId, date, createdBy: QUICK_AUTO_CREATED_BY, category: DRIVER_SALARY_CATEGORY },
  });

  const daily = calculateDriverDailyFee(dayTrips, getDriverSalaryRates(site.feeRates));
  if (daily.fee <= 0 || manualRecords > 0) return daily;

  await tx.financeRecord.create({
    data: {
      siteId,
      type: 'expense',
      category: DRIVER_SALARY_CATEGORY,
      amount: daily.fee,
      date,
      description: `${date.toISOString().slice(0, 10)} 接送 ${dayTrips.length} 趟，含長者與外傭趟次${daily.calcNote ? `（${daily.calcNote}）` : ''}`,
      createdBy: QUICK_AUTO_CREATED_BY,
    },
  });
  return daily;
}
