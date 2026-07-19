import Link from 'next/link';
import { ArrowLeft, Tag, Trash2, Sparkles, Plus } from 'lucide-react';
import { prisma } from '@/lib/prisma';
import { createTopic, deleteTopic, seedDefaultTopics } from './actions';

export default async function TopicsPage({ params }: { params: Promise<{ site: string }> }) {
  const { site: siteId } = await params;
  const topics = await prisma.topic.findMany({
    where: { siteId, isActive: true },
    orderBy: [{ category: 'asc' }, { name: 'asc' }],
  });

  async function addAction(formData: FormData) {
    'use server';
    await createTopic(siteId, formData);
  }

  async function seedAction() {
    'use server';
    await seedDefaultTopics(siteId);
  }

  // group topics by category
  const grouped = topics.reduce<Record<string, typeof topics>>((acc, t) => {
    const key = t.category || '未分類';
    if (!acc[key]) acc[key] = [];
    acc[key].push(t);
    return acc;
  }, {});

  return (
    <div className="max-w-2xl mx-auto p-4">
      <Link
        href={`/${siteId}`}
        className="inline-flex items-center gap-1 text-gray-600 text-sm mb-4 hover:text-gray-800"
      >
        <ArrowLeft className="w-4 h-4" />
        返回
      </Link>

      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-bold text-gray-800">
            <Tag className="w-5 h-5 text-sky-600" />
            活動主題庫
          </h1>
          <p className="mt-1 text-sm text-gray-500">
            使用者可自行新增或刪除主題；儲存後會同步到「新增活動」與「每週課表」的主題下拉選單。
          </p>
        </div>
        <Link
          href={`/${siteId}/activities/new`}
          className="rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-sm font-medium text-sky-700 hover:bg-sky-100"
        >
          前往新增活動
        </Link>
      </div>

      <form action={seedAction} className="mb-4">
        <button
          type="submit"
          className="flex items-center gap-2 px-4 py-2 bg-emerald-600 text-white rounded-lg text-sm font-medium hover:bg-emerald-700"
        >
          <Sparkles className="w-4 h-4" />
          初始化失智據點預設主題（22 項）
        </button>
      </form>

      <form action={addAction} className="bg-white rounded-xl shadow-sm p-4 mb-4 space-y-3">
        <div className="grid grid-cols-2 gap-3">
          <input
            name="name"
            placeholder="主題名稱"
            required
            className="px-3 py-2 border border-gray-300 rounded-lg text-sm"
          />
          <input
            name="category"
            placeholder="分類（選填）"
            className="px-3 py-2 border border-gray-300 rounded-lg text-sm"
          />
        </div>
        <button
          type="submit"
          className="inline-flex w-full items-center justify-center gap-2 py-2 bg-sky-600 text-white rounded-lg text-sm font-medium hover:bg-sky-700"
        >
          <Plus className="w-4 h-4" />
          新增主題並同步下拉選單
        </button>
      </form>

      {topics.length === 0 ? (
        <div className="bg-white rounded-xl shadow-sm p-8 text-center text-sm text-gray-400">尚無主題，請點上方按鈕初始化預設主題，或自行新增第一個活動主題。</div>
      ) : (
        <div className="space-y-4">
          {Object.entries(grouped).sort(([a], [b]) => a.localeCompare(b)).map(([category, items]) => (
            <div key={category} className="bg-white rounded-xl shadow-sm">
              <div className="px-4 py-2 bg-gray-50 rounded-t-xl border-b text-xs font-semibold text-gray-500 uppercase tracking-wide">{category}</div>
              <div className="divide-y">
                {items.map((t) => (
                  <div key={t.id} className="flex items-center justify-between gap-3 px-4 py-3">
                    <div>
                      <div className="text-sm font-medium text-gray-800">{t.name}</div>
                      <div className="mt-0.5 text-xs text-gray-400">會出現在新增活動頁面的下拉選單</div>
                    </div>
                    <form
                      action={async () => {
                        'use server';
                        await deleteTopic(siteId, t.id);
                      }}
                    >
                      <button
                        type="submit"
                        className="inline-flex items-center gap-1 rounded-lg border border-red-100 px-2 py-1 text-xs text-red-500 hover:bg-red-50 hover:text-red-700"
                        aria-label={`刪除活動主題：${t.name}`}
                      >
                        <Trash2 className="w-4 h-4" />
                        刪除
                      </button>
                    </form>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
