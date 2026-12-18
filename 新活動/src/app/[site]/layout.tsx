import { notFound, redirect } from 'next/navigation';
import { getSiteConfig } from '@/config/sites';
import { getCurrentUser } from '@/lib/session';
import { canAccessSite } from '@/lib/auth';
import { getVisibleSiteNoticeBundle } from '@/lib/site-notices';
import { SiteNav } from '@/components/SiteNav';
import { LoginNoticeDialog } from './LoginNoticeDialog';

export default async function SiteLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ site: string }>;
}) {
  const { site } = await params;
  const siteConfig = getSiteConfig(site);
  if (!siteConfig) notFound();

  const user = await getCurrentUser();
  if (!user) redirect('/login');
  if (!canAccessSite(user, site)) redirect('/');
  const noticeBundle = await getVisibleSiteNoticeBundle(site, user.id);

  return (
    <div className="min-h-dvh bg-gray-50 print:bg-white">
      <SiteNav siteId={site} siteName={siteConfig.name} siteColor={siteConfig.color} userName={user.name} />
      <LoginNoticeDialog siteId={site} items={noticeBundle.popupItems} />
      <main className="safe-area-bottom pb-20">{children}</main>
    </div>
  );
}
