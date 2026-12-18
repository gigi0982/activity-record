import type { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { monthToRocYearMonth, resolveBd03Quota } from '@/lib/bd03-allocation';

/** 指定服務月份（YYYY-MM）每位長者適用的 BD03 額度。 */
export async function getBd03QuotasForMonth(
  elders: { id: string; bd03Quota: unknown }[],
  month: string,
  db: Prisma.TransactionClient = prisma
) {
  const yyymm = monthToRocYearMonth(month);
  const allocations = await db.elderBd03Allocation.findMany({
    where: { elderId: { in: elders.map((elder) => elder.id) }, yyymm: { lte: yyymm } },
    select: { elderId: true, yyymm: true, price: true },
  });
  return new Map(
    elders.map((elder) => [
      elder.id,
      resolveBd03Quota(
        allocations.filter((allocation) => allocation.elderId === elder.id),
        yyymm,
        elder.bd03Quota === null ? null : Number(elder.bd03Quota)
      ),
    ])
  );
}
