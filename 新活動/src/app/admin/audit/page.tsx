import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft, ShieldAlert } from 'lucide-react';
import { getAllSites } from '@/config/sites';
import { formatAuditMetadataPreview, normalizeAuditFilters, AUDIT_SEVERITIES } from '@/lib/audit-view';
import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/session';

export default async function AdminAuditPage({
  searchParams,
}: {
  searchParams: Promise<{ siteId?: string; severity?: string }>;
}) {
  const me = await getCurrentUser();
  if (!me || (me.role !== 'superAdmin' && me.role !== 'financeAdmin')) notFound();

  const sp = await searchParams;
  const sites = getAllSites();
  const validSiteIds = new Set(sites.map((site) => site.id));
  const { siteId, severity } = normalizeAuditFilters(sp.siteId, sp.severity, validSiteIds);

  const logs = await prisma.auditLog.findMany({
    where: {
      ...(siteId ? { siteId } : {}),
      ...(severity ? { severity } : {}),
    },
    include: {
      site: { select: { name: true, shortName: true } },
    },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: 100,
  });

  const rows = logs.map((log) => ({
    ...log,
    metadataPreview: formatAuditMetadataPreview(log.metadata),
  }));

  return (
    <div className="mx-auto max-w-6xl p-4">
      <Link
        href="/"
        className="mb-4 inline-flex items-center gap-1 text-sm text-gray-700 hover:text-gray-900 focus-visible:ring-2 focus-visible:ring-sky-500/30"
      >
        <ArrowLeft className="h-4 w-4" />
        返回首頁
      </Link>

      <section className="rounded-3xl border border-rose-100 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="flex items-center gap-2 text-2xl font-bold text-gray-900">
              <ShieldAlert className="h-6 w-6 text-rose-600" />
              稽核紀錄
            </h1>
            <p className="mt-2 text-sm leading-6 text-gray-600">查看登入、下載、財務與資料異動紀錄。</p>
          </div>
          <div className="rounded-2xl bg-gray-50 px-4 py-3 text-sm text-gray-700">
            共 {rows.length} 筆，最多顯示 100 筆
          </div>
        </div>

        <form className="mt-5 grid gap-3 rounded-2xl border border-gray-100 bg-gray-50 p-4 md:grid-cols-[220px_220px_auto]">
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

          <label className="block">
            <span className="mb-1 block text-sm font-medium text-gray-700">等級</span>
            <select
              name="severity"
              defaultValue={severity}
              className="w-full rounded-xl border border-gray-200 bg-white px-3 py-3 text-base text-gray-800"
            >
              <option value="">全部等級</option>
              {AUDIT_SEVERITIES.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
          </label>

          <div className="flex items-end gap-2">
            <button
              type="submit"
              className="min-h-12 rounded-xl bg-rose-600 px-5 py-3 text-sm font-semibold text-white hover:bg-rose-700"
            >
              查詢
            </button>
            {siteId || severity ? (
              <Link
                href="/admin/audit"
                className="min-h-12 rounded-xl border border-gray-200 bg-white px-5 py-3 text-sm font-medium text-gray-700 hover:bg-gray-50"
              >
                清除
              </Link>
            ) : null}
          </div>
        </form>
      </section>

      <section className="mt-5 rounded-3xl border border-gray-100 bg-white p-5 shadow-sm">
        {rows.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-gray-300 bg-gray-50 p-10 text-center text-sm text-gray-500">
            目前沒有符合條件的稽核紀錄。
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-[1100px] w-full text-left text-sm">
              <thead className="border-b border-gray-100 text-xs text-gray-500">
                <tr>
                  <th className="py-3 pr-4">時間</th>
                  <th className="py-3 pr-4">據點</th>
                  <th className="py-3 pr-4">等級</th>
                  <th className="py-3 pr-4">操作者</th>
                  <th className="py-3 pr-4">動作</th>
                  <th className="py-3 pr-4">目標</th>
                  <th className="py-3">內容</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {rows.map((log) => (
                  <tr key={log.id} className="align-top">
                    <td className="py-3 pr-4 whitespace-nowrap text-gray-500">
                      {log.createdAt.toLocaleString('zh-TW', { timeZone: 'Asia/Taipei' })}
                    </td>
                    <td className="py-3 pr-4 text-gray-700">{log.site?.name ?? '—'}</td>
                    <td className="py-3 pr-4">
                      <span
                        className={`rounded-full px-2.5 py-1 text-xs font-semibold ${
                          log.severity === 'critical'
                            ? 'bg-red-100 text-red-700'
                            : log.severity === 'warning'
                              ? 'bg-amber-100 text-amber-700'
                              : 'bg-sky-100 text-sky-700'
                        }`}
                      >
                        {log.severity}
                      </span>
                    </td>
                    <td className="py-3 pr-4 text-gray-700">
                      {log.userName || '—'}
                      {log.userRole ? <div className="text-xs text-gray-400">{log.userRole}</div> : null}
                    </td>
                    <td className="py-3 pr-4 font-medium text-gray-900">{log.action}</td>
                    <td className="py-3 pr-4 text-gray-700">
                      {log.targetType ? `${log.targetType}${log.targetId ? ` #${log.targetId}` : ''}` : '—'}
                    </td>
                    <td className="py-3 text-xs leading-5 text-gray-600">
                      {log.metadataPreview || '—'}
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
