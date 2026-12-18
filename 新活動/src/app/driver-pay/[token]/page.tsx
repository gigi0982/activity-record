import { redirect } from 'next/navigation';
import { AlertTriangle, CheckCircle2, FileSearch, MessageSquare } from 'lucide-react';
import { prisma } from '@/lib/prisma';
import { SubmitButton } from '@/components/SubmitButton';
import { driverPeriodLabel, getDriverFacingTripNote } from '@/lib/driver-weekly-line';
import { getDriverConfirmBlock, respondToDriverStatement, sendDriverWeeklyDetail } from '@/lib/driver-statement';
import { canRespondFrom, type DriverPayResponse } from '@/lib/driver-statement-state';

type DriverPayAction = DriverPayResponse | 'detail';

const STATUS_TEXT: Record<string, string> = {
  sent: '尚未回覆',
  acknowledged: '已確認收悉',
  confirmed: '已確認薪資無誤',
  issue: '已回報異常',
};

const ACTION_TEXT: Record<DriverPayAction, string> = {
  ack: '確認收悉',
  confirm: '正確無誤',
  issue: '異常回報',
  detail: '重新發送明細到 LINE',
};

const RESULT_TEXT: Record<string, { tone: string; message: string }> = {
  saved: { tone: 'border-emerald-200 bg-emerald-50 text-emerald-700', message: '已收到您的回覆，據點端會同步看到。' },
  unchanged: { tone: 'border-slate-200 bg-slate-50 text-slate-700', message: '這張薪資單已有回覆，沒有做任何變更。' },
  'detail-sent': { tone: 'border-amber-200 bg-amber-50 text-amber-700', message: '明細已重新發送到 LINE，下方也同步顯示完整內容。' },
  'detail-failed': { tone: 'border-red-200 bg-red-50 text-red-700', message: 'LINE 明細發送失敗，下方仍可直接查看明細並確認。' },
  stale: { tone: 'border-amber-200 bg-amber-50 text-amber-700', message: '這張薪資單的內容已更新，無法確認。請改用據點最新發送的薪資單。' },
  duplicate: { tone: 'border-slate-200 bg-slate-50 text-slate-700', message: '本週薪資您已經確認過，不需重複確認。' },
};

type SummaryRow = {
  date: string;
  weekdayLabel: string;
  fee: number;
  tripCount: number;
  calcNote?: string;
};

type DetailRow = {
  id: string;
  date: string;
  weekdayLabel: string;
  elderName: string | null;
  directionLabel: string;
  fee: number;
  notes: string | null;
};

type DetailGroup = SummaryRow & {
  details: DetailRow[];
};

