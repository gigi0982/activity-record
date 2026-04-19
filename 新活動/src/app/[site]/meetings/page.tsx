import Link from 'next/link';
import { ArrowLeft, Users2, Trash2 } from 'lucide-react';
import { prisma } from '@/lib/prisma';
import { todayTW } from '@/lib/utils';
import { createMeeting, deleteMeeting } from './actions';

export default async function MeetingsPage({ params }: { params: Promise<{ site: string }> }) {
  const { site: siteId } = await params;
  const meetings = await prisma.meeting.findMany({
    where: { siteId },
    orderBy: { date: 'desc' },
    take: 50,
  });

  async function addAction(formData: FormData) {
    'use server';
    await createMeeting(siteId, formData);
  }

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
        <Users2 className="w-5 h-5 text-purple-600" />
        會議紀錄
      </h1>

      <form action={addAction} className="bg-white rounded-xl shadow-sm p-4 mb-4 space-y-3">
        <div className="grid grid-cols-2 gap-3">
          <input
            type="date"
            name="date"
            required
            defaultValue={todayTW()}
            className="px-3 py-2 border border-gray-300 rounded-lg text-sm"
          />
          <input
            name="title"
            placeholder="會議主題"
            required
            className="px-3 py-2 border border-gray-300 rounded-lg text-sm"
          />
        </div>
        <input
          name="attendees"
          placeholder="出席者（以「、」分隔）"
          className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
        />
        <textarea
          name="content"
          placeholder="會議內容、決議、待辦事項"
          rows={4}
          className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
        />
        <button
          type="submit"
          className="w-full py-2 bg-purple-600 text-white rounded-lg text-sm font-medium hover:bg-purple-700"
        >
          新增會議紀錄
        </button>
      </form>

      <div className="space-y-2">
        {meetings.length === 0 ? (
          <p className="bg-white rounded-xl p-8 text-center text-sm text-gray-400">尚無紀錄</p>
        ) : (
          meetings.map((m) => (
            <div key={m.id} className="bg-white rounded-xl shadow-sm p-4">
              <div className="flex items-start justify-between mb-2">
                <div>
                  <div className="text-xs text-gray-500">
                    {m.date.toISOString().split('T')[0]}
                  </div>
                  <div className="font-semibold">{m.title}</div>
                </div>
                <form
                  action={async () => {
                    'use server';
                    await deleteMeeting(siteId, m.id);
                  }}
                >
                  <button type="submit" className="text-red-500 hover:text-red-700 p-1">
                    <Trash2 className="w-4 h-4" />
                  </button>
                </form>
              </div>
              {m.attendees.length > 0 && (
                <div className="text-xs text-gray-500 mb-1">
                  出席：{m.attendees.join('、')}
                </div>
              )}
              {m.content && (
                <p className="text-sm text-gray-700 whitespace-pre-wrap">{m.content}</p>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
}
