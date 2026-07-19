import Link from 'next/link';
import { ArrowLeft, Car, MessageSquare, Send, Trash2, Clock } from 'lucide-react';
import { prisma } from '@/lib/prisma';
import {
  buildDriverWeeklySummary,
  type DriverWeeklyDaySummary,
} from '@/lib/driver-weekly-line';
import { formatDate, formatWeekLabel, getCurrentWeekInput, getMonthRange, getWeekRange, todayTW } from '@/lib/utils';
import {
  createDriverLineRecipient,
  createTrip,
  deleteDriverLineRecipient,
  deleteTrip,
  sendDriverWeeklyStatement,
  toggleDriverAutoSend,
} from './actions';
import { DriverLineTestButton } from './DriverLineTestButton';

function statusTone(status: string) {
  switch (status) {
    case 'confirmed':
      return 'bg-emerald-50 text-emerald-700';
    case 'issue':
      return 'bg-red-50 text-red-700';
    case 'acknowledged':
      return 'bg-sky-50 text-sky-700';
    default:
      return 'bg-amber-50 text-amber-700';
  }
}

function statusLabel(status: string) {
  switch (status) {
    case 'confirmed':
      return '司機確認無誤';
    case 'issue':
      return '司機回報異常';
    case 'acknowledged':
      return '已確認收悉';
    default:
      return '已發送';
  }
}

