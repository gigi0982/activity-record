import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { prisma } from '@/lib/prisma';
import { buildActivityTopicOptions } from '@/lib/activity-topics';
import { updateActivity, deleteActivity } from '../actions';
import { ActivityForm } from '@/components/ActivityForm';

export default async function EditActivityPage({
  params,
}: {
  params: Promise<{ site: string; id: string }>;
}) {
  const { site: siteId, id } = await params;

  const [activity, elders, topics] = await Promise.all([
    prisma.activity.findUnique({
      where: { id },
      include: { participants: true },
    }),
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
  ]);

  if (!activity || activity.siteId !== siteId) notFound();

  async function updateAction(formData: FormData) {
    'use server';
    await updateActivity(siteId, id, formData);
  }

  async function deleteAction() {
    'use server';
    await deleteActivity(siteId, id);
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
        <h1 className="text-xl font-bold text-gray-800 mb-6">編輯活動</h1>
        <ActivityForm
          action={updateAction}
          elders={elders}
          topicSuggestions={buildActivityTopicOptions(topics)}
          topicManageHref={`/${siteId}/topics`}
          defaultDate={activity.date.toISOString().split('T')[0]}
          defaultValues={{
            time: activity.time || '',
            topic: activity.topic,
            activityName: activity.activityName || '',
            purposes: activity.purposes.join('、'),
            leader: activity.leader || '',
            coLeader: activity.coLeader || '',
            recorder: activity.recorder || '',
            materials: activity.materials || '',
            notes: activity.notes || '',
            photos: activity.photos.join('\n'),
            participants: activity.participants.map((p) => ({
              elderId: p.elderId,
              focusScore: p.focusScore,
              interactionScore: p.interactionScore,
              attentionScore: p.attentionScore,
              level: p.level,
              notes: p.notes,
            })),
          }}
          submitLabel="儲存變更"
          draftStorageKey={`activity-draft:${siteId}:${id}`}
        />

        <form action={deleteAction} className="mt-4">
          <button
            type="submit"
            className="w-full py-3 border border-red-200 text-red-600 rounded-lg hover:bg-red-50"
          >
            刪除活動
          </button>
        </form>
      </div>
    </div>
  );
}
