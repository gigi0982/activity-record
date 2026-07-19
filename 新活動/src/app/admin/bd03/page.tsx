import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft, Building2, Search, Wallet } from 'lucide-react';
import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/session';
import { Bd03QuotaEditor } from './Bd03QuotaEditor';

function formatCurrency(value: number | null) {
  if (value === null) return '未設定';
  return `$${value.toLocaleString('zh-TW', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;
}

export default async function AdminBd03Page({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; siteId?: string }>;
}) {
  const me = await getCurrentUser();
  if (!me || me.role !== 'superAdmin') notFound();

  const sp = await searchParams;
  const keyword = String(sp.q || '').trim();
  const requestedSiteId = String(sp.siteId || '').trim();

  const sites = await prisma.site.findMany({
    select: { id: true, name: true, shortName: true },
    orderBy: { name: 'asc' },
  });
  const validSiteIds = new Set(sites.map((site) => site.id));
  const siteId = validSiteIds.has(requestedSiteId) ? requestedSiteId : '';

  const where = {
    isActive: true,
    ...(siteId ? { siteId } : {}),
    ...(keyword
      ? {
          OR: [
            { name: { contains: keyword, mode: 'insensitive' as const } },
            { caseNumber: { contains: keyword, mode: 'insensitive' as const } },
          ],
        }
      : {}),
  };

  const elders = await prisma.elder.findMany({
    where,
    select: {
      id: true,
      name: true,
      caseNumber: true,
      bd03Quota: true,
      site: {
        select: {
          id: true,
          name: true,
          shortName: true,
        },
      },
    },
    orderBy: [{ siteId: 'asc' }, { name: 'asc' }],
  });

  const elderRows = elders.map((elder) => ({
    ...elder,
    bd03Quota: elder.bd03Quota === null ? null : Number(elder.bd03Quota),
  }));
  const countBySiteId = elderRows.reduce<Record<string, number>>((accumulator, elder) => {
    accumulator[elder.site.id] = (accumulator[elder.site.id] || 0) + 1;
    return accumulator;
  }, {});
  const hasFilters = Boolean(keyword || siteId);

  return (
    <div className="safe-area-x mx-auto max-w-7xl py-4 sm:py-6">
      <Link
        href="/"
        className="mb-4 inline-flex items-center gap-1 text-sm text-gray-700 hover:text-gray-900 focus-visible:ring-2 focus-visible:ring-sky-500/30"
      >
        <ArrowLeft className="h-4 w-4" />
        返回首頁
      </Link>

      <section className="rounded-3xl border border-emerald-100 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="flex items-center gap-2 text-2xl font-bold text-gray-900">
              <Wallet className="h-6 w-6 text-emerald-600" />
              跨據點 BD03 額度
            </h1>
            <p className="mt-2 text-sm leading-6 text-gray-600">
              超級管理員可在這裡跨五個據點查長者、直接看到據點名稱，並直接修改 BD03 額度，不必先切回各據點主檔。
            </p>
          </div>
          <div className="rounded-2xl bg-amber-50 px-4 py-3 text-sm text-amber-800">
            只提供超級管理員使用
          </div>
        </div>

        <form className="mt-5 grid gap-3 rounded-2xl border border-gray-100 bg-gray-50 p-4 md:grid-cols-[minmax(0,1fr)_220px_auto]">
          <label className="block">
            <span className="mb-1 block text-sm font-medium text-gray-700">姓名 / 個案編號</span>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
              <input
                type="search"
                name="q"
                defaultValue={keyword}
                placeholder="輸入姓名或個案編號"
                className="w-full rounded-xl border border-gray-200 bg-white py-3 pl-10 pr-3 text-base text-gray-800"
              />
            </div>
          </label>
          <label className="block">
            <span className="mb-1 block text-sm font-medium text-gray-700">據點</span>
            <select
              name="siteId"
              defaultValue={siteId}
              className="w-full rounded-xl border border-gray-200 bg-white px-3 py-3 text-base text-gray-800"
            >
              <option value="">全部據點</option>
              {sites.map((site) => (
                <option key={site.id} value={site.id}>
                  {site.name}
                </option>
              ))}
            </select>
          </label>
          <div className="flex items-end gap-2">
            <button
              type="submit"
              className="min-h-12 rounded-xl bg-emerald-600 px-5 py-3 text-sm font-semibold text-white hover:bg-emerald-700"
            >
              查詢
            </button>
            {hasFilters ? (
              <Link
                href="/admin/bd03"
                className="min-h-12 rounded-xl border border-gray-200 bg-white px-5 py-3 text-sm font-medium text-gray-700 hover:bg-gray-50"
              >
                清除
              </Link>
            ) : null}
          </div>
        </form>

        <div className="mt-4 flex flex-wrap gap-2">
          {sites.map((site) => {
            const count = countBySiteId[site.id] || 0;
            if (count === 0) return null;
            return (
              <span
                key={site.id}
                className={`inline-flex items-center gap-2 rounded-full px-3 py-1 text-xs font-medium ${
                  site.id === siteId
                    ? 'bg-emerald-600 text-white'
                    : 'border border-emerald-100 bg-emerald-50 text-emerald-800'
                }`}
              >
                <Building2 className="h-3.5 w-3.5" />
                {site.shortName || site.name} {count} 位
              </span>
            );
          })}
        </div>
      </section>

      <section className="mt-5 rounded-3xl border border-gray-100 bg-white p-5 shadow-sm">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div className="text-sm text-gray-500">
            共 <span className="font-semibold text-gray-800">{elderRows.length}</span> 位長者
          </div>
          <div className="text-xs text-gray-400">依據點排序，修改後會同步更新各據點主檔與收費查詢</div>
        </div>

        {elderRows.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-gray-300 bg-gray-50 p-10 text-center text-sm text-gray-500">
            查無符合條件的長者。
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-[980px] w-full text-left text-sm">
              <thead className="border-b border-gray-100 text-xs text-gray-500">
                <tr>
                  <th className="py-3 pr-4">據點</th>
                  <th className="py-3 pr-4">長者</th>
                  <th className="py-3 pr-4">個案編號</th>
                  <th className="py-3 pr-4 text-right">目前額度</th>
                  <th className="py-3 pr-4">直接修改</th>
                  <th className="py-3">主檔</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {elderRows.map((elder) => (
                  <tr key={elder.id} className="align-top">
                    <td className="py-3 pr-4">
                      <span className="inline-flex rounded-full bg-sky-50 px-3 py-1 text-xs font-medium text-sky-700">
                        {elder.site.name}
                      </span>
                    </td>
                    <td className="py-3 pr-4 font-medium text-gray-900">{elder.name}</td>
                    <td className="py-3 pr-4 text-gray-500">{elder.caseNumber || '—'}</td>
                    <td className="py-3 pr-4 text-right font-medium text-gray-700">
                      {formatCurrency(elder.bd03Quota)}
                    </td>
                    <td className="py-3 pr-4">
                      <Bd03QuotaEditor elderId={elder.id} initialQuota={elder.bd03Quota} />
                    </td>
                    <td className="py-3">
                      <Link
                        href={`/${elder.site.id}/elders/${elder.id}`}
                        className="inline-flex rounded-lg border border-gray-200 bg-white px-3 py-2 text-xs font-medium text-gray-700 hover:bg-gray-50"
                      >
                        前往主檔
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
