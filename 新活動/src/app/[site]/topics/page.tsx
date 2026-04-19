import Link from 'next/link';
import { ArrowLeft, Tag, Trash2 } from 'lucide-react';
import { prisma } from '@/lib/prisma';
import { createTopic, deleteTopic } from './actions';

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

      <div className="bg-white rounded-xl shadow-sm divide-y">
        {topics.length === 0 ? (
          <p className="p-8 text-center text-sm text-gray-400">尚無主題</p>
        ) : (
          topics.map((t) => (
            <div key={t.id} className="flex items-center justify-between p-3">
              <div>
                <div className="text-sm font-medium">{t.name}</div>
                {t.category && <div className="text-xs text-gray-500">{t.category}</div>}
              </div>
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
          ))
        )}
      </div>
    </div>
  );
}
