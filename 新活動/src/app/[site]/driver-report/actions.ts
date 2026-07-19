'use server';

import { revalidatePath } from 'next/cache';
import { prisma } from '@/lib/prisma';
import { requireUser } from '@/lib/session';
import { canAccessSite } from '@/lib/auth';
import { redirect } from 'next/navigation';
import { getSiteConfig } from '@/config/sites';
import { pushLineMessages, LineConfigurationError, LinePushError } from '@/lib/line';
import {
  buildDriverWeeklyDetailMessages,
  buildDriverWeeklySummary,
  buildDriverWeeklySummaryFlex,
  getPublicAppUrl,
} from '@/lib/driver-weekly-line';
import { getWeekRange } from '@/lib/utils';
import { assertDateNotMonthlyLocked } from '@/lib/monthly-lock-server';

function guard(siteId: string, user: Awaited<ReturnType<typeof requireUser>>) {
  if (!canAccessSite(user, siteId)) throw new Error('FORBIDDEN');
}

export type DriverLineTestState = {
  status: 'idle' | 'success' | 'error';
  message?: string;
};

type DriverLineTestResult =
  | { ok: true; driverName: string }
  | { ok: false; reason: 'missing-recipient' | 'missing-token' | 'send-failed' | 'unknown' };

async function sendDriverLineTestMessage(siteId: string, recipientId: string): Promise<DriverLineTestResult> {
  const recipient = await prisma.driverLineRecipient.findUnique({ where: { id: recipientId } });
  if (!recipient || recipient.siteId !== siteId || !recipient.isActive) {
    return { ok: false, reason: 'missing-recipient' };
  }

  const siteName = getSiteConfig(siteId)?.name ?? siteId;
  const driverName = recipient.displayName || '司機';
  const text = [
    '【司機 LINE 測試訊息】',
    `司機：${driverName}`,
    `據點：${siteName}`,
    '這是一則測試訊息，代表司機 LINE 通知已可正常接收。',
  ].join('\n');

  try {
    await pushLineMessages(recipient.lineUserId, [{ type: 'text', text }], 'driver');
  } catch (error) {
    console.error('Driver LINE test push failed:', error);
    if (error instanceof LineConfigurationError) {
      return { ok: false, reason: 'missing-token' };
    }
    if (error instanceof LinePushError) {
      return { ok: false, reason: 'send-failed' };
    }
    return { ok: false, reason: 'unknown' };
  }

  return { ok: true, driverName };
}

function getDriverLineTestErrorMessage(reason: Exclude<DriverLineTestResult, { ok: true }>['reason']) {
  switch (reason) {
    case 'missing-token':
      return '發送失敗：尚未設定司機 LINE Access Token。';
    case 'missing-recipient':
      return '發送失敗：找不到這筆司機 LINE 綁定，請重新整理後再試。';
    case 'send-failed':
      return '發送失敗：請確認 LINE User ID 正確，且司機已加入官方帳號。';
    default:
      return '發送失敗：發生未知錯誤，請稍後再試。';
  }
}

export async function createTrip(siteId: string, formData: FormData) {
  const user = await requireUser();
  guard(siteId, user);
  const date = String(formData.get('date') || '');
  const direction = String(formData.get('direction') || 'pickup');
  if (!date) throw new Error('日期為必填');
  const elderId = String(formData.get('elderId') || '') || null;
  const feeStr = String(formData.get('fee') || '');
  const fee = feeStr ? Number(feeStr) : null;
  if (elderId) {
    const elder = await prisma.elder.findUnique({ where: { id: elderId }, select: { siteId: true } });
    if (!elder || elder.siteId !== siteId) throw new Error('長者不存在');
  }

  // 確認鎖定：若該日期已有「確認無誤」的週薪單，或該月份已月結鎖定，禁止新增
  const tripDate = new Date(date + 'T00:00:00.000Z');
  await assertDateNotMonthlyLocked(siteId, tripDate, 'driverTrips');
  const lockedCount = await prisma.driverWeeklyStatement.count({
    where: { siteId, status: 'confirmed', weekStart: { lte: tripDate }, weekEnd: { gte: tripDate } },
  });
  if (lockedCount > 0) throw new Error('此週薪資已由司機確認無誤，無法新增趟次');

  await prisma.driverTrip.create({
    data: {
      siteId,
      date: new Date(date),
      elderId,
      direction,
      fee,
      notes: String(formData.get('notes') || '') || null,
    },
  });
  revalidatePath(`/${siteId}/driver-report`);
}

