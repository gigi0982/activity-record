import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { prisma } from '@/lib/prisma';
import { todayTW } from '@/lib/utils';
import { createActivity } from '../actions';
import { ActivityForm } from '@/components/ActivityForm';

export default async function NewActivityPage({ params }: { params: Promise<{ site: string }> }) {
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
          defaultDate={todayTW()}
          submitLabel="建立活動"
        />
      </div>
    </div>
  );
}