export default async function DriverPayResponsePage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ action?: string; result?: string }>;
}) {
  const { token } = await params;
  const { action, result } = await searchParams;
  const statement = await prisma.driverWeeklyStatement.findUnique({
    where: { token },
    include: { recipient: true, site: true },
  });

  if (!statement || !statement.recipient.isActive) {
    return (
      <div className="mx-auto max-w-xl p-6">
        <div className="rounded-2xl border border-red-200 bg-red-50 p-6 text-center text-red-700">
          查無這筆司機薪資通知，可能連結已失效。
        </div>
      </div>
    );
  }

  // 開啟連結（含 LINE 預覽、重新整理、返回）只呈現資訊；按下按鈕送出才會寫入。
  const requested = normalizeAction(action);

  async function respondAction(formData: FormData) {
    'use server';
    const chosen = normalizeAction(String(formData.get('action') || ''));
    let outcome = 'unchanged';
    if (chosen === 'detail') {
      try {
        await sendDriverWeeklyDetail(token);
        outcome = 'detail-sent';
      } catch {
        outcome = 'detail-failed';
      }
    } else if (chosen) {
      outcome = await respondToDriverStatement(token, chosen);
      if (outcome === 'saved' && chosen === 'issue') {
        // 自動將接送明細推送給司機供核對；失敗仍可在網頁上查看。
        await sendDriverWeeklyDetail(token).catch(() => {});
      }
    }
    redirect(`/driver-pay/${token}?result=${outcome}`);
  }

  // 已過期或本週已確認過的薪資單：保留供查閱，但不能再確認。
  const confirmBlock = await getDriverConfirmBlock(statement);
  const summaryRows = Array.isArray(statement.summaryJson) ? (statement.summaryJson as SummaryRow[]) : [];
  const detailRows = Array.isArray(statement.detailJson) ? (statement.detailJson as DetailRow[]) : [];
  const detailGroups = groupTripDetailsByDate(detailRows, summaryRows);
  const activeSummaryRows = summaryRows.filter((row) => row.tripCount > 0);
  const totalTripCount = summaryRows.reduce((sum, row) => sum + row.tripCount, 0);

  return (
    <div className="min-h-screen bg-slate-50 px-4 py-6">
      <div className="mx-auto max-w-3xl space-y-4">
        <div className="overflow-hidden rounded-3xl bg-white shadow-sm">
          <div className="bg-slate-900 p-6 text-white">
            <div className="text-sm text-orange-200">{statement.site.name}</div>
            <h1 className="mt-2 text-2xl font-bold">週薪摘要</h1>
            <p className="mt-1 text-sm text-slate-300">
              {driverPeriodLabel(statement.weekStart, statement.weekEnd, summaryRows)}
            </p>
            <div className="mt-5 grid gap-3 sm:grid-cols-2">
              <div className="rounded-2xl bg-white/10 p-4">
                <div className="text-xs text-slate-300">總薪資</div>
                <div className="mt-1 text-3xl font-bold text-orange-200">${Number(statement.totalFee).toLocaleString()}</div>
              </div>
              <div className="rounded-2xl bg-white/10 p-4">
                <div className="text-xs text-slate-300">總趟數</div>
                <div className="mt-1 text-3xl font-bold">{totalTripCount} 趟</div>
              </div>
            </div>
          </div>

          <div className="p-6">
            {result && RESULT_TEXT[result] ? (
              <div role="status" className={`mb-4 rounded-xl border px-4 py-3 text-sm ${RESULT_TEXT[result].tone}`}>
                {RESULT_TEXT[result].message}
              </div>
            ) : null}
            <div className="mb-4 text-sm text-gray-600">
              目前狀態：<span className="font-semibold text-gray-900">{STATUS_TEXT[statement.status]}</span>
            </div>
            {confirmBlock && result !== confirmBlock ? (
              <div role="alert" className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
                {confirmBlock === 'duplicate'
                  ? '本週薪資您已經確認過，這張僅供查閱。'
                  : '這張薪資單已過期：發送後車趟或費率有異動，或本週已用另一個金額確認。僅供查閱，無法確認；請以據點最新發送的薪資單為準。'}
              </div>
            ) : null}
            {requested && (requested === 'detail' || (canRespondFrom(statement.status, requested) && !(confirmBlock && requested === 'confirm'))) ? (
              <form action={respondAction} className="mb-4 rounded-2xl border border-sky-200 bg-sky-50 p-4">
                <input type="hidden" name="action" value={requested} />
                <p className="mb-3 text-sm text-sky-800">尚未送出，請按下方按鈕完成。</p>
                <SubmitButton
                  pendingText="送出中…"
                  className="w-full rounded-xl bg-sky-600 px-4 py-3 text-base font-bold text-white hover:bg-sky-700 disabled:opacity-60"
                >
                  {ACTION_TEXT[requested]}
                </SubmitButton>
              </form>
            ) : null}

            {activeSummaryRows.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-gray-200 px-4 py-6 text-center text-sm text-gray-400">
                本週沒有接送紀錄
              </div>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {activeSummaryRows.map((row) => (
                  <div key={row.date} className="rounded-2xl border border-orange-100 bg-orange-50 p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <div className="font-semibold text-orange-900">{row.weekdayLabel}</div>
                        <div className="mt-1 text-xs text-orange-700">{row.date}</div>
                      </div>
                      <div className="rounded-full bg-white px-2 py-1 text-xs font-semibold text-orange-700">
                        {row.tripCount} 趟
                      </div>
                    </div>
                    <div className="mt-3 text-2xl font-bold text-orange-600">${row.fee.toLocaleString()}</div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="rounded-2xl bg-white p-6 shadow-sm">
          <div className="mb-4 flex items-center gap-2">
            <FileSearch className="h-5 w-5 text-slate-600" />
            <h2 className="text-lg font-semibold text-gray-900">薪資明細</h2>
          </div>
          <div className="space-y-3">
            {detailGroups.length === 0 ? (
              <div className="rounded-xl border border-dashed border-gray-200 px-4 py-8 text-center text-sm text-gray-400">
                本週沒有明細資料
              </div>
            ) : (
              detailGroups.map((group) => (
                <div key={group.date} className="overflow-hidden rounded-2xl border border-orange-100 bg-white shadow-sm">
                  <div className="bg-orange-50 px-4 py-3">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="font-semibold text-orange-900">
                          {group.weekdayLabel} {group.date}
                        </p>
                        <p className="mt-1 text-sm text-orange-700">{group.tripCount} 趟接送</p>
                      </div>
                      <div className="text-right">
                        <p className="text-xs text-orange-700">當日薪資</p>
                        <p className="text-xl font-bold text-orange-600">${group.fee.toLocaleString()}</p>
                      </div>
                    </div>
                    {group.calcNote ? <p className="mt-2 text-xs text-orange-700">{group.calcNote}</p> : null}
                  </div>
                  <div className="divide-y divide-gray-100">
                    {group.details.map((detail, index) => (
                      <div key={`${detail.id}-${detail.date}`} className="flex gap-3 px-4 py-3">
                        <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-gray-100 text-xs font-semibold text-gray-500">
                          {index + 1}
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="font-medium text-gray-900">
                            {detail.directionLabel}
                            {detail.elderName ? `｜${detail.elderName}` : ''}
                          </p>
                          {getDriverFacingTripNote(detail.notes) ? (
                            <p className="mt-1 text-sm text-gray-500">{getDriverFacingTripNote(detail.notes)}</p>
                          ) : null}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ))
            )}
          </div>

          <div className="mt-5 grid gap-3 sm:grid-cols-2">
            <form action={respondAction}>
              <input type="hidden" name="action" value="confirm" />
              <SubmitButton
                pendingText="送出中…"
                disabled={!canRespondFrom(statement.status, 'confirm') || Boolean(confirmBlock)}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-3 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-40"
              >
                <CheckCircle2 className="h-4 w-4" />
                ✅ 正確無誤
              </SubmitButton>
            </form>
            <form action={respondAction}>
              <input type="hidden" name="action" value="issue" />
              <SubmitButton
                pendingText="送出中…"
                disabled={!canRespondFrom(statement.status, 'issue')}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-700 hover:bg-red-100 disabled:opacity-40"
              >
                <AlertTriangle className="h-4 w-4" />
                ⚠️ 異常回報
              </SubmitButton>
            </form>
          </div>

          <form action={respondAction} className="mt-3 text-center">
            <input type="hidden" name="action" value="detail" />
            <SubmitButton
              pendingText="發送中…"
              className="inline-flex items-center gap-2 text-sm font-medium text-sky-700 hover:text-sky-800 disabled:opacity-60"
            >
              <MessageSquare className="h-4 w-4" />
              重新發送明細到 LINE
            </SubmitButton>
          </form>
        </div>
      </div>
    </div>
  );
}

function normalizeAction(value: string | undefined): DriverPayAction | null {
  return value === 'ack' || value === 'detail' || value === 'confirm' || value === 'issue'
    ? value
    : null;
}

function groupTripDetailsByDate(details: DetailRow[], summaryRows: SummaryRow[]): DetailGroup[] {
  const summaryLookup = new Map(summaryRows.map((row) => [row.date, row]));
  const groups = new Map<string, DetailGroup>();

  details.forEach((detail) => {
    const summary = summaryLookup.get(detail.date);
    const existing = groups.get(detail.date);
    if (existing) {
      existing.details.push(detail);
      return;
    }

    groups.set(detail.date, {
      date: detail.date,
      weekdayLabel: summary?.weekdayLabel ?? detail.weekdayLabel,
      fee: summary?.fee ?? 0,
      tripCount: summary?.tripCount ?? 0,
      calcNote: summary?.calcNote,
      details: [detail],
    });
  });

  return Array.from(groups.values())
    .map((group) => ({
      ...group,
      fee: group.fee || group.details.reduce((sum, detail) => sum + detail.fee, 0),
      tripCount: group.tripCount || group.details.length,
    }))
    .sort((a, b) => a.date.localeCompare(b.date));
}