export async function deleteTrip(siteId: string, id: string) {
  const user = await requireUser();
  guard(siteId, user);
  const t = await prisma.driverTrip.findUnique({ where: { id } });
  if (!t || t.siteId !== siteId) throw new Error('NOT_FOUND');

  await assertDateNotMonthlyLocked(siteId, t.date, 'driverTrips');

  // 確認鎖定
  const lockedCount = await prisma.driverWeeklyStatement.count({
    where: { siteId, status: 'confirmed', weekStart: { lte: t.date }, weekEnd: { gte: t.date } },
  });
  if (lockedCount > 0) throw new Error('此週薪資已由司機確認無誤，無法刪除趟次');

  await prisma.driverTrip.delete({ where: { id } });
  revalidatePath(`/${siteId}/driver-report`);
}

export async function createDriverLineRecipient(siteId: string, formData: FormData) {
  const user = await requireUser();
  guard(siteId, user);

  const lineUserId = String(formData.get('lineUserId') || '').trim();
  if (!lineUserId) throw new Error('LINE User ID 為必填');

  await prisma.driverLineRecipient.create({
    data: {
      siteId,
      lineUserId,
      displayName: String(formData.get('displayName') || '').trim() || null,
      notes: String(formData.get('notes') || '').trim() || null,
    },
  });

  revalidatePath(`/${siteId}/driver-report`);
}

export async function deleteDriverLineRecipient(siteId: string, recipientId: string) {
  const user = await requireUser();
  guard(siteId, user);

  const recipient = await prisma.driverLineRecipient.findUnique({ where: { id: recipientId } });
  if (!recipient || recipient.siteId !== siteId) throw new Error('司機 LINE 綁定不存在');

  await prisma.driverLineRecipient.update({
    where: { id: recipientId },
    data: { isActive: false },
  });

  revalidatePath(`/${siteId}/driver-report`);
}

export async function testDriverLineRecipient(siteId: string, recipientId: string) {
  const user = await requireUser();
  guard(siteId, user);

  const result = await sendDriverLineTestMessage(siteId, recipientId);
  if (!result.ok) redirect(`/${siteId}/driver-report?line=failed&reason=${result.reason}`);

  revalidatePath(`/${siteId}/driver-report`);
  redirect(`/${siteId}/driver-report?line=test-sent`);
}

export async function testDriverLineRecipientState(
  _previousState: DriverLineTestState,
  formData: FormData
): Promise<DriverLineTestState> {
  const siteId = String(formData.get('siteId') || '').trim();
  const recipientId = String(formData.get('recipientId') || '').trim();

  if (!siteId || !recipientId) {
    return { status: 'error', message: '發送失敗：缺少司機 LINE 綁定資料。' };
  }

  const user = await requireUser();
  guard(siteId, user);

  const result = await sendDriverLineTestMessage(siteId, recipientId);
  if (!result.ok) {
    return { status: 'error', message: getDriverLineTestErrorMessage(result.reason) };
  }

  revalidatePath(`/${siteId}/driver-report`);
  return { status: 'success', message: `測試訊息已送出給 ${result.driverName}，請司機確認是否收到。` };
}

