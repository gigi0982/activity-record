import Link from 'next/link';
import { ArrowLeft, ChevronRight, type LucideIcon } from 'lucide-react';

type Tone = 'gray' | 'emerald' | 'red' | 'amber' | 'sky' | 'violet' | 'fuchsia' | 'orange';

type SummaryBadge = {
  label: string;
  tone?: Tone;
};

type SummaryRow = {
  label: string;
  value: string;
  tone?: Tone;
};

type SummaryCard = {
  id: string;
  name: string;
  caseNumber?: string | null;
  badges?: SummaryBadge[];
  rows: SummaryRow[];
  note?: string | null;
  noteLabel?: string;
  href: string;
  actionLabel?: string;
};

function getToneClasses(tone: Tone = 'gray') {
  switch (tone) {
    case 'emerald':
      return 'bg-emerald-50 text-emerald-700 border-emerald-200';
    case 'red':
      return 'bg-red-50 text-red-700 border-red-200';
    case 'amber':
      return 'bg-amber-50 text-amber-700 border-amber-200';
    case 'sky':
      return 'bg-sky-50 text-sky-700 border-sky-200';
    case 'violet':
      return 'bg-violet-50 text-violet-700 border-violet-200';
    case 'fuchsia':
      return 'bg-fuchsia-50 text-fuchsia-700 border-fuchsia-200';
    case 'orange':
      return 'bg-orange-50 text-orange-700 border-orange-200';
    default:
      return 'bg-gray-50 text-gray-700 border-gray-200';
  }
}

export function ElderTrackingPageShell({
  siteId,
  title,
  description,
  icon: Icon,
  count,
  actions,
  children,
}: {
  siteId: string;
  title: string;
  description: string;
  icon: LucideIcon;
  count: number;
  actions?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="safe-area-x mx-auto max-w-6xl py-4 sm:py-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 sm:mb-6">
        <div>
          <div className="mb-2 flex items-center gap-2 text-sm text-gray-500">
            <Link href={`/${siteId}`} className="inline-flex items-center gap-1 hover:text-gray-700">
              <ArrowLeft className="h-4 w-4" />
              返回主頁
            </Link>
            <span>/</span>
            <Link href={`/${siteId}/elders`} className="hover:text-gray-700">
              長者名單
            </Link>
          </div>
          <h1 className="flex items-center gap-2 text-xl font-bold text-gray-800">
            <Icon className="h-5 w-5 text-emerald-600" />
            {title}
          </h1>
          <p className="mt-1 text-sm text-gray-500">{description}</p>
        </div>
        <div className="flex flex-wrap items-center justify-end gap-2">
          {actions}
          <div className="rounded-full bg-gray-100 px-3 py-1 text-xs font-medium text-gray-600">
            共 {count} 位長者
          </div>
        </div>
      </div>

      <div className="space-y-4">{children}</div>
    </div>
  );
}

export function ElderTrackingCard({
  name,
  caseNumber,
  badges = [],
  rows,
  note,
  noteLabel = '補充說明',
  href,
  actionLabel = '前往填寫',
}: SummaryCard) {
  return (
    <div className="rounded-xl border border-gray-100 bg-white p-4 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="text-base font-semibold text-gray-800">{name}</div>
          <div className="mt-1 text-xs text-gray-500">
            {caseNumber ? `個案編號 ${caseNumber}` : '尚未設定個案編號'}
          </div>
        </div>
        <Link
          href={href}
          className="inline-flex min-h-10 items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm font-medium text-emerald-700 hover:bg-emerald-100"
        >
          {actionLabel}
          <ChevronRight className="h-4 w-4" />
        </Link>
      </div>

      {badges.length > 0 ? (
        <div className="mt-3 flex flex-wrap gap-2">
          {badges.map((badge) => (
            <span
              key={badge.label}
              className={`rounded-full border px-2.5 py-1 text-xs font-medium ${getToneClasses(
                badge.tone
              )}`}
            >
              {badge.label}
            </span>
          ))}
        </div>
      ) : null}

      <dl className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {rows.map((row) => (
          <div key={`${row.label}-${row.value}`} className="rounded-lg border border-gray-100 bg-gray-50 px-3 py-2.5">
            <dt className="text-xs font-medium text-gray-500">{row.label}</dt>
            <dd className={`mt-1 text-sm font-medium ${getToneClasses(row.tone).split(' ')[1]}`}>
              {row.value}
            </dd>
          </div>
        ))}
      </dl>

      {note ? (
        <div className="mt-3 rounded-lg border border-dashed border-gray-200 bg-gray-50 px-3 py-2.5">
          <div className="text-xs font-medium text-gray-500">{noteLabel}</div>
          <div className="mt-1 whitespace-pre-wrap text-sm text-gray-700 line-clamp-3">{note}</div>
        </div>
      ) : null}
    </div>
  );
}

export function EmptyTrackingState({ message }: { message: string }) {
  return (
    <div className="rounded-xl border border-dashed border-gray-200 bg-white px-4 py-10 text-center text-sm text-gray-400 shadow-sm">
      {message}
    </div>
  );
}
