import Link from 'next/link';
import { notFound } from 'next/navigation';
import { CheckCircle2, FileImage, Inbox, Trash2 } from 'lucide-react';
import { FinanceType } from '@prisma/client';
import { BackLink } from '@/components/BackLink';
import { Pagination } from '@/components/Pagination';
import { normalizePage } from '@/lib/pagination';
import { resolvePhotoForDisplay } from '@/lib/supabase-storage';
import { getAllSites } from '@/config/sites';
import { EXPENSE_CATEGORIES, INCOME_CATEGORIES } from '@/lib/line-receipt-draft';
import { prisma } from '@/lib/prisma';
import { requirePageUser } from '@/lib/session';
import { confirmLineReceiptDraft, ignoreLineReceiptDraft } from './actions';
import { todayTW } from '@/lib/utils';

const STATUS_LABELS: Record<string, string> = {
  pending: '待確認',
  confirmed: '已入帳',
  ignored: '已忽略',
};

const PAGE_SIZE = 20;

export default async function AdminLineReceiptsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; page?: string }>;
}) {
  const me = await requirePageUser();
  if (me.role !== 'superAdmin' && me.role !== 'financeAdmin') notFound();

  const sp = await searchParams;
  const status = sp.status === 'confirmed' || sp.status === 'ignored' ? sp.status : 'pending';
  const sites = getAllSites();
  // 發票照片是 base64（單張最大 3MB），一次撈 80 筆會產生數百 MB egress，因此改為分頁。
  const total = await prisma.lineReceiptDraft.count({ where: { status } });
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const page = Math.min(normalizePage(sp.page), totalPages);
  const drafts = await prisma.lineReceiptDraft.findMany({
    where: { status },
    orderBy: { createdAt: status === 'pending' ? 'asc' : 'desc' },
    skip: (page - 1) * PAGE_SIZE,
    take: PAGE_SIZE,
  });
  // 私有 bucket 的憑證照片在這裡換成短效簽名連結才能顯示（舊的 base64 原樣保留）。
  const imageUrlByDraftId = new Map(
    await Promise.all(
      drafts.map(async (draft) => [
        draft.id,
        draft.imageDataUrl ? await resolvePhotoForDisplay(draft.imageDataUrl) : null,
      ] as const)
    )
  );
  const today = todayTW();

  return (
    <div className="safe-area-x mx-auto max-w-6xl py-4 sm:py-6">
      <BackLink href="/admin/finance" className="mb-4">返回財務總覽</BackLink>

      <div className="mb-5 rounded-3xl border border-emerald-100 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="flex items-center gap-2 text-2xl font-bold text-gray-900">
              <Inbox className="h-6 w-6 text-emerald-600" />
              LINE 發票草稿
            </h1>
            <p className="mt-2 text-sm leading-6 text-gray-600">
              從 LINE 傳來的照片或文字會先放在這裡，確認據點、分類、金額與日期後才會正式入帳。
            </p>
          </div>
          <div className="rounded-2xl bg-amber-50 px-4 py-3 text-sm text-amber-800">
            LINE 白名單環境變數：<span className="font-mono">LINE_ACCOUNTING_USER_IDS</span>
          </div>
        </div>

        <div className="mt-5 flex flex-wrap gap-2">
          {Object.entries(STATUS_LABELS).map(([key, label]) => (
            <Link
              key={key}
              href={`/admin/line-receipts?status=${key}`}
              className={`rounded-full border px-4 py-2 text-sm font-medium ${
                status === key
                  ? 'border-emerald-500 bg-emerald-600 text-white'
                  : 'border-gray-200 bg-white text-gray-700 hover:bg-gray-50'
              }`}
            >
              {label}
            </Link>
          ))}
        </div>
      </div>

      {drafts.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-gray-300 bg-white p-10 text-center text-gray-500">
          目前沒有{STATUS_LABELS[status]}的 LINE 發票草稿。
        </div>
      ) : (
        <div className="grid gap-4">
          {drafts.map((draft) => {
            const defaultType = draft.suggestedType ?? FinanceType.expense;
            const defaultCategories = defaultType === FinanceType.income ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
            const defaultCategory = draft.suggestedCategory && defaultCategories.some((category) => category === draft.suggestedCategory)
              ? draft.suggestedCategory
              : defaultCategories[0];
            const defaultSiteId = draft.suggestedSiteId && sites.some((site) => site.id === draft.suggestedSiteId)
              ? draft.suggestedSiteId
              : sites[0]?.id ?? '';
            const defaultDescription = draft.rawText
              ? `LINE：${draft.rawText}`
              : `LINE ${draft.messageType === 'image' ? '照片' : '訊息'}草稿 ${draft.id.slice(0, 8)}`;

            return (
              <section key={draft.id} className="rounded-3xl border border-gray-100 bg-white p-5 shadow-sm">
                <div className="grid gap-5 lg:grid-cols-[280px_1fr]">
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">
                        {draft.messageType === 'image' ? '照片草稿' : '文字草稿'}
                      </span>
                      <span className="text-xs text-gray-500">
                        {new Date(draft.createdAt).toLocaleString('zh-TW', { timeZone: 'Asia/Taipei' })}
                      </span>
                    </div>

                    <div className="rounded-2xl bg-gray-50 p-4 text-sm text-gray-700">
                      <div className="font-semibold text-gray-900">來源</div>
                      <div className="mt-2 break-all">{draft.displayName || '未取得名稱'}</div>
                      <div className="mt-1 break-all font-mono text-xs text-gray-500">{draft.lineUserId}</div>
                    </div>

                    {imageUrlByDraftId.get(draft.id) ? (
                      <a href={imageUrlByDraftId.get(draft.id) ?? undefined} target="_blank" rel="noreferrer" className="block overflow-hidden rounded-2xl border border-gray-200 bg-gray-50">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={imageUrlByDraftId.get(draft.id) ?? undefined} alt="LINE 發票照片" className="max-h-80 w-full object-contain" />
                      </a>
                    ) : draft.messageType === 'image' ? (
                      <div className="flex min-h-40 items-center justify-center rounded-2xl border border-dashed border-gray-300 bg-gray-50 text-sm text-gray-500">
                        <FileImage className="mr-2 h-5 w-5" />
                        照片未儲存或超過大小限制
                      </div>
                    ) : null}

                    {draft.rawText ? (
                      <div className="rounded-2xl border border-gray-100 bg-gray-50 p-4 text-sm leading-6 text-gray-700">
                        {draft.rawText}
                      </div>
                    ) : null}
                  </div>

                  {draft.status === 'pending' ? (
                    <div className="space-y-4">
                      <form action={confirmLineReceiptDraft.bind(null, draft.id)} className="grid gap-4 md:grid-cols-2 xl:grid-cols-6">
                        <label className="block">
                          <span className="text-sm font-medium text-gray-700">據點</span>
                          <select name="siteId" defaultValue={defaultSiteId} className="mt-1 w-full rounded-xl border border-gray-200 px-3 py-3 text-base">
                            {sites.map((site) => (
                              <option key={site.id} value={site.id}>{site.name}</option>
                            ))}
                          </select>
                        </label>

                        <label className="block">
                          <span className="text-sm font-medium text-gray-700">類型</span>
                          <select name="type" defaultValue={defaultType} className="mt-1 w-full rounded-xl border border-gray-200 px-3 py-3 text-base">
                            <option value={FinanceType.expense}>支出</option>
                            <option value={FinanceType.income}>收入</option>
                          </select>
                        </label>

                        <label className="block xl:col-span-2">
                          <span className="text-sm font-medium text-gray-700">分類</span>
                          <select name="category" defaultValue={defaultCategory} className="mt-1 w-full rounded-xl border border-gray-200 px-3 py-3 text-base">
                            <optgroup label="支出">
                              {EXPENSE_CATEGORIES.map((category) => (
                                <option key={category} value={category}>{category}</option>
                              ))}
                            </optgroup>
                            <optgroup label="收入">
                              {INCOME_CATEGORIES.map((category) => (
                                <option key={category} value={category}>{category}</option>
                              ))}
                            </optgroup>
                          </select>
                          <span className="mt-1 block text-xs text-gray-500">送出時會檢查「類型」與「分類」是否相符。</span>
                        </label>

                        <label className="block">
                          <span className="text-sm font-medium text-gray-700">金額</span>
                          <input
                            name="amount"
                            type="number"
                            min="1"
                            step="0.01"
                            required
                            defaultValue={draft.suggestedAmount ? Number(draft.suggestedAmount).toString() : ''}
                            className="mt-1 w-full rounded-xl border border-gray-200 px-3 py-3 text-base"
                          />
                        </label>

                        <label className="block">
                          <span className="text-sm font-medium text-gray-700">日期</span>
                          <input name="date" type="date" required defaultValue={today} className="mt-1 w-full rounded-xl border border-gray-200 px-3 py-3 text-base" />
                        </label>

                        <label className="block md:col-span-2 xl:col-span-6">
                          <span className="text-sm font-medium text-gray-700">備註</span>
                          <textarea
                            name="description"
                            rows={3}
                            defaultValue={defaultDescription}
                            className="mt-1 w-full rounded-xl border border-gray-200 px-3 py-3 text-base"
                          />
                        </label>

                        <div className="flex flex-wrap gap-2 md:col-span-2 xl:col-span-6">
                          <button type="submit" className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-3 text-sm font-semibold text-white hover:bg-emerald-700">
                            <CheckCircle2 className="h-4 w-4" />
                            確認入帳
                          </button>
                        </div>
                      </form>

                      <form action={ignoreLineReceiptDraft.bind(null, draft.id)}>
                        <button type="submit" className="inline-flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-2 text-sm font-semibold text-red-700 hover:bg-red-100">
                          <Trash2 className="h-4 w-4" />
                          忽略此草稿
                        </button>
                      </form>
                    </div>
                  ) : (
                    <div className="rounded-2xl bg-gray-50 p-5 text-sm text-gray-700">
                      <div className="text-base font-semibold text-gray-900">處理狀態：{STATUS_LABELS[draft.status] ?? draft.status}</div>
                      <div className="mt-2">處理人：{draft.confirmedBy || '—'}</div>
                      <div className="mt-1">處理時間：{draft.confirmedAt ? new Date(draft.confirmedAt).toLocaleString('zh-TW', { timeZone: 'Asia/Taipei' }) : '—'}</div>
                    </div>
                  )}
                </div>
              </section>
            );
          })}
        </div>
      )}

      <Pagination
        pathname="/admin/line-receipts"
        params={{ status }}
        page={page}
        totalPages={totalPages}
      />
    </div>
  );
}
