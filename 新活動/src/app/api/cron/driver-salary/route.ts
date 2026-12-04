import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { BILLING_TX, lockSiteBilling } from '@/lib/billing-lock';
import { buildDriverWeeklySummaryFlex, driverPeriodLabel, getPublicAppUrl } from '@/lib/driver-weekly-line';
import { getCurrentWeekInput, getWeekRange } from '@/lib/utils';
import {
  deliverDriverStatement,
  driverStatementContent,
  getDriverWeekSummary,
  prepareDriverStatement,
} from '@/lib/driver-statement';
import { getDriverSendState } from '@/lib/driver-statement-state';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const cronSecrets = [process.env.CRON_SECRET, process.env.CRON_SECRET_PREVIOUS]
    .map((value) => String(value || '').trim())
    .filter(Boolean);
  if (cronSecrets.length === 0) {
    return NextResponse.json({ error: 'CRON_SECRET is not configured' }, { status: 503 });
  }

  const authHeader = request.headers.get('authorization');
  if (!cronSecrets.some((secret) => authHeader === `Bearer ${secret}`)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const week = getCurrentWeekInput();
  const weekRange = getWeekRange(week);
  const weekLabel = driverPeriodLabel(weekRange.start, weekRange.displayEnd);
  const baseUrl = getPublicAppUrl();

  // 找出所有開啟自動發送的據點
  const sites = await prisma.site.findMany({
    select: { id: true, name: true, features: true },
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
      try {
        // 查重和建立在同一把據點鎖內，重疊執行的排程只有一個會建立並推播。
        const { blocking, statement } = await prisma.$transaction(async (tx) => {
          await lockSiteBilling(tx, site.id);
          // 只有「明確失敗」的可以自動補送；已受理、待送、結果未知都不重送。
          const existing = await tx.driverWeeklyStatement.findMany({
            where: { siteId: site.id, recipientId: recipient.id, weekStart: weekRange.start },
            select: { status: true, responseNote: true },
          });
          const blocking = existing.map(getDriverSendState).find((state) => state !== 'failed');
          if (blocking) return { blocking, statement: null };
          const summary = await getDriverWeekSummary(site.id, weekRange.start, tx);
          const statement = await prepareDriverStatement(
            { siteId: site.id, recipientId: recipient.id, weekStart: weekRange.start, weekEnd: weekRange.displayEnd, summary },
            tx
          );
          return { blocking: null, statement };
        }, BILLING_TX);
        if (!statement) {
          results.push({ siteId: site.id, recipientId: recipient.id, name: recipient.displayName ?? '', success: false, error: `already_${blocking}` });
          continue;
        }

        const { state } = await deliverDriverStatement(statement.id, recipient.lineUserId, [
          buildDriverWeeklySummaryFlex({
            recipientName: recipient.displayName,
            siteName: site.name,
            weekLabel: driverPeriodLabel(statement.weekStart, statement.weekEnd, driverStatementContent(statement).days),
            ...driverStatementContent(statement),
            ackUrl: `${baseUrl}/driver-pay/${statement.token}?action=ack`,
            detailUrl: `${baseUrl}/driver-pay/${statement.token}?action=detail`,
          }),
        ]);

        results.push({
          siteId: site.id,
          recipientId: recipient.id,
          name: recipient.displayName ?? '',
          success: state === 'accepted',
          ...(state === 'accepted' ? {} : { error: state }),
        });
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
