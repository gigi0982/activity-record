import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { pushLineMessages } from '@/lib/line';
import {
  buildDriverWeeklySummary,
  buildDriverWeeklySummaryFlex,
  getPublicAppUrl,
} from '@/lib/driver-weekly-line';
import { getCurrentWeekInput, getWeekRange, formatWeekLabel } from '@/lib/utils';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  // 驗證 Vercel Cron Secret（CRON_SECRET 環境變數設定後才檢查）
  const cronSecret = process.env.CRON_SECRET;
  if (cronSecret) {
    const authHeader = request.headers.get('authorization');
    if (authHeader !== `Bearer ${cronSecret}`) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
  }

  const now = new Date();
  const week = getCurrentWeekInput(now);
  const weekRange = getWeekRange(week);
  const weekLabel = formatWeekLabel(week);
  const baseUrl = getPublicAppUrl();

  // 找出所有開啟自動發送的據點
  const sites = await prisma.site.findMany({
    select: { id: true, name: true, features: true, feeRates: true },
  });

  const autoSendSites = sites.filter((site) => {
    const features = site.features as Record<string, unknown>;
    return features?.driverAutoSend === true;
  });

  type SendResult = { siteId: string; recipientId: string; name: string; success: boolean; error?: string };
  const results: SendResult[] = [];

  for (const site of autoSendSites) {
    const recipients = await prisma.driverLineRecipient.findMany({
      where: { siteId: site.id, isActive: true },
    });

    for (const recipient of recipients) {
      // 本週已發送過就跳過
      const existing = await prisma.driverWeeklyStatement.findFirst({
        where: { siteId: site.id, recipientId: recipient.id, weekStart: weekRange.start },
      });
      if (existing) {
        results.push({ siteId: site.id, recipientId: recipient.id, name: recipient.displayName ?? '', success: false, error: 'already_sent' });
        continue;
      }

      try {
        const trips = await prisma.driverTrip.findMany({
          where: { siteId: site.id, date: { gte: weekRange.start, lt: weekRange.end } },
          include: { elder: { select: { name: true } } },
          orderBy: [{ date: 'asc' }, { createdAt: 'asc' }],
        });

        const feeRates = (site.feeRates as Record<string, number> | null) ?? {};
        const driverRates =
          feeRates.driverFee > 0 && feeRates.driverMinDaily > 0
            ? { perTrip: feeRates.driverFee, minDaily: feeRates.driverMinDaily }
            : undefined;

        const summary = buildDriverWeeklySummary(weekRange.start, trips, driverRates);
        const token = crypto.randomUUID();
        const ackUrl = `${baseUrl}/driver-pay/${token}?action=ack`;
        const detailUrl = `${baseUrl}/driver-pay/${token}?action=detail`;

        await prisma.driverWeeklyStatement.create({
          data: {
            siteId: site.id,
            recipientId: recipient.id,
            weekStart: weekRange.start,
            weekEnd: weekRange.displayEnd,
            totalFee: summary.totalFee,
            summaryJson: summary.days,
            detailJson: summary.details,
            token,
            responseNote: null,
          },
        });

        await pushLineMessages(recipient.lineUserId, [
          buildDriverWeeklySummaryFlex({
            recipientName: recipient.displayName,
            siteName: site.name,
            weekLabel,
            totalFee: summary.totalFee,
            days: summary.days,
            ackUrl,
            detailUrl,
            rates: driverRates,
          }),
        ]);

        results.push({ siteId: site.id, recipientId: recipient.id, name: recipient.displayName ?? '', success: true });
      } catch (error) {
        results.push({
          siteId: site.id,
          recipientId: recipient.id,
          name: recipient.displayName ?? '',
          success: false,
          error: error instanceof Error ? error.message : 'unknown',
        });
      }
    }
  }

  return NextResponse.json({ week, weekLabel, sent: results.filter((r) => r.success).length, results });
}
