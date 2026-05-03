import Link from 'next/link';
import { ArrowLeft, Tag, Trash2, Sparkles } from 'lucide-react';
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

      <h1 className="text-xl font-bold text-gray-800 mb-4 flex items-center gap-2">
        <Tag className="w-5 h-5 text-sky-600" />
        活動主題庫
      </h1>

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
          className="w-full py-2 bg-sky-600 text-white rounded-lg text-sm font-medium hover:bg-sky-700"
        >
          新增主題
        </button>
      </form>

      {topics.length === 0 ? (
        <div className="bg-white rounded-xl shadow-sm p-8 text-center text-sm text-gray-400">尚無主題，請點上方按鈕初始化預設主題</div>
      ) : (
        <div className="space-y-4">
          {Object.entries(grouped).sort(([a], [b]) => a.localeCompare(b)).map(([category, items]) => (
            <div key={category} className="bg-white rounded-xl shadow-sm">
              <div className="px-4 py-2 bg-gray-50 rounded-t-xl border-b text-xs font-semibold text-gray-500 uppercase tracking-wide">{category}</div>
              <div className="divide-y">
                {items.map((t) => (
                  <div key={t.id} className="flex items-center justify-between px-4 py-3">
                    <div className="text-sm font-medium text-gray-800">{t.name}</div>
                    <form
                      action={async () => {
                        'use server';
                        await deleteTopic(siteId, t.id);
                      }}
                    >
                      <button type="submit" className="text-red-500 hover:text-red-700 p-1">
                        <Trash2 className="w-4 h-4" />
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
