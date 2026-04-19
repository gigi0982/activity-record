import Link from 'next/link';
import { ArrowLeft, Zap } from 'lucide-react';
import { prisma } from '@/lib/prisma';
import { todayTW } from '@/lib/utils';
import { createActivity } from '../activities/actions';
import { ActivityForm } from '@/components/ActivityForm';

export default async function QuickPage({ params }: { params: Promise<{ site: string }> }) {
  const { site: siteId } = await params;

  const [elders, topics] = await Promise.all([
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
  ]);

  async function action(formData: FormData) {
    'use server';
    await createActivity(siteId, formData);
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

      <div className="bg-white rounded-xl shadow-sm p-6">
        <h1 className="text-xl font-bold text-gray-800 mb-1 flex items-center gap-2">
          <Zap className="w-5 h-5 text-amber-500" />
          快速登記
        </h1>
        <p className="text-xs text-gray-500 mb-6">選日期 → 選主題 → 勾參與者 → 送出</p>
        <ActivityForm
          action={action}
          elders={elders}
          topicSuggestions={topics.map((t) => t.name)}
          defaultDate={todayTW()}
          submitLabel="快速建立"
        />
      </div>
    </div>
  );
}
