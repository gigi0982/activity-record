import { notFound } from 'next/navigation';
import { prisma } from '@/lib/prisma';
import { buildActivityTopicOptions } from '@/lib/activity-topics';
import { BackLink } from '@/components/BackLink';
import { updateActivity, deleteActivity } from '../actions';
import { ActivityForm } from '@/components/ActivityForm';
import { requirePageUser } from '@/lib/session';
import { returnFormError } from '@/lib/form-error';
import { activityVersion } from '@/lib/activity-version';
import { ActionForm } from '@/components/ActionForm';

export default async function EditActivityPage({
  params,
}: {
  params: Promise<{ site: string; id: string }>;
}) {
  await requirePageUser();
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
    return returnFormError(() => updateActivity(siteId, id, formData));
  }

  async function deleteAction(formData: FormData) {
    'use server';
    return returnFormError(() => deleteActivity(siteId, id, formData));
  }

  return (
    <div className="max-w-3xl mx-auto p-4">
      <BackLink href={`/${siteId}/activities`} className="mb-4">返回列表</BackLink>

      <div className="bg-white rounded-xl shadow-sm p-6">
        <h1 className="text-xl font-bold text-gray-800 mb-6">編輯活動</h1>
        <ActivityForm
          action={updateAction}
          version={activityVersion(activity)}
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

        <ActionForm action={deleteAction} className="mt-4">
          <input type="hidden" name="baseVersion" value={activityVersion(activity)} />
          <button
            type="submit"
            className="w-full py-3 border border-red-200 text-red-600 rounded-lg hover:bg-red-50"
          >
            刪除活動
          </button>
        </ActionForm>
      </div>
    </div>
  );
}
