import Link from 'next/link';
import { ClipboardList } from 'lucide-react';
import { prisma } from '@/lib/prisma';
import { getCareVisitReminder, normalizeCareVisitRecords } from '@/lib/elder-care';
import { SubmitButton } from '@/components/SubmitButton';
import { Pagination } from '@/components/Pagination';
import { normalizePage, paginateItems } from '@/lib/pagination';
import { returnFormError } from '@/lib/form-error';
import { updateElderCareVisits } from '../actions';
import { CareVisitFields } from '../ElderCareFields';
import { ElderFormWrapper } from '../ElderFormWrapper';
import { ElderTrackingPageShell, EmptyTrackingState } from '../ElderTrackingSummary';
import { requirePageUser } from '@/lib/session';

export default async function ElderCareVisitsPage({
  params,
  searchParams,
}: {
  params: Promise<{ site: string }>;
  searchParams: Promise<{ page?: string }>;
}) {
  await requirePageUser();
  const { site: siteId } = await params;
  const requestedPage = normalizePage((await searchParams).page);

  async function saveCareVisits(elderId: string, formData: FormData) {
    'use server';
    return returnFormError(() => updateElderCareVisits(siteId, elderId, formData));
  }

  const elders = await prisma.elder.findMany({
    where: { siteId, isActive: true },
    select: {
      id: true,
      name: true,
      caseNumber: true,
      intakeDate: true,
      createdAt: true,
      isLivingAlone: true,
      careVisitRecords: true,
    },
    orderBy: { name: 'asc' },
  });

  const items = elders
    .map((elder) => {
      const records = normalizeCareVisitRecords(elder.careVisitRecords);
      const latestRecord = records[0] || null;
      const reminder = getCareVisitReminder({
        isLivingAlone: elder.isLivingAlone,
        intakeDate: elder.intakeDate,
        createdAt: elder.createdAt,
        careVisitRecords: records,
      });

      return {
        isOverdue: reminder.isOverdue,
        name: elder.name,
        element: (
          <div key={elder.id} className="rounded-xl border border-gray-100 bg-white p-4 shadow-sm">
            <ElderFormWrapper action={saveCareVisits.bind(null, elder.id)} resetOnSave>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="text-base font-semibold text-gray-800">{elder.name}</div>
                  <div className="mt-1 text-xs text-gray-500">
                    {elder.caseNumber ? `個案編號 ${elder.caseNumber}` : '尚未設定個案編號'}
                  </div>
                </div>
                <Link
                  href={`/${siteId}/elders/${elder.id}`}
                  className="rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-100"
                >
                  查看長者資料
                </Link>
              </div>

              <div className="mt-3 flex flex-wrap gap-2">
                <span
                  className={`rounded-full border px-2.5 py-1 text-xs font-medium ${
                    elder.isLivingAlone
                      ? 'border-amber-200 bg-amber-50 text-amber-700'
                      : 'border-sky-200 bg-sky-50 text-sky-700'
                  }`}
                >
                  {elder.isLivingAlone ? '獨居長者，每月提醒' : '一般個案，每三個月提醒'}
                </span>
                <span
                  className={`rounded-full border px-2.5 py-1 text-xs font-medium ${
                    reminder.isOverdue
                      ? 'border-red-200 bg-red-50 text-red-700'
                      : 'border-emerald-200 bg-emerald-50 text-emerald-700'
                  }`}
                >
                  {reminder.statusLabel}
                </span>
              </div>

              <div className="mt-3 grid gap-3 rounded-lg bg-gray-50 px-3 py-3 text-sm text-gray-600 md:grid-cols-3">
                <div>
                  <div className="text-xs font-medium text-gray-500">最近訪視</div>
                  <div className="mt-1 font-medium text-gray-800">{latestRecord?.visitedAt || '尚未填寫'}</div>
                </div>
                <div>
                  <div className="text-xs font-medium text-gray-500">下次應填</div>
                  <div className="mt-1 font-medium text-gray-800">{reminder.nextDueDate}</div>
                </div>
                <div>
                  <div className="text-xs font-medium text-gray-500">提醒頻率</div>
                  <div className="mt-1 font-medium text-gray-800">{reminder.intervalLabel}</div>
                </div>
              </div>

              <div className="mt-4">
                <CareVisitFields initialCareVisitRecords={records} />
              </div>

              <div className="mt-4">
                <SubmitButton
                  pendingText="儲存中…"
                  className="w-full rounded-lg bg-emerald-600 px-4 py-3 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
                >
                  儲存關懷訪視紀錄
                </SubmitButton>
              </div>
            </ElderFormWrapper>
          </div>
        ),
      };
    })
    .sort((a, b) => Number(b.isOverdue) - Number(a.isOverdue) || a.name.localeCompare(b.name));
  const paginatedItems = paginateItems(items, requestedPage, 10);

  return (
    <ElderTrackingPageShell
      siteId={siteId}
      title="關懷訪視紀錄"
      description="在這裡直接填寫關懷訪視；逾期個案優先，每頁顯示 10 位長者。"
      icon={ClipboardList}
      count={elders.length}
      actions={
        <Link
          href={`/${siteId}/reports/evaluation-forms?form=care-visits`}
          className="inline-flex min-h-10 items-center rounded-lg bg-slate-800 px-4 py-2 text-sm font-medium text-white hover:bg-slate-900"
        >
          評鑑列印 / 另存 PDF
        </Link>
      }
    >
      {items.length === 0 ? (
        <EmptyTrackingState message="目前沒有長者資料，請先建立長者名單。" />
      ) : (
        <div className="space-y-4">
          <div className="text-center text-sm text-gray-500">
            顯示第 {(paginatedItems.page - 1) * 10 + 1}–{Math.min(paginatedItems.page * 10, items.length)} 位，共 {items.length} 位
          </div>
          {paginatedItems.items.map((item) => item.element)}
          <Pagination
            pathname={`/${siteId}/elders/care-visits`}
            params={{}}
            page={paginatedItems.page}
            totalPages={paginatedItems.totalPages}
          />
        </div>
      )}
    </ElderTrackingPageShell>
  );
}
