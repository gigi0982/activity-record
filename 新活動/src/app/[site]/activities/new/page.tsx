import { prisma } from '@/lib/prisma';
import { todayTW } from '@/lib/utils';
import { buildActivityTopicOptions } from '@/lib/activity-topics';
import { BackLink } from '@/components/BackLink';
import { QUICK_AUTO_CREATED_BY, AM_LABEL, PM_LABEL, getQuickParticipantStatus } from '@/lib/quick-registration';
import { createActivity } from '../actions';
import { ActivityForm } from '@/components/ActivityForm';
import { requirePageUser } from '@/lib/session';
import { returnFormError } from '@/lib/form-error';

export default async function NewActivityPage({ params }: { params: Promise<{ site: string }> }) {
  await requirePageUser();
  const { site: siteId } = await params;
  const today = todayTW(); // YYYY-MM-DD
  const [year, month, day] = today.split('-').map(Number);
  const todayDate = new Date(Date.UTC(year, month - 1, day));

  const [elders, topics, latestActivity, amActivity, pmActivity, schedules] = await Promise.all([
    prisma.elder.findMany({
      where: { siteId, isActive: true },
      select: { id: true, name: true },
      orderBy: { name: 'asc' },
    }),
    prisma.topic.findMany({
      where: { siteId, isActive: true },
      select: { name: true, isActive: true },
      orderBy: { name: 'asc' },
    }),
    prisma.activity.findFirst({
      where: { siteId, createdBy: { not: QUICK_AUTO_CREATED_BY } },
      select: { leader: true, coLeader: true, recorder: true },
      orderBy: [{ date: 'desc' }, { updatedAt: 'desc' }],
    }),
    prisma.activity.findFirst({
      where: { siteId, date: todayDate, time: AM_LABEL, createdBy: QUICK_AUTO_CREATED_BY },
      select: { participants: { select: { elderId: true, notes: true } } },
    }),
    prisma.activity.findFirst({
      where: { siteId, date: todayDate, time: PM_LABEL, createdBy: QUICK_AUTO_CREATED_BY },
      select: { participants: { select: { elderId: true, notes: true } } },
    }),
    prisma.schedule.findMany({
      where: { siteId, isActive: true },
      select: { weekday: true, timeSlot: true, topic: true, leader: true },
      orderBy: [{ weekday: 'asc' }, { timeSlot: 'asc' }],
    }),
  ]);

  const isRegular = (notes: string | null) => {
    const status = getQuickParticipantStatus(notes);
    return status === 'regular' || status === null;
  };

  const quickAttendance = {
    amElderIds: (amActivity?.participants ?? []).filter((p) => isRegular(p.notes)).map((p) => p.elderId),
    pmElderIds: (pmActivity?.participants ?? []).filter((p) => isRegular(p.notes)).map((p) => p.elderId),
  };

  async function action(formData: FormData) {
    'use server';
    return returnFormError(() => createActivity(siteId, formData));
  }

  return (
    <div className="max-w-3xl mx-auto p-4">
      <BackLink href={`/${siteId}/activities`} className="mb-4">返回列表</BackLink>

      <div className="bg-white rounded-xl shadow-sm p-6">
        <h1 className="text-xl font-bold text-gray-800 mb-6">新增活動</h1>
        <ActivityForm
          action={action}
          elders={elders}
          topicSuggestions={buildActivityTopicOptions(topics)}
          topicManageHref={`/${siteId}/topics`}
          defaultDate={today}
          defaultValues={{
            leader: latestActivity?.leader || '',
            coLeader: latestActivity?.coLeader || '',
            recorder: latestActivity?.recorder || '',
          }}
          quickAttendance={quickAttendance}
          scheduleHints={schedules}
          submitLabel="建立活動"
          draftStorageKey={`activity-draft:${siteId}:new`}
        />
      </div>
    </div>
  );
}
