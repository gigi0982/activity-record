'use server';

import { revalidatePath } from 'next/cache';
import { prisma } from '@/lib/prisma';
import { requireUser } from '@/lib/session';
import { canAccessSite } from '@/lib/auth';
import { redirect } from 'next/navigation';
import { getSiteConfig } from '@/config/sites';
import { pushLineMessages, LineConfigurationError, LinePushError } from '@/lib/line';
import { buildDriverWeeklySummaryFlex, driverPeriodLabel, getPublicAppUrl } from '@/lib/driver-weekly-line';
import { getWeekRange } from '@/lib/utils';
import {
  deliverDriverStatement,
  driverStatementContent,
  getDriverWeekSummary,
  prepareDriverStatement,
} from '@/lib/driver-statement';
import { assertDateNotMonthlyLocked } from '@/lib/monthly-lock-server';
import { syncDriverDailyExpense } from '@/lib/driver-expense';
import { BILLING_TX, isDriverWeekConfirmed } from '@/lib/billing-lock';
import { QUICK_AUTO_DRIVER_NOTE } from '@/lib/quick-registration';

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
  // 車趟與當日駕駛薪資支出在同一個交易內更新，帳務才不會與週薪單脫節。
  await prisma.$transaction(async (tx) => {
    await assertDateNotMonthlyLocked(tx, siteId, tripDate, 'driverTrips');
    // 新增車趟會連帶重寫當日駕駛薪資支出，收支鎖住的月份整筆拒絕。
    await assertDateNotMonthlyLocked(tx, siteId, tripDate, 'finance');
    if (await isDriverWeekConfirmed(tx, siteId, tripDate)) throw new Error('此週薪資已由司機確認無誤，無法新增趟次');
    await tx.driverTrip.create({
      data: {
        siteId,
        date: tripDate,
        elderId,
        direction,
        fee,
        notes: String(formData.get('notes') || '') || null,
      },
    });
    await syncDriverDailyExpense(tx, siteId, tripDate);
  }, BILLING_TX);
  revalidatePath(`/${siteId}/driver-report`);
  revalidatePath(`/${siteId}/fees`);
}

export async function deleteTrip(siteId: string, id: string) {
  const user = await requireUser();
  guard(siteId, user);
  const t = await prisma.driverTrip.findUnique({ where: { id } });
  if (!t || t.siteId !== siteId) throw new Error('NOT_FOUND');
  // 快速登記帶入的車趟另有交通收入帳與後續趟次的自付額，只能回快速登記取消才會一起更正。
  if (t.notes?.startsWith(QUICK_AUTO_DRIVER_NOTE)) throw new Error('快速登記帶入的車趟請回快速登記取消');

  await prisma.$transaction(async (tx) => {
    await assertDateNotMonthlyLocked(tx, siteId, t.date, 'driverTrips');
    await assertDateNotMonthlyLocked(tx, siteId, t.date, 'finance');
    if (await isDriverWeekConfirmed(tx, siteId, t.date)) throw new Error('此週薪資已由司機確認無誤，無法刪除趟次');
    await tx.driverTrip.delete({ where: { id } });
    await syncDriverDailyExpense(tx, siteId, t.date);
  }, BILLING_TX);
  revalidatePath(`/${siteId}/driver-report`);
  revalidatePath(`/${siteId}/fees`);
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
  const siteData = await prisma.site.findUnique({ where: { id: siteId }, select: { name: true } });
  const summary = await getDriverWeekSummary(siteId, weekRange.start);
  const statement = await prepareDriverStatement({
    siteId,
    recipientId,
    weekStart: weekRange.start,
    weekEnd: weekRange.displayEnd,
    summary,
  });
  const baseUrl = getPublicAppUrl();

  const { state, error } = await deliverDriverStatement(statement.id, recipient.lineUserId, [
    buildDriverWeeklySummaryFlex({
      recipientName: recipient.displayName,
      siteName: siteData?.name ?? getSiteConfig(siteId)?.name,
      weekLabel: driverPeriodLabel(statement.weekStart, statement.weekEnd, driverStatementContent(statement).days),
      ...driverStatementContent(statement),
      ackUrl: `${baseUrl}/driver-pay/${statement.token}?action=ack`,
      detailUrl: `${baseUrl}/driver-pay/${statement.token}?action=detail`,
    }),
  ]);

  revalidatePath(`/${siteId}/driver-report`);
  const base = `/${siteId}/driver-report?week=${encodeURIComponent(week)}`;
  if (state === 'accepted') redirect(`${base}&line=sent`);
  if (state === 'unknown') redirect(`${base}&line=unknown`);
  const reason =
    error instanceof LineConfigurationError
      ? 'missing-token'
      : error instanceof LinePushError
        ? 'send-failed'
        : 'unknown';
  redirect(`${base}&line=failed&reason=${reason}`);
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
