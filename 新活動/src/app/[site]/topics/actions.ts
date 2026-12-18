'use server';

import { revalidatePath } from 'next/cache';
import { prisma } from '@/lib/prisma';
import { requireUser } from '@/lib/session';
import { canAccessSite } from '@/lib/auth';
import {
  getActivityTopicSyncPaths,
  normalizeActivityTopicCategory,
  normalizeActivityTopicName,
} from '@/lib/activity-topics';

function guard(siteId: string, user: Awaited<ReturnType<typeof requireUser>>) {
  if (!canAccessSite(user, siteId)) throw new Error('FORBIDDEN');
}

function revalidateTopicConsumers(siteId: string) {
  for (const path of getActivityTopicSyncPaths(siteId)) {
    revalidatePath(path);
  }
}

export async function createTopic(siteId: string, formData: FormData) {
  const user = await requireUser();
  guard(siteId, user);
  const name = normalizeActivityTopicName(formData.get('name'));
  const category = normalizeActivityTopicCategory(formData.get('category'));
  if (!name) throw new Error('主題名稱不可空白');
  await prisma.topic.upsert({
    where: { siteId_name: { siteId, name } },
    create: { siteId, name, category },
    update: { category, isActive: true },
  });
  revalidateTopicConsumers(siteId);
}

export async function deleteTopic(siteId: string, id: string) {
  const user = await requireUser();
  guard(siteId, user);
  const topic = await prisma.topic.findUnique({ where: { id } });
  if (!topic || topic.siteId !== siteId) throw new Error('NOT_FOUND');
  await prisma.topic.update({ where: { id }, data: { isActive: false } });
  revalidateTopicConsumers(siteId);
}

const DEMENTIA_DEFAULT_TOPICS: { name: string; category: string }[] = [
  { name: '認知促進', category: '認知功能' },
  { name: '懷舊回憶治療', category: '認知功能' },
  { name: '現實定向', category: '認知功能' },
  { name: '記憶訓練', category: '認知功能' },
  { name: '感官刺激', category: '認知功能' },
  { name: '音樂治療', category: '藝術創作' },
  { name: '藝術創作', category: '藝術創作' },
  { name: '繪畫與手工藝', category: '藝術創作' },
  { name: '園藝療法', category: '職能活動' },
  { name: '烹飪體驗', category: '職能活動' },
  { name: '生活自理訓練', category: '職能活動' },
  { name: '健康體適能', category: '身體活動' },
  { name: '太極拳與氣功', category: '身體活動' },
  { name: '舞蹈律動', category: '身體活動' },
  { name: '肌力與平衡訓練', category: '身體活動' },
  { name: '生命回顧', category: '心理支持' },
  { name: '情緒支持團體', category: '心理支持' },
  { name: '社交互動遊戲', category: '社會參與' },
  { name: '節慶與文化活動', category: '社會參與' },
  { name: '益智遊戲', category: '智識刺激' },
  { name: '閱讀與說故事', category: '智識刺激' },
  { name: '靈性關懷', category: '靈性健康' },
];

export async function seedDefaultTopics(siteId: string) {
  const user = await requireUser();
  guard(siteId, user);
  await Promise.all(
    DEMENTIA_DEFAULT_TOPICS.map((t) =>
      prisma.topic.upsert({
        where: { siteId_name: { siteId, name: t.name } },
        create: { siteId, name: t.name, category: t.category },
        update: { category: t.category, isActive: true },
      })
    )
  );
  revalidateTopicConsumers(siteId);
}
