import Link from 'next/link';
import { prisma } from '@/lib/prisma';
import { UserPlus, Users } from 'lucide-react';

export default async function EldersPage({ params }: { params: Promise<{ site: string }> }) {
  const { site: siteId } = await params;
  const elders = await prisma.elder.findMany({
    where: { siteId, isActive: true },
    orderBy: { name: 'asc' },
  });

  return (
    <div className="max-w-4xl mx-auto p-4">
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-xl font-bold text-gray-800 flex items-center gap-2">
          <Users className="w-5 h-5 text-emerald-600" />
          長者名單
        </h1>
        <Link
          href={`/${siteId}/elders/new`}
          className="flex items-center gap-2 px-4 py-2 bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 transition text-sm"
        >
          <UserPlus className="w-4 h-4" />
          新增
        </Link>
      </div>

      {elders.length === 0 ? (
        <div className="bg-white rounded-xl p-12 text-center shadow-sm">
          <Users className="w-12 h-12 text-gray-300 mx-auto mb-3" />
          <p className="text-gray-500 text-sm">尚無長者資料</p>
        </div>
      ) : (
        <div className="bg-white rounded-xl shadow-sm divide-y divide-gray-100">
          {elders.map((elder) => (
            <Link
              key={elder.id}
              href={`/${siteId}/elders/${elder.id}`}
              className="flex items-center justify-between px-4 py-3 hover:bg-gray-50 transition"
            >
              <div>
                <div className="font-medium text-gray-800">{elder.name}</div>
                <div className="text-xs text-gray-500 mt-0.5 flex gap-2">
                  {elder.gender && <span>{elder.gender}</span>}
                  {elder.cdrLevel && <span>CDR {elder.cdrLevel}</span>}
                  {elder.isSelfFunded && (
                    <span className="text-amber-600">自費</span>
                  )}
                  {elder.isForeign && <span className="text-blue-600">外籍</span>}
                </div>
              </div>
              <span className="text-gray-400">›</span>
            </Link>
          ))}
        </div>
      )}

      <p className="text-center text-xs text-gray-400 mt-6">共 {elders.length} 位長者</p>
    </div>
  );
}