export default async function DriverReportPage({
  params,
  searchParams,
}: {
  params: Promise<{ site: string }>;
  searchParams: Promise<{ month?: string; week?: string; line?: string; reason?: string }>;
}) {
  const { site: siteId } = await params;
  const sp = await searchParams;
  const now = new Date();
  const defaultMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const month = sp.month || defaultMonth;
  const week = sp.week || getCurrentWeekInput(now);
  const { start, end } = getMonthRange(month);
  const weekRange = getWeekRange(week);

  const [elders, trips, weeklyTrips, recipients, statements, site] = await Promise.all([
    prisma.elder.findMany({
      where: { siteId, isActive: true },
      select: { id: true, name: true },
      orderBy: { name: 'asc' },
    }),
    prisma.driverTrip.findMany({
      where: { siteId, date: { gte: start, lt: end } },
      include: { elder: { select: { name: true } } },
      orderBy: { date: 'desc' },
    }),
    prisma.driverTrip.findMany({
      where: { siteId, date: { gte: weekRange.start, lt: weekRange.end } },
      include: { elder: { select: { name: true } } },
      orderBy: [{ date: 'asc' }, { createdAt: 'asc' }],
    }),
    prisma.driverLineRecipient.findMany({
      where: { siteId, isActive: true },
      orderBy: { createdAt: 'desc' },
    }),
    prisma.driverWeeklyStatement.findMany({
      where: { siteId },
      include: { recipient: true },
      orderBy: { sentAt: 'desc' },
      take: 12,
    }),
    prisma.site.findUnique({ where: { id: siteId }, select: { features: true, feeRates: true } }),
  ]);

  const autoSend = (site?.features as Record<string, unknown>)?.driverAutoSend === true;
  const feeRates = (site?.feeRates as Record<string, number> | null) ?? {};
  const driverRates =
    feeRates.driverFee > 0 && feeRates.driverMinDaily > 0
      ? { perTrip: feeRates.driverFee, minDaily: feeRates.driverMinDaily }
      : undefined;

  // 本週是否已鎖定（有確認無誤的週薪單）
  const weekLocked = await prisma.driverWeeklyStatement.count({
    where: { siteId, status: 'confirmed', weekStart: weekRange.start },
  }) > 0;

  const totalFee = trips.reduce((s, t) => s + (t.fee ? Number(t.fee) : 0), 0);
  const weeklySummary = buildDriverWeeklySummary(weekRange.start, weeklyTrips, driverRates);

  async function addAction(formData: FormData) {
    'use server';
    await createTrip(siteId, formData);
  }

  return (
    <div className="max-w-5xl mx-auto p-4">
      <Link
        href={`/${siteId}`}
        className="inline-flex items-center gap-1 text-gray-600 text-sm mb-4 hover:text-gray-800"
      >
        <ArrowLeft className="w-4 h-4" />
        返回
      </Link>

      <h1 className="text-xl font-bold text-gray-800 mb-4 flex items-center gap-2">
        <Car className="w-5 h-5 text-orange-500" />
        司機接送報表
      </h1>

      {sp.line === 'sent' ? (
        <div className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-700">
          司機週薪 LINE 已送出。
        </div>
      ) : null}
      {sp.line === 'test-sent' ? (
        <div className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-700">
          司機 LINE 測試訊息已送出，請司機確認是否收到。
        </div>
      ) : null}
      {sp.line === 'failed' ? (
        <div className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700">
          {sp.reason === 'missing-token'
            ? 'LINE 發送失敗：尚未設定 LINE_DRIVER_CHANNEL_ACCESS_TOKEN。'
            : sp.reason === 'missing-recipient'
              ? 'LINE 發送失敗：請先新增司機 LINE 綁定。'
              : 'LINE 發送失敗：請確認 LINE User ID 與官方帳號設定。'}
        </div>
      ) : null}

      <div className="grid gap-4 xl:grid-cols-[1.15fr_0.85fr]">
        <div className="space-y-4">
          <section className="bg-white rounded-xl shadow-sm p-4">
            <div className="mb-3 flex items-center gap-2">
              <MessageSquare className="h-5 w-5 text-green-600" />
              <h2 className="text-base font-semibold text-gray-800">司機 LINE 綁定</h2>
            </div>
            <form action={async (formData: FormData) => {
              'use server';
              await createDriverLineRecipient(siteId, formData);
            }} className="grid gap-3 md:grid-cols-[1fr_1fr_1fr_auto]">
              <input
                name="displayName"
                placeholder="司機名稱"
                className="rounded-lg border border-gray-300 px-3 py-2 text-sm"
              />
              <input
                name="lineUserId"
                placeholder="LINE User ID（U...）"
                required
                className="rounded-lg border border-gray-300 px-3 py-2 text-sm"
              />
              <input
                name="notes"
                placeholder="備註（選填）"
                className="rounded-lg border border-gray-300 px-3 py-2 text-sm"
              />
              <button className="rounded-lg bg-green-600 px-4 py-2 text-sm font-medium text-white hover:bg-green-700">
                新增
              </button>
            </form>

            <div className="mt-4 space-y-2">
              {recipients.length === 0 ? (
                <div className="rounded-lg border border-dashed border-gray-200 px-4 py-6 text-center text-sm text-gray-400">
                  尚未設定司機 LINE 綁定
                </div>
              ) : (
                recipients.map((recipient) => (
                  <div key={recipient.id} className="flex items-center justify-between rounded-lg border border-gray-100 bg-gray-50 px-3 py-3">
                    <div>
                      <div className="font-medium text-gray-800">{recipient.displayName || '未命名司機'}</div>
                      <div className="text-xs text-gray-500 font-mono">{recipient.lineUserId}</div>
                      {recipient.notes ? <div className="text-xs text-gray-500 mt-1">{recipient.notes}</div> : null}
                    </div>
                    <div className="flex items-center gap-2">
                      <DriverLineTestButton siteId={siteId} recipientId={recipient.id} />
                      <form
                        action={async () => {
                          'use server';
                          await deleteDriverLineRecipient(siteId, recipient.id);
                        }}
                      >
                        <button aria-label={`停用 ${recipient.displayName || recipient.lineUserId} 的司機 LINE 綁定`} className="rounded p-1 text-red-500 hover:bg-red-50">
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </form>
                    </div>
                  </div>
                ))
              )}
            </div>
          </section>

          <section className="bg-white rounded-xl shadow-sm p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-semibold text-gray-800">每週薪資 LINE 發送</h2>
                <p className="mt-1 text-sm text-gray-500">
                  先確認週一到週五卡片，再一鍵發送給司機；司機可回覆確認或異常。
                </p>
              </div>
              <form className="flex items-center gap-2">
                <input
                  type="week"
                  name="week"
                  defaultValue={week}
                  className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm"
                />
                <button className="rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm hover:bg-gray-50">
                  查詢
                </button>
              </form>
            </div>

            <div className="mb-4 rounded-xl bg-orange-50 px-4 py-3 text-sm text-orange-800">
              週別：<span className="font-semibold">{formatWeekLabel(week)}</span>，本週薪資合計{' '}
              <span className="font-semibold">${weeklySummary.totalFee.toLocaleString()}</span>
              {driverRates && (
                <span className="ml-3 text-xs text-orange-600">
                  每趟 ${driverRates.perTrip}，每日保底 ${driverRates.minDaily.toLocaleString()}
                </span>
              )}
              {weekLocked && (
                <span className="ml-3 inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
                  🔒 司機已確認無誤・薪資鎖定
                </span>
              )}
            </div>

            <div className="grid gap-3 md:grid-cols-5">
              {weeklySummary.days.map((day) => (
                <WeekdaySalaryCard key={day.date} day={day} />
              ))}
            </div>

            <form
              action={async (formData: FormData) => {
                'use server';
                await sendDriverWeeklyStatement(siteId, formData);
              }}
              className="mt-4 grid gap-3 md:grid-cols-[1fr_auto_auto]"
            >
              <input type="hidden" name="week" value={week} />
              <select
                name="recipientId"
                defaultValue={recipients[0]?.id || ''}
                required
                className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm"
              >
                <option value="" disabled>
                  選擇發送對象
                </option>
                {recipients.map((recipient) => (
                  <option key={recipient.id} value={recipient.id}>
                    {recipient.displayName || recipient.lineUserId}
                  </option>
                ))}
              </select>
              <button
                type="submit"
                disabled={recipients.length === 0}
                className="inline-flex items-center justify-center gap-2 rounded-lg bg-orange-500 px-4 py-2 text-sm font-medium text-white hover:bg-orange-600 disabled:opacity-60"
              >
                <Send className="h-4 w-4" />
                發送週薪 LINE
              </button>
              <Link
                href={`/${siteId}/driver-report?week=${encodeURIComponent(week)}`}
                className="inline-flex items-center justify-center rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm hover:bg-gray-50"
              >
                重新整理
              </Link>
            </form>
          </section>

          {/* ── 自動發送設定 ── */}
          <section className="bg-white rounded-xl shadow-sm p-4">
            <div className="flex items-center gap-2 mb-3">
              <Clock className="h-5 w-5 text-orange-500" />
              <h2 className="text-base font-semibold text-gray-800">每週自動發送設定</h2>
            </div>
            <p className="text-sm text-gray-500 mb-4">
              開啟後，系統每週五下午四點（台灣時間）自動將本週薪資 LINE 傳送給所有已設定的司機。
              司機確認無誤後，該週趟次資料將自動鎖定無法更改。
            </p>
            <div className={`rounded-xl border px-4 py-3 flex items-center justify-between ${autoSend ? 'border-emerald-200 bg-emerald-50' : 'border-gray-200 bg-gray-50'}`}>
              <div>
                <div className={`text-sm font-semibold ${autoSend ? 'text-emerald-700' : 'text-gray-600'}`}>
                  {autoSend ? '✅ 自動發送已開啟' : '每週五自動發送（已關閉）'}
                </div>
                {autoSend && (
                  <div className="text-xs text-emerald-600 mt-0.5">每週五 16:00 自動發送給所有司機</div>
                )}
              </div>
              <form
                action={async () => {
                  'use server';
                  await toggleDriverAutoSend(siteId, !autoSend);
                }}
              >
                <button
                  type="submit"
                  className={`rounded-lg px-4 py-2 text-sm font-medium ${
                    autoSend
                      ? 'bg-gray-200 text-gray-700 hover:bg-gray-300'
                      : 'bg-orange-500 text-white hover:bg-orange-600'
                  }`}
                >
                  {autoSend ? '關閉自動發送' : '開啟自動發送'}
                </button>
              </form>
            </div>
          </section>

          <section className="bg-white rounded-xl shadow-sm p-4">
            <h2 className="text-base font-semibold text-gray-800 mb-3">最近發送紀錄</h2>
            <div className="space-y-2">
              {statements.length === 0 ? (
                <div className="rounded-lg border border-dashed border-gray-200 px-4 py-6 text-center text-sm text-gray-400">
                  尚未發送週薪通知
                </div>
              ) : (
                statements.map((statement) => (
                  <div key={statement.id} className="rounded-lg border border-gray-100 bg-gray-50 px-3 py-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="font-medium text-gray-800">
                          {statement.recipient.displayName || statement.recipient.lineUserId}
                        </div>
                        <div className="mt-1 text-xs text-gray-500">
                          {formatDate(statement.weekStart)} ～ {formatDate(statement.weekEnd)} ｜ ${Number(statement.totalFee).toLocaleString()}
                        </div>
                      </div>
                      <span className={`rounded-full px-2.5 py-1 text-xs font-medium ${statusTone(statement.status)}`}>
                        {statusLabel(statement.status)}
                      </span>
                    </div>
                    <div className="mt-2 text-xs text-gray-500">
                      發送時間 {statement.sentAt.toLocaleString('zh-TW')}
                      {statement.respondedAt ? ` ｜ 回覆時間 ${statement.respondedAt.toLocaleString('zh-TW')}` : ''}
                      {statement.responseNote ? ` ｜ ${statement.responseNote}` : ''}
                    </div>
                  </div>
                ))
              )}
            </div>
          </section>
        </div>

        <div className="space-y-4">
          <form action={addAction} className="bg-white rounded-xl shadow-sm p-4 space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <input
                type="date"
                name="date"
                required
                defaultValue={todayTW()}
                className="px-3 py-2 border border-gray-300 rounded-lg text-sm"
              />
              <select
                name="direction"
                className="px-3 py-2 border border-gray-300 rounded-lg text-sm"
              >
                <option value="pickup">接送（去程）</option>
                <option value="dropoff">接送（回程）</option>
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <select
                name="elderId"
                defaultValue=""
                className="px-3 py-2 border border-gray-300 rounded-lg text-sm"
              >
                <option value="">長者（選填）</option>
                {elders.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.name}
                  </option>
                ))}
              </select>
              <input
                type="number"
                name="fee"
                placeholder="車資（選填）"
                className="px-3 py-2 border border-gray-300 rounded-lg text-sm"
              />
            </div>
            <input
              name="notes"
              placeholder="備註（選填）"
              className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
            />
            <button
              type="submit"
              className="w-full py-2 bg-orange-500 text-white rounded-lg text-sm font-medium hover:bg-orange-600"
            >
              新增趟次
            </button>
          </form>

          <form className="flex gap-2">
            <input
              type="month"
              name="month"
              defaultValue={month}
              className="flex-1 px-3 py-2 border border-gray-300 rounded-lg text-sm bg-white"
            />
            <button type="submit" className="px-4 py-2 bg-white border rounded-lg text-sm">
              查詢
            </button>
          </form>

          <div className="bg-white rounded-xl shadow-sm p-3 text-sm">
            {month}：<b>{trips.length}</b> 趟，車資合計 <b>${totalFee.toLocaleString()}</b>
          </div>

          <div className="bg-white rounded-xl shadow-sm divide-y">
            {trips.length === 0 ? (
              <p className="p-8 text-center text-sm text-gray-400">本月無趟次</p>
            ) : (
              trips.map((t) => (
                <div key={t.id} className="flex items-center justify-between p-3">
                  <div className="text-sm">
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-gray-500">{t.date.toISOString().split('T')[0]}</span>
                      <span className="text-xs bg-gray-100 rounded px-2 py-0.5">
                        {t.direction === 'pickup' ? '去程' : '回程'}
                      </span>
                      {t.elder && <span className="font-medium">{t.elder.name}</span>}
                    </div>
                    {t.notes && <div className="text-xs text-gray-500 mt-0.5">{t.notes}</div>}
                  </div>
                  <div className="flex items-center gap-3">
                    {t.fee && (
                      <span className="font-semibold text-orange-600">${Number(t.fee).toLocaleString()}</span>
                    )}
                    <form
                      action={async () => {
                        'use server';
                        await deleteTrip(siteId, t.id);
                      }}
                    >
                      <button type="submit" className="text-red-500 hover:text-red-700 p-1">
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </form>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function WeekdaySalaryCard({ day }: { day: DriverWeeklyDaySummary }) {
  return (
    <div className="rounded-xl border border-orange-100 bg-orange-50 p-4">
      <div className="text-sm font-semibold text-orange-900">{day.weekdayLabel}</div>
      <div className="mt-1 text-xs text-orange-700">{day.date}</div>
      <div className="mt-3 text-xl font-bold text-orange-600">${day.fee.toLocaleString()}</div>
      <div className="mt-1 text-xs text-orange-700">{day.tripCount} 趟</div>
      {day.calcNote && (
        <div className="mt-1 text-xs text-orange-500 leading-tight">{day.calcNote}</div>
      )}
    </div>
  );
}
