import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { prisma } from '@/lib/prisma';
import { todayTW } from '@/lib/utils';
import { QUICK_AUTO_CREATED_BY, AM_LABEL, PM_LABEL } from '@/lib/quick-registration';
import { createActivity } from '../actions';
import { ActivityForm } from '@/components/ActivityForm';

export default async function NewActivityPage({ params }: { params: Promise<{ site: string }> }) {
  const { site: siteId } = await params;
  const today = todayTW(); // YYYY-MM-DD
  const [year, month, day] = today.split('-').map(Number);
  const todayDate = new Date(Date.UTC(year, month - 1, day));
  // 0=Sun, 1=Mon, … 6=Sat (use UTC weekday of the Taiwan date)
  const todayWeekday = todayDate.getUTCDay();

  const [elders, topics, amActivity, pmActivity, todaySchedules] = await Promise.all([
    prisma.elder.findMany({
      where: { siteId, isActive: true },
      select: { id: true, name: true },
      orderBy: { name: 'asc' },
    }),
    prisma.topic.findMany({
      where: { siteId, isActive: true },
      select: { name: true },
      orderBy: { name: 'asc' },
    }),
    prisma.activity.findFirst({
      where: { siteId, date: todayDate, time: AM_LABEL, createdBy: QUICK_AUTO_CREATED_BY },
      include: { participants: { select: { elderId: true, notes: true } } },
    }),
    prisma.activity.findFirst({
      where: { siteId, date: todayDate, time: PM_LABEL, createdBy: QUICK_AUTO_CREATED_BY },
      include: { participants: { select: { elderId: true, notes: true } } },
    }),
    prisma.schedule.findMany({
      where: { siteId, weekday: todayWeekday, isActive: true },
      select: { timeSlot: true, topic: true, leader: true },
      orderBy: { timeSlot: 'asc' },
    }),
  ]);

  // 只取「實到（regular）」的長者：regular 狀態的 notes 不含 [quickStatus:] 標記
  const isRegular = (notes: string | null) =>
    !notes?.includes('[quickStatus:unpaid]') && !notes?.includes('[quickStatus:pending]');

  const quickAttendance = {
    amElderIds: (amActivity?.participants ?? []).filter((p) => isRegular(p.notes)).map((p) => p.elderId),
    pmElderIds: (pmActivity?.participants ?? []).filter((p) => isRegular(p.notes)).map((p) => p.elderId),
  };

  // Map schedules to AM / PM hints — supports both "上午"/"下午" and legacy "09:30-11:30" format
  const isAmSlot = (slot: string) => {
    if (slot === AM_LABEL) return true;
    if (slot === PM_LABEL) return false;
    const m = slot.match(/^(\d{1,2}):/);
    return m ? parseInt(m[1], 10) < 12 : true;
  };
  const amSchedules = todaySchedules.filter((s) => isAmSlot(s.timeSlot));
  const pmSchedules = todaySchedules.filter((s) => !isAmSlot(s.timeSlot));

  const scheduleHints = {
    weekdayName: ['週日', '週一', '週二', '週三', '週四', '週五', '週六'][todayWeekday],
    am: amSchedules.map((s) => ({ timeSlot: s.timeSlot, topic: s.topic, leader: s.leader })),
    pm: pmSchedules.map((s) => ({ timeSlot: s.timeSlot, topic: s.topic, leader: s.leader })),
  };

  async function action(formData: FormData) {
    'use server';
    await createActivity(siteId, formData);
  }

  return (
    <div className="max-w-3xl mx-auto p-4">
      <Link
        href={`/${siteId}/activities`}
        className="inline-flex items-center gap-1 text-gray-600 text-sm mb-4 hover:text-gray-800"
      >
        <ArrowLeft className="w-4 h-4" />
        返回列表
      </Link>

      <div className="bg-white rounded-xl shadow-sm p-6">
        <h1 className="text-xl font-bold text-gray-800 mb-6">新增活動</h1>
        <ActivityForm
          action={action}
          elders={elders}
          topicSuggestions={topics.map((t) => t.name)}
          defaultDate={today}
          quickAttendance={quickAttendance}
          scheduleHints={scheduleHints}
          submitLabel="建立活動"
        />
      </div>
    </div>
  );
}
