import Link from 'next/link';
import { ArrowLeft, MessageSquare, Trash2 } from 'lucide-react';
import { prisma } from '@/lib/prisma';
import { createLineBinding, deleteLineBinding } from './actions';

export default async function LineSettingsPage({
  params,
}: {
  params: Promise<{ site: string }>;
}) {
  const { site: siteId } = await params;
  const [elders, bindings] = await Promise.all([
    prisma.elder.findMany({
      where: { siteId, isActive: true },
      select: { id: true, name: true },
      orderBy: { name: 'asc' },
    }),
    prisma.lineBinding.findMany({
      where: { siteId, isActive: true },
      include: { elder: { select: { name: true } } },
      orderBy: { createdAt: 'desc' },
    }),
  ]);

  async function addAction(formData: FormData) {
    'use server';
    await createLineBinding(siteId, formData);
  }

  return (
    <div className="max-w-2xl mx-auto p-4">
      <Link
        href={`/${siteId}`}
        className="inline-flex items-center gap-1 text-gray-600 text-sm mb-4 hover:text-gray-800"
      >
        <ArrowLeft className="w-4 h-4" />
        返回
      </Link>

      <h1 className="text-xl font-bold text-gray-800 mb-4 flex items-center gap-2">
        <MessageSquare className="w-5 h-5 text-green-500" />
        家屬 LINE 綁定
      </h1>

      <form action={addAction} className="bg-white rounded-xl shadow-sm p-4 mb-4 space-y-3">
        <select
          name="elderId"
          required
          defaultValue=""
          className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
        >
          <option value="" disabled>
            選擇長者…
          </option>
          {elders.map((e) => (
            <option key={e.id} value={e.id}>
              {e.name}
            </option>
          ))}
        </select>
        <input
          name="lineUserId"
          placeholder="LINE User ID (U...)"
          required
          className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
        />
        <div className="grid grid-cols-2 gap-3">
          <input
            name="displayName"
            placeholder="家屬姓名"
            className="px-3 py-2 border border-gray-300 rounded-lg text-sm"
          />
          <input
            name="relationship"
            placeholder="關係（子女/配偶…）"
            className="px-3 py-2 border border-gray-300 rounded-lg text-sm"
          />
        </div>
        <div className="flex gap-4 text-sm">
          <label className="flex items-center gap-1">
            <input type="checkbox" name="notifyHealth" defaultChecked />
            健康異常通知
          </label>
          <label className="flex items-center gap-1">
            <input type="checkbox" name="notifyActivity" />
            活動通知
          </label>
        </div>
        <button
          type="submit"
          className="w-full py-2 bg-green-500 text-white rounded-lg text-sm font-medium hover:bg-green-600"
        >
          新增綁定
        </button>
      </form>

      <div className="bg-white rounded-xl shadow-sm divide-y">
        {bindings.length === 0 ? (
          <p className="p-8 text-center text-sm text-gray-400">尚無綁定</p>
        ) : (
          bindings.map((b) => (
            <div key={b.id} className="flex items-center justify-between p-3">
              <div className="text-sm">
                <div className="font-medium">
                  {b.elder.name}
                  {b.relationship && (
                    <span className="text-xs text-gray-500 ml-2">({b.relationship})</span>
                  )}
                </div>
                <div className="text-xs text-gray-500 font-mono">{b.lineUserId}</div>
                {b.displayName && (
                  <div className="text-xs text-gray-500">{b.displayName}</div>
                )}
                <div className="text-xs text-gray-400 mt-0.5">
                  {b.notifyHealth && '✓ 健康'} {b.notifyActivity && '✓ 活動'}
                </div>
              </div>
              <form
                action={async () => {
                  'use server';
                  await deleteLineBinding(siteId, b.id);
                }}
              >
                <button type="submit" className="text-red-500 hover:text-red-700 p-1">
                  <Trash2 className="w-4 h-4" />
                </button>
              </form>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
