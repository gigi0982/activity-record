import Link from 'next/link';
import { Target, Trash2 } from 'lucide-react';
import { prisma } from '@/lib/prisma';
import { BackLink } from '@/components/BackLink';
import { MONTHLY_LOCK_CATEGORY, stripMonthlyBillingBasis } from '@/lib/monthly-lock';
import { requirePageUser } from '@/lib/session';
import { createTracking, updateTrackingProgress, deleteTracking } from './actions';

export default async function TrackingPage({ params }: { params: Promise<{ site: string }> }) {
  await requirePageUser();
  const { site: siteId } = await params;
  const items = await prisma.trackingItem.findMany({
    where: { siteId },
    orderBy: [{ status: 'asc' }, { createdAt: 'desc' }],
  });

  async function addAction(formData: FormData) {
    'use server';
    await createTracking(siteId, formData);
  }

  return (
    <div className="max-w-3xl mx-auto p-4">
      <BackLink href={`/${siteId}`} className="mb-4">返回</BackLink>

      <h1 className="text-xl font-bold text-gray-800 mb-4 flex items-center gap-2">
        <Target className="w-5 h-5 text-blue-600" />
        執行追蹤
      </h1>

      <form action={addAction} className="bg-white rounded-xl shadow-sm p-4 mb-4 space-y-3">
        <input
          name="title"
          placeholder="改善事項 / 待辦標題"
          required
          className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
        />
        <div className="grid grid-cols-2 gap-3">
          <input
            name="category"
            placeholder="類別（選填）"
            className="px-3 py-2 border border-gray-300 rounded-lg text-sm"
          />
          <input
            type="date"
            name="dueDate"
            className="px-3 py-2 border border-gray-300 rounded-lg text-sm"
          />
        </div>
        <textarea
          name="description"
          placeholder="詳細說明"
          rows={2}
          className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
        />
        <button
          type="submit"
          className="w-full py-2 bg-blue-600 text-white rounded-lg text-sm font-medium hover:bg-blue-700"
        >
          新增項目
        </button>
      </form>

      <div className="space-y-2">
        {items.length === 0 ? (
          <p className="bg-white rounded-xl p-8 text-center text-sm text-gray-400">
            尚無追蹤項目
          </p>
        ) : (
          items.map((t) => (
            <div key={t.id} className="bg-white rounded-xl shadow-sm p-4">
              <div className="flex items-start justify-between mb-2">
                <div className="flex-1">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold">{t.title}</span>
                    <StatusBadge status={t.status} />
                  </div>
                  {t.category && (
                    <span className="text-xs text-gray-500">{t.category}</span>
                  )}
                  {t.dueDate && (
                    <span className="text-xs text-gray-500 ml-2">
                      截止：{t.dueDate.toISOString().split('T')[0]}
                    </span>
                  )}
                  {t.description && (
                    <p className="text-sm text-gray-600 mt-1">
                      {t.category === MONTHLY_LOCK_CATEGORY ? stripMonthlyBillingBasis(t.description) : t.description}
                    </p>
                  )}
                </div>
                {t.category !== MONTHLY_LOCK_CATEGORY && <form
                  action={async () => {
                    'use server';
                    await deleteTracking(siteId, t.id);
                  }}
                >
                  <button type="submit" className="text-red-500 hover:text-red-700 p-1">
                    <Trash2 className="w-4 h-4" />
                  </button>
                </form>}
              </div>

              {t.category === MONTHLY_LOCK_CATEGORY ? (
                <Link href={`/${siteId}/fees`} className="text-sm font-medium text-indigo-700 underline">
                  請由管理員到月結報表解除鎖定
                </Link>
              ) : (
              <form
                action={async (fd: FormData) => {
                  'use server';
                  await updateTrackingProgress(siteId, t.id, Number(fd.get('progress') || 0));
                }}
                className="flex items-center gap-2"
              >
                <input
                  type="range"
                  name="progress"
                  min={0}
                  max={100}
                  step={10}
                  defaultValue={t.progress}
                  className="flex-1"
                />
                <span className="text-sm font-mono w-12 text-right">{t.progress}%</span>
                <button
                  type="submit"
                  className="px-3 py-1 bg-blue-100 text-blue-700 rounded text-xs font-medium"
                >
                  更新
                </button>
              </form>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
}

function StatusBadge({ status }: { status: string }) {
  const colors: Record<string, string> = {
    pending: 'bg-gray-100 text-gray-600',
    in_progress: 'bg-amber-100 text-amber-700',
    done: 'bg-green-100 text-green-700',
  };
  const labels: Record<string, string> = {
    pending: '待辦',
    in_progress: '進行中',
    done: '完成',
  };
  return (
    <span className={`text-xs px-2 py-0.5 rounded ${colors[status] || colors.pending}`}>
      {labels[status] || status}
    </span>
  );
}
