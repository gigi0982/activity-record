import Link from 'next/link';
import { getSiteConfig } from '@/config/sites';
import { buildAssessmentScalesHref } from '@/lib/assessment-links';
import { requirePageUser } from '@/lib/session';
import { compactReminderStatus, getCertificateStatusLabel, getVisibleSiteNoticeBundle } from '@/lib/site-notices';
import { createSiteNotice, deleteSiteNotice } from './notice-actions';
import { ReminderActions } from './ReminderActions';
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
  BarChart3,
  BellRing,
  Megaphone,
  TriangleAlert,
  Trash2,
  Store,
} from 'lucide-react';

export default async function SiteDashboard({
  params,
}: {
  params: Promise<{ site: string }>;
}) {
  const { site: siteId } = await params;
  const siteConfig = getSiteConfig(siteId);
  if (!siteConfig) return <div>據點不存在</div>;
  const user = await requirePageUser();
  const noticeBundle = await getVisibleSiteNoticeBundle(siteId, user.id);
  const canManageNotices = user.role === 'superAdmin';
  const assessmentCenterHref = buildAssessmentScalesHref(siteId);
  const assessmentFocusHref = (elderId: string, focus: string) =>
    buildAssessmentScalesHref(siteId, { elderId, focus, edit: true });

  const groupedAssessmentReminders = noticeBundle.groupedAssessmentReminders;
  const noticeCounts = [
    { label: '公告', count: noticeBundle.manualNotices.length, unit: '則' },
    { label: '診斷書', count: noticeBundle.certificateReminders.length, unit: '筆' },
    { label: '關懷訪視', count: noticeBundle.careVisitReminders.length, unit: '筆' },
    { label: '定期評估', count: groupedAssessmentReminders.length, unit: '人' },
    { label: '等級警示', count: noticeBundle.assessmentAlerts.length, unit: '筆' },
  ].filter((item) => item.count > 0);

  const today = new Date();
  const dateStr = today.toLocaleDateString('zh-TW', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    weekday: 'long',
    timeZone: 'Asia/Taipei',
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
        { href: `/${siteId}/elders/care-visits`, label: '關懷訪視紀錄', icon: ClipboardList },
        { href: `/${siteId}/elders/satisfaction-surveys`, label: '滿意度調查', icon: Heart },
        { href: `/${siteId}/elders/caregiver-burden-scales`, label: '照顧者負荷量表', icon: BarChart3 },
        { href: assessmentCenterHref, label: '據點評估', icon: FileSpreadsheet },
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
        { href: `/${siteId}/meal-vendors`, label: '廠商管理', icon: Store },
      ],
    },
    {
      title: '評鑑資料',
      color: '#DC2626',
      items: [
        { href: `/${siteId}/reports/quarterly`, label: '季度報表', icon: TrendingUp },
        { href: `/${siteId}/reports/satisfaction-summary`, label: '滿意度半年報', icon: Heart },
        { href: `/${siteId}/reports/evaluation-forms`, label: '評鑑表單', icon: FileSpreadsheet },
        { href: `/${siteId}/reports/participation`, label: '長者活動分析', icon: BarChart3 },
        { href: `/${siteId}/reports/compare`, label: '季度比較', icon: GitCompare },
        { href: `/${siteId}/meetings`, label: '會議紀錄', icon: BookOpen },
        { href: `/${siteId}/tracking`, label: '執行追蹤', icon: CheckSquare },
      ],
    },
  ];

  return (
    <div className="safe-area-x mx-auto max-w-6xl py-4 sm:py-5">
      <div className="relative mb-5 overflow-hidden rounded-xl border border-gray-100 bg-white p-5 shadow-sm sm:mb-8 sm:p-6">
        <div className="flex items-center gap-2 text-sm text-gray-500 mb-2">
          <div className="w-2 h-2 rounded-full" style={{ background: siteConfig.color }} />
          <span className="font-medium">{siteConfig.name}</span>
        </div>
        <h2 className="text-2xl font-bold text-gray-800 mb-1">歡迎回來</h2>
        <p className="text-sm text-gray-500">{dateStr}</p>
      </div>

      <div className="mb-6 grid grid-cols-1 gap-3 sm:mb-8 sm:grid-cols-2">
        <Link
          href={`/${siteId}/quick`}
          className="flex min-h-16 items-center justify-center gap-3 rounded-xl bg-sky-600 p-5 text-white shadow-sm transition hover:bg-sky-700"
        >
          <PenSquare className="w-5 h-5" />
          <span className="font-semibold">快速登記</span>
        </Link>
        <Link
          href={`/${siteId}/activities/new`}
          className="flex min-h-16 items-center justify-center gap-3 rounded-xl bg-emerald-600 p-5 text-white shadow-sm transition hover:bg-emerald-700"
        >
          <FilePlus className="w-5 h-5" />
          <span className="font-semibold">新增活動</span>
        </Link>
      </div>

      <section className="mb-6 rounded-xl border border-gray-100 bg-white p-5 shadow-sm sm:mb-8">
        <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="mb-1 flex items-center gap-2 text-sm font-semibold text-gray-800">
              <BellRing className="h-4 w-4 text-amber-600" />
              公告與提醒
            </div>
            <p className="text-sm text-gray-500">
              登入後彈窗會顯示公告、診斷書、關懷訪視，以及據點評估固定頻率的逾期提醒。
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5" aria-label="提醒項目統計">
            {noticeCounts.length === 0 ? (
              <span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-700">
                目前無提醒
              </span>
            ) : (
              noticeCounts.map((item) => (
                <span key={item.label} className="rounded-full bg-gray-100 px-3 py-1 text-xs font-medium text-gray-600">
                  {item.label} {item.count} {item.unit}
                </span>
              ))
            )}
          </div>
        </div>

        {canManageNotices ? (
          <form action={async (formData: FormData) => {
            'use server';
            await createSiteNotice(siteId, formData);
          }} className="mb-4 grid gap-3 rounded-xl border border-sky-100 bg-sky-50/70 p-4 lg:grid-cols-[1.2fr_2fr_160px_auto]">
            <input
              name="title"
              placeholder="公告標題"
              required
              className="rounded-lg border border-gray-300 px-3 py-2 text-sm"
            />
            <input
              name="content"
              placeholder="說明內容（選填）"
              className="rounded-lg border border-gray-300 px-3 py-2 text-sm"
            />
            <input
              type="date"
              name="expiresAt"
              className="rounded-lg border border-gray-300 px-3 py-2 text-sm"
            />
            <button
              type="submit"
              className="rounded-lg bg-sky-600 px-4 py-2 text-sm font-medium text-white hover:bg-sky-700"
            >
              新增公告
            </button>
          </form>
        ) : null}

        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
          <div className="max-h-[32rem] min-w-0 space-y-3 overflow-y-auto pr-1">
            <div className="sticky top-0 z-10 flex items-center gap-2 bg-white py-1 text-sm font-semibold text-gray-700">
              <TriangleAlert className="h-4 w-4 text-red-600" />
              評估等級警示
            </div>
            {noticeBundle.assessmentAlerts.length === 0 ? (
              <div className="rounded-xl border border-dashed border-gray-200 px-4 py-6 text-sm text-gray-400">
                目前無 CMS≥4 或 CDR≥2 的長者
              </div>
            ) : (
              noticeBundle.assessmentAlerts.map((alert) => (
                <div
                  key={alert.id}
                  className={`overflow-hidden rounded-xl border ${
                    alert.tone === 'red'
                      ? 'border-red-300 bg-red-50'
                      : 'border-amber-200 bg-amber-50'
                  }`}
                >
                  <Link href={assessmentFocusHref(alert.elderId, 'levelAlert')} className="block px-4 py-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium text-gray-800">{alert.elderName}</span>
                      <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${
                        alert.tone === 'red' ? 'bg-red-100 text-red-700' : 'bg-amber-100 text-amber-700'
                      }`}>
                        {alert.alertLabel}
                      </span>
                    </div>
                    <div className="mt-2 flex items-center justify-between gap-2 text-sm">
                      <span className="text-red-700">需補資料</span>
                      <span className="font-medium text-red-700">去補填</span>
                    </div>
                  </Link>
                  <ReminderActions siteId={siteId} reminderKey={alert.reminderKey} />
                </div>
              ))
            )}
          </div>

          <div className="max-h-[32rem] min-w-0 space-y-3 overflow-y-auto pr-1">
            <div className="sticky top-0 z-10 flex items-center gap-2 bg-white py-1 text-sm font-semibold text-gray-700">
              <TriangleAlert className="h-4 w-4 text-red-600" />
              定期評估逾期
            </div>
            {groupedAssessmentReminders.length === 0 ? (
              <div className="rounded-xl border border-dashed border-gray-200 px-4 py-6 text-sm text-gray-400">
                目前沒有逾期的定期評估
              </div>
            ) : (
              groupedAssessmentReminders.map((group) => (
                <div
                  key={group.elderId}
                  className="overflow-hidden rounded-xl border border-red-200 bg-red-50"
                >
                  <Link href={assessmentFocusHref(group.elderId, group.focusKind)} className="block px-4 py-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium text-gray-800">{group.elderName}</span>
                      {group.items.map((item) => (
                        <span
                          key={item.assessmentKind}
                          className="rounded-full bg-red-100 px-2 py-0.5 text-xs font-medium text-red-700"
                        >
                          {item.assessmentLabel}
                        </span>
                      ))}
                    </div>
                    <div className="mt-2 flex items-center justify-between gap-2">
                      <span className="text-sm text-gray-600">期限 {group.earliestDueDate}</span>
                      <span className="text-sm font-medium text-red-700">去補填</span>
                    </div>
                    <div className="mt-2 text-sm font-medium text-red-700">
                      {compactReminderStatus(group.statusLabel)}
                    </div>
                  </Link>
                  <ReminderActions siteId={siteId} reminderKey={group.reminderKey} />
                </div>
              ))
            )}
          </div>

          <div className="max-h-[32rem] min-w-0 space-y-3 overflow-y-auto pr-1">
            <div className="sticky top-0 z-10 flex items-center gap-2 bg-white py-1 text-sm font-semibold text-gray-700">
              <Megaphone className="h-4 w-4 text-sky-600" />
              布告欄
            </div>
            {noticeBundle.manualNotices.length === 0 ? (
              <div className="rounded-xl border border-dashed border-gray-200 px-4 py-6 text-sm text-gray-400">
                目前沒有公告
              </div>
            ) : (
              noticeBundle.manualNotices.map((notice) => (
                <div key={notice.id} className="overflow-hidden rounded-xl border border-gray-100 bg-gray-50">
                  <div className="flex items-start justify-between gap-3 px-4 py-3">
                    <div>
                      <div className="font-medium text-gray-800">{notice.title}</div>
                      {notice.content ? (
                        <p className="mt-1 text-sm text-gray-600">{notice.content}</p>
                      ) : null}
                      <div className="mt-2 text-xs text-gray-500">
                        建立於 {notice.createdAt}
                        {notice.expiresAt ? `｜公告至 ${notice.expiresAt}` : ''}
                        {notice.createdBy ? `｜${notice.createdBy}` : ''}
                      </div>
                    </div>
                    {canManageNotices ? (
                      <form
                        action={async () => {
                          'use server';
                          await deleteSiteNotice(siteId, notice.id);
                        }}
                      >
                        <button
                          type="submit"
                          aria-label={`刪除公告 ${notice.title}`}
                          className="rounded p-1 text-red-500 hover:bg-red-50"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </form>
                    ) : null}
                  </div>
                  <ReminderActions siteId={siteId} reminderKey={notice.reminderKey} />
                </div>
              ))
            )}
          </div>

          <div className="max-h-[32rem] min-w-0 space-y-3 overflow-y-auto pr-1">
            <div className="sticky top-0 z-10 flex items-center gap-2 bg-white py-1 text-sm font-semibold text-gray-700">
              <TriangleAlert className="h-4 w-4 text-red-600" />
              關懷訪視提醒
            </div>
            {noticeBundle.careVisitReminders.length === 0 ? (
              <div className="rounded-xl border border-dashed border-gray-200 px-4 py-6 text-sm text-gray-400">
                目前沒有逾期的關懷訪視
              </div>
            ) : (
              noticeBundle.careVisitReminders.map((reminder) => (
                <div
                  key={reminder.id}
                  className="overflow-hidden rounded-xl border border-red-200 bg-red-50"
                >
                  <Link href={assessmentFocusHref(reminder.elderId, 'careVisit')} className="block px-4 py-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium text-gray-800">{reminder.elderName}</span>
                      <span className="rounded-full bg-red-100 px-2 py-0.5 text-xs font-medium text-red-700">
                        {compactReminderStatus(reminder.statusLabel)}
                      </span>
                    </div>
                    <div className="mt-2 flex items-center justify-between gap-2 text-sm">
                      <span className="text-gray-600">期限 {reminder.nextDueDate}</span>
                      <span className="font-medium text-red-700">去補填</span>
                    </div>
                    <div className="mt-1 text-xs text-gray-500">
                      {reminder.latestVisitedAt ? `最近 ${reminder.latestVisitedAt}` : '尚未填寫'}
                    </div>
                    {reminder.latestNote ? (
                      <div className="mt-1 text-xs text-gray-500 line-clamp-2">{reminder.latestNote}</div>
                    ) : null}
                  </Link>
                  <ReminderActions siteId={siteId} reminderKey={reminder.reminderKey} />
                </div>
              ))
            )}
          </div>

          <div className="max-h-[32rem] min-w-0 space-y-3 overflow-y-auto pr-1">
            <div className="sticky top-0 z-10 flex items-center gap-2 bg-white py-1 text-sm font-semibold text-gray-700">
              <TriangleAlert className="h-4 w-4 text-amber-600" />
              診斷書更新提醒
            </div>
            {noticeBundle.certificateReminders.length === 0 ? (
              <div className="rounded-xl border border-dashed border-gray-200 px-4 py-6 text-sm text-gray-400">
                目前沒有即將到期或逾期的診斷書
              </div>
            ) : (
              noticeBundle.certificateReminders.map((reminder) => (
                <div
                  key={reminder.id}
                  className={`overflow-hidden rounded-xl border ${
                    reminder.tone === 'red'
                      ? 'border-red-200 bg-red-50'
                      : 'border-amber-200 bg-amber-50'
                  }`}
                >
                  <Link href={assessmentFocusHref(reminder.elderId, 'certificate')} className="block px-4 py-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium text-gray-800">{reminder.elderName}</span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-xs font-medium ${
                          reminder.tone === 'red'
                            ? 'bg-red-100 text-red-700'
                            : 'bg-amber-100 text-amber-700'
                        }`}
                      >
                        {getCertificateStatusLabel(reminder)}
                      </span>
                    </div>
                    <div className="mt-2 flex items-center justify-between gap-2 text-sm">
                      <span className="text-gray-600">期限 {reminder.expiresAt}</span>
                      <span className={`font-medium ${reminder.tone === 'red' ? 'text-red-700' : 'text-amber-700'}`}>
                        去更新
                      </span>
                    </div>
                    <div className="mt-1 text-xs text-gray-500">
                      {reminder.documentDate ? `文件 ${reminder.documentDate}` : '尚未登錄文件'}
                    </div>
                    {reminder.notes ? (
                      <div className="mt-1 text-xs text-gray-500">{reminder.notes}</div>
                    ) : null}
                  </Link>
                  <ReminderActions siteId={siteId} reminderKey={reminder.reminderKey} />
                </div>
              ))
            )}
          </div>
        </div>
      </section>

      <div className="space-y-6">
        {menuItems.map((section) => (
          <div key={section.title}>
            <h3 className="text-sm font-bold text-gray-700 mb-3 px-1">{section.title}</h3>
            <div className="grid overflow-hidden rounded-xl border border-gray-100 bg-white shadow-sm sm:grid-cols-2 lg:grid-cols-3">
              {section.items.map((item) => {
                const Icon = item.icon;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className="group flex min-h-16 items-center justify-between px-4 py-3.5 transition hover:bg-sky-50"
                    style={{
                      borderBottom: '1px solid #f3f4f6',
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
                    <ChevronRight className="w-4 h-4 text-gray-500 group-hover:translate-x-0.5 transition" />
                  </Link>
                );
              })}
            </div>
          </div>
        ))}
      </div>

      <p className="mt-10 text-center text-xs text-gray-500">© 2026 {siteConfig.name}</p>
    </div>
  );
}
