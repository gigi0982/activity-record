import Link from 'next/link';
import { ArrowLeft, Calendar, Trash2 } from 'lucide-react';
import { prisma } from '@/lib/prisma';
import { createSchedule, deleteSchedule } from './actions';

const WEEKDAY_NAMES = ['週日', '週一', '週二', '週三', '週四', '週五', '週六'];

export default async function SchedulePage({ params }: { params: Promise<{ site: string }> }) {
  const { site: siteId } = await params;
  const [schedules, topics] = await Promise.all([
    prisma.schedule.findMany({
      where: { siteId, isActive: true },
      orderBy: [{ weekday: 'asc' }, { timeSlot: 'asc' }],
    }),
    prisma.topic.findMany({
      where: { siteId, isActive: true },
      select: { name: true, category: true },
      orderBy: [{ category: 'asc' }, { name: 'asc' }],
    }),
  ]);

  async function addAction(formData: FormData) {
    'use server';
    await createSchedule(siteId, formData);
  }

  const grouped = WEEKDAY_NAMES.map((name, idx) => ({
    name,
    weekday: idx,
    items: schedules.filter((s) => s.weekday === idx),
  }));

  // Group topics by category for <optgroup>
  const topicGroups = topics.reduce<Record<string, string[]>>((acc, t) => {
    const key = t.category || '其他';
    if (!acc[key]) acc[key] = [];
    acc[key].push(t.name);
    return acc;
  }, {});

  return (
    <div className="max-w-3xl mx-auto p-4">
      <Link
        href={`/${siteId}`}
        className="inline-flex items-center gap-1 text-gray-600 text-sm mb-4 hover:text-gray-800"
      >
        <ArrowLeft className="w-4 h-4" />
        返回
      </Link>

      <h1 className="text-xl font-bold text-gray-800 mb-4 flex items-center gap-2">
        <Calendar className="w-5 h-5 text-sky-600" />
        每週課表
      </h1>

      <form action={addAction} className="bg-white rounded-xl shadow-sm p-4 mb-4 space-y-3">
        <div className="grid grid-cols-2 gap-3">
          <select
            name="weekday"
            required
            className="px-3 py-2 border border-gray-300 rounded-lg text-sm"
          >
            {WEEKDAY_NAMES.map((n, i) => (
              <option key={i} value={i}>
                {n}
              </option>
            ))}
          </select>
          <select
            name="timeSlot"
            required
            className="px-3 py-2 border border-gray-300 rounded-lg text-sm"
          >
            <option value="上午">🌅 上午</option>
            <option value="下午">🌆 下午</option>
          </select>
        </div>
        {topics.length > 0 ? (
          <select
            name="topic"
            required
            className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
            defaultValue=""
          >
            <option value="" disabled>請選擇活動主題</option>
            {Object.entries(topicGroups).sort(([a], [b]) => a.localeCompare(b)).map(([cat, names]) => (
              <optgroup key={cat} label={cat}>
                {names.map((n) => (
                  <option key={n} value={n}>{n}</option>
                ))}
              </optgroup>
            ))}
          </select>
        ) : (
          <input
            name="topic"
            placeholder="主題（請先至活動主題庫新增主題）"
            required
            className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
          />
        )}
        <input
          name="leader"
          placeholder="帶領者（選填）"
          className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
        />
        <button
          type="submit"
          className="w-full py-2 bg-sky-600 text-white rounded-lg text-sm font-medium hover:bg-sky-700"
        >
          新增排程
        </button>
      </form>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {grouped.map((g) => (
          <div key={g.weekday} className="bg-white rounded-xl shadow-sm p-3">
            <h3 className="font-semibold text-sm text-gray-700 mb-2">{g.name}</h3>
            {g.items.length === 0 ? (
              <p className="text-xs text-gray-400">—</p>
            ) : (
              g.items.map((s) => (
                <div
                  key={s.id}
                  className="flex items-center justify-between py-2 border-b last:border-0"
                >
                  <div className="text-sm">
                    <span className={`text-xs font-semibold px-1.5 py-0.5 rounded ${s.timeSlot === '上午' ? 'bg-amber-100 text-amber-700' : 'bg-indigo-100 text-indigo-700'}`}>
                      {s.timeSlot === '上午' ? '🌅 上午' : '🌆 下午'}
                    </span>
                    <div className="mt-0.5">{s.topic}</div>
                    {s.leader && <div className="text-xs text-gray-400">帶領：{s.leader}</div>}
                  </div>
                  <form
                    action={async () => {
                      'use server';
                      await deleteSchedule(siteId, s.id);
                    }}
                  >
                    <button type="submit" className="text-red-500 hover:text-red-700 p-1">
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </form>
                </div>
              ))
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
