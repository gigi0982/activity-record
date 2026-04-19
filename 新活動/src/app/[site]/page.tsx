import Link from 'next/link';
import { getSiteConfig } from '@/config/sites';
import {
  ClipboardList,
  CalendarDays,
  Target,
  Users,
  Heart,
  Receipt,
  FileSpreadsheet,
  Settings as SettingsIcon,
  TrendingUp,
  GitCompare,
  BookOpen,
  CheckSquare,
  PenSquare,
  FilePlus,
  ChevronRight,
  Truck,
  MessageSquare,
} from 'lucide-react';

export default async function SiteDashboard({
  params,
}: {
  params: Promise<{ site: string }>;
}) {
  const { site: siteId } = await params;
  const siteConfig = getSiteConfig(siteId);
  if (!siteConfig) return <div>據點不存在</div>;

  const today = new Date();
  const dateStr = today.toLocaleDateString('zh-TW', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    weekday: 'long',
  });

  const menuItems = [
    {
      title: '活動管理',
      color: '#0369A1',
      items: [
        { href: `/${siteId}/activities`, label: '活動列表', icon: ClipboardList },
        { href: `/${siteId}/schedule`, label: '每週課表', icon: CalendarDays },
        { href: `/${siteId}/topics`, label: '活動主題', icon: Target },
      ],
    },
    {
      title: '長者管理',
      color: '#059669',
      items: [
        { href: `/${siteId}/elders`, label: '長者名單', icon: Users },
        { href: `/${siteId}/health`, label: '健康紀錄', icon: Heart },
        { href: `/${siteId}/line-settings`, label: 'LINE 通知', icon: MessageSquare },
      ],
    },
    {
      title: '費用管理',
      color: '#D97706',
      items: [
        { href: `/${siteId}/fees`, label: '月結報表', icon: FileSpreadsheet },
        { href: `/${siteId}/expense`, label: '支出登記', icon: Receipt },
        { href: `/${siteId}/fee-settings`, label: '收費設定', icon: SettingsIcon },
        { href: `/${siteId}/driver-report`, label: '司機報表', icon: Truck },
      ],
    },
    {
      title: '評鑑資料',
      color: '#DC2626',
      items: [
        { href: `/${siteId}/reports/quarterly`, label: '季度報表', icon: TrendingUp },
        { href: `/${siteId}/reports/compare`, label: '季度比較', icon: GitCompare },
        { href: `/${siteId}/meetings`, label: '會議紀錄', icon: BookOpen },
        { href: `/${siteId}/tracking`, label: '執行追蹤', icon: CheckSquare },
      ],
    },
  ];

  return (
    <div className="max-w-4xl mx-auto p-4 sm:p-5">
      <div className="bg-white rounded-xl p-6 mb-8 shadow-sm border border-gray-100 relative overflow-hidden">
        <div className="flex items-center gap-2 text-sm text-gray-500 mb-2">
          <div className="w-2 h-2 rounded-full" style={{ background: siteConfig.color }} />
          <span className="font-medium">{siteConfig.name}</span>
        </div>
        <h2 className="text-2xl font-bold text-gray-800 mb-1">歡迎回來</h2>
        <p className="text-sm text-gray-500">{dateStr}</p>
      </div>

      <div className="grid grid-cols-2 gap-3 mb-8">
        <Link
          href={`/${siteId}/quick`}
          className="rounded-xl p-5 bg-sky-600 text-white shadow-sm hover:bg-sky-700 transition flex items-center justify-center gap-3"
        >
          <PenSquare className="w-5 h-5" />
          <span className="font-semibold">快速登記</span>
        </Link>
        <Link
          href={`/${siteId}/activities/new`}
          className="rounded-xl p-5 bg-emerald-600 text-white shadow-sm hover:bg-emerald-700 transition flex items-center justify-center gap-3"
        >
          <FilePlus className="w-5 h-5" />
          <span className="font-semibold">新增活動</span>
        </Link>
      </div>

      <div className="space-y-6">
        {menuItems.map((section) => (
          <div key={section.title}>
            <h3 className="text-sm font-bold text-gray-700 mb-3 px-1">{section.title}</h3>
            <div className="bg-white rounded-xl shadow-sm border border-gray-100 overflow-hidden">
              {section.items.map((item, idx) => {
                const Icon = item.icon;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className="flex items-center justify-between px-4 py-3.5 hover:bg-sky-50 transition group"
                    style={{
                      borderBottom: idx < section.items.length - 1 ? '1px solid #f3f4f6' : 'none',
                    }}
                  >
                    <div className="flex items-center gap-3">
                      <div
                        className="w-9 h-9 rounded-lg flex items-center justify-center"
                        style={{ background: `${section.color}15` }}
                      >
                        <Icon className="w-4 h-4" style={{ color: section.color }} />
                      </div>
                      <span className="text-sm font-medium text-gray-800">{item.label}</span>
                    </div>
                    <ChevronRight className="w-4 h-4 text-gray-400 group-hover:translate-x-0.5 transition" />
                  </Link>
                );
              })}
            </div>
          </div>
        ))}
      </div>

      <p className="text-center text-xs text-gray-400 mt-10">© 2026 {siteConfig.name}</p>
    </div>
  );
}