export async function sendDriverWeeklyStatement(siteId: string, formData: FormData) {
  const user = await requireUser();
  guard(siteId, user);

  const recipientId = String(formData.get('recipientId') || '').trim();
  const week = String(formData.get('week') || '').trim();
  if (!recipientId || !week) throw new Error('週次與發送對象為必填');

  const recipient = await prisma.driverLineRecipient.findUnique({ where: { id: recipientId } });
  if (!recipient || recipient.siteId !== siteId || !recipient.isActive) {
    redirect(`/${siteId}/driver-report?week=${encodeURIComponent(week)}&line=failed&reason=missing-recipient`);
  }

  const weekRange = getWeekRange(week);
  const trips = await prisma.driverTrip.findMany({
    where: { siteId, date: { gte: weekRange.start, lt: weekRange.end } },
    include: { elder: { select: { name: true } } },
    orderBy: [{ date: 'asc' }, { createdAt: 'asc' }],
  });

  // 讀取據點費率（保底設定）
  const siteData = await prisma.site.findUnique({ where: { id: siteId }, select: { feeRates: true, name: true } });
  const feeRates = (siteData?.feeRates as Record<string, number> | null) ?? {};
  const driverRates =
    feeRates.driverFee > 0 && feeRates.driverMinDaily > 0
      ? { perTrip: feeRates.driverFee, minDaily: feeRates.driverMinDaily }
      : undefined;

  const summary = buildDriverWeeklySummary(weekRange.start, trips, driverRates);
  const token = crypto.randomUUID();
  const baseUrl = getPublicAppUrl();
  const ackUrl = `${baseUrl}/driver-pay/${token}?action=ack`;
  const detailUrl = `${baseUrl}/driver-pay/${token}?action=detail`;

  const statement = await prisma.driverWeeklyStatement.create({
    data: {
      siteId,
      recipientId,
      weekStart: weekRange.start,
      weekEnd: weekRange.displayEnd,
      totalFee: summary.totalFee,
      summaryJson: summary.days,
      detailJson: summary.details,
      token,
      responseNote: null,
    },
  });

  try {
    await pushLineMessages(recipient.lineUserId, [
      buildDriverWeeklySummaryFlex({
        recipientName: recipient.displayName,
        siteName: siteData?.name ?? getSiteConfig(siteId)?.name,
        weekLabel: `${weekRange.start.toISOString().split('T')[0]} ～ ${weekRange.displayEnd.toISOString().split('T')[0]}`,
        totalFee: summary.totalFee,
        days: summary.days,
        ackUrl,
        detailUrl,
        rates: driverRates,
      }),
    ], 'driver');
  } catch (error) {
    await prisma.driverWeeklyStatement.delete({ where: { id: statement.id } });
    const reason =
      error instanceof LineConfigurationError
        ? 'missing-token'
        : error instanceof LinePushError
          ? 'send-failed'
          : 'unknown';
    redirect(`/${siteId}/driver-report?week=${encodeURIComponent(week)}&line=failed&reason=${reason}`);
  }

  await prisma.driverWeeklyStatement.update({
    where: { id: statement.id },
    data: {
      summaryJson: summary.days,
      detailJson: summary.details,
    },
  });

  revalidatePath(`/${siteId}/driver-report`);
  redirect(`/${siteId}/driver-report?week=${encodeURIComponent(week)}&line=sent`);
}

export async function sendDriverWeeklyDetailToLine(statementToken: string) {
  const statement = await prisma.driverWeeklyStatement.findUnique({
    where: { token: statementToken },
    include: { recipient: true },
  });
  if (!statement || !statement.recipient.isActive) throw new Error('STATEMENT_NOT_FOUND');

  // 讀取據點費率
  const siteData = await prisma.site.findUnique({ where: { id: statement.recipient.siteId }, select: { feeRates: true } });
  const feeRates = (siteData?.feeRates as Record<string, number> | null) ?? {};
  const driverRates =
    feeRates.driverFee > 0 && feeRates.driverMinDaily > 0
      ? { perTrip: feeRates.driverFee, minDaily: feeRates.driverMinDaily }
      : undefined;

  const weekLabel = `${statement.weekStart.toISOString().split('T')[0]} ～ ${statement.weekEnd.toISOString().split('T')[0]}`;
  const baseUrl = getPublicAppUrl();
  const days = Array.isArray(statement.summaryJson) ? (statement.summaryJson as never[]) : [];
  await pushLineMessages(
    statement.recipient.lineUserId,
    buildDriverWeeklyDetailMessages({
      weekLabel,
      totalFee: Number(statement.totalFee),
      details: Array.isArray(statement.detailJson) ? (statement.detailJson as never[]) : [],
      confirmUrl: `${baseUrl}/driver-pay/${statement.token}?action=confirm`,
      issueUrl: `${baseUrl}/driver-pay/${statement.token}?action=issue`,
      detailUrl: `${baseUrl}/driver-pay/${statement.token}`,
      days,
      rates: driverRates,
    }),
    'driver'
  );

  await prisma.driverWeeklyStatement.update({
    where: { id: statement.id },
    data: { detailSentAt: new Date() },
  });
}

export async function toggleDriverAutoSend(siteId: string, enabled: boolean) {
  const user = await requireUser();
  guard(siteId, user);

  const site = await prisma.site.findUnique({ where: { id: siteId }, select: { features: true } });
  const features = (site?.features as Record<string, unknown>) ?? {};
  await prisma.site.update({
    where: { id: siteId },
    data: { features: { ...features, driverAutoSend: enabled } },
  });
  revalidatePath(`/${siteId}/driver-report`);
}
