import Link from 'next/link';
import { AlertTriangle, CheckCircle2, FileSearch, MessageSquare } from 'lucide-react';
import { prisma } from '@/lib/prisma';
import { LineConfigurationError, LinePushError } from '@/lib/line';
import { getDriverFacingTripNote } from '@/lib/driver-weekly-line';
import { sendDriverWeeklyDetailToLine } from '@/app/[site]/driver-report/actions';

type DriverPayAction = 'ack' | 'detail' | 'confirm' | 'issue';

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
  searchParams: Promise<{ action?: string }>;
}) {
  const { token } = await params;
  const { action } = await searchParams;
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

  const statusMessage = await processAction(statement.id, token, normalizeAction(action));
  const refreshed = await prisma.driverWeeklyStatement.findUniqueOrThrow({
    where: { token },
    include: { recipient: true, site: true },
  });

  const summaryRows = Array.isArray(refreshed.summaryJson) ? (refreshed.summaryJson as SummaryRow[]) : [];
  const detailRows = Array.isArray(refreshed.detailJson) ? (refreshed.detailJson as DetailRow[]) : [];
  const detailGroups = groupTripDetailsByDate(detailRows, summaryRows);
  const activeSummaryRows = summaryRows.filter((row) => row.tripCount > 0);
  const totalTripCount = summaryRows.reduce((sum, row) => sum + row.tripCount, 0);

  return (
    <div className="min-h-screen bg-slate-50 px-4 py-6">
      <div className="mx-auto max-w-3xl space-y-4">
        <div className="overflow-hidden rounded-3xl bg-white shadow-sm">
          <div className="bg-slate-900 p-6 text-white">
            <div className="text-sm text-orange-200">{refreshed.site.name}</div>
            <h1 className="mt-2 text-2xl font-bold">週薪摘要</h1>
            <p className="mt-1 text-sm text-slate-300">
              {refreshed.weekStart.toISOString().split('T')[0]} ～ {refreshed.weekEnd.toISOString().split('T')[0]}
            </p>
            <div className="mt-5 grid gap-3 sm:grid-cols-2">
              <div className="rounded-2xl bg-white/10 p-4">
                <div className="text-xs text-slate-300">總薪資</div>
                <div className="mt-1 text-3xl font-bold text-orange-200">${Number(refreshed.totalFee).toLocaleString()}</div>
              </div>
              <div className="rounded-2xl bg-white/10 p-4">
                <div className="text-xs text-slate-300">總趟數</div>
                <div className="mt-1 text-3xl font-bold">{totalTripCount} 趟</div>
              </div>
            </div>
          </div>

          <div className="p-6">
            {statusMessage ? (
              <div className={`mb-4 rounded-xl border px-4 py-3 text-sm ${statusMessage.tone}`}>
                {statusMessage.icon}
                <span className="ml-2">{statusMessage.message}</span>
              </div>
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
            <Link
              href={`/driver-pay/${token}?action=confirm`}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-3 text-sm font-semibold text-white hover:bg-emerald-700"
            >
              <CheckCircle2 className="h-4 w-4" />
              ✅ 正確無誤
            </Link>
            <Link
              href={`/driver-pay/${token}?action=issue`}
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-700 hover:bg-red-100"
            >
              <AlertTriangle className="h-4 w-4" />
              ⚠️ 異常回報
            </Link>
          </div>

          <div className="mt-3 text-center">
            <Link
              href={`/driver-pay/${token}?action=detail`}
              className="inline-flex items-center gap-2 text-sm font-medium text-sky-700 hover:text-sky-800"
            >
              <MessageSquare className="h-4 w-4" />
              重新發送明細到 LINE
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}

async function processAction(statementId: string, token: string, action: DriverPayAction | null) {
  if (!action) return null;

  if (action === 'ack') {
    await prisma.driverWeeklyStatement.update({
      where: { id: statementId },
      data: {
        status: 'acknowledged',
        respondedAt: new Date(),
        responseNote: '司機已確認收悉週薪卡片',
      },
    });
    return {
      tone: 'border-sky-200 bg-sky-50 text-sky-700',
      icon: <CheckCircle2 className="inline h-4 w-4" />,
      message: '已記錄為「確認收悉」，如需細項可再查看下方明細。',
    };
  }

  if (action === 'detail') {
    try {
      await sendDriverWeeklyDetailToLine(token);
      return {
        tone: 'border-amber-200 bg-amber-50 text-amber-700',
        icon: <MessageSquare className="inline h-4 w-4" />,
        message: '明細已重新發送到 LINE，下方也同步顯示完整內容。',
      };
    } catch (error) {
      return {
        tone: 'border-red-200 bg-red-50 text-red-700',
        icon: <AlertTriangle className="inline h-4 w-4" />,
        message:
          error instanceof LineConfigurationError || error instanceof LinePushError
            ? 'LINE 明細發送失敗，下方仍可直接查看明細並確認。'
            : '無法重新發送明細，下方仍可直接查看明細並確認。',
      };
    }
  }

  if (action === 'confirm') {
    await prisma.driverWeeklyStatement.update({
      where: { id: statementId },
      data: {
        status: 'confirmed',
        respondedAt: new Date(),
        responseNote: '司機確認薪資無誤',
      },
    });
    return {
      tone: 'border-emerald-200 bg-emerald-50 text-emerald-700',
      icon: <CheckCircle2 className="inline h-4 w-4" />,
      message: '已收到「確認無誤」，據點端會同步看到這筆回覆。',
    };
  }

  await prisma.driverWeeklyStatement.update({
    where: { id: statementId },
    data: {
      status: 'issue',
      respondedAt: new Date(),
      responseNote: '司機回報薪資異常，請核對',
    },
  });
  // 自動將接送明細推送給司機，供對照核對
  try {
    await sendDriverWeeklyDetailToLine(token);
  } catch {
    // 靜默失敗：網頁上仍可查看明細
  }
  return {
    tone: 'border-red-200 bg-red-50 text-red-700',
    icon: <AlertTriangle className="inline h-4 w-4" />,
    message: '已標記為「⚠️ 異常回報」，本週接送名單已發送到您的 LINE，請核對後聯繫管理員。',
  };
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
