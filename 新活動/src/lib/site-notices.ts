import { prisma } from './prisma';
import { formatDateInput, startOfUtcDay } from './date-utils';
import { getCertificateReminder } from './elder-support';
import { getCareVisitReminder, normalizeCareVisitRecords } from './elder-care';

export type ManualSiteNotice = {
  id: string;
  title: string;
  content: string | null;
  expiresAt: string | null;
  createdAt: string;
  createdBy: string | null;
};

export type CertificateReminderNotice = {
  id: string;
  elderId: string;
  elderName: string;
  documentDate: string;
  expiresAt: string;
  statusLabel: string;
  notes: string | null;
  tone: 'amber' | 'red';
};

export type SiteNoticePopupItem = {
  id: string;
  kind: 'manual' | 'certificate' | 'careVisit' | 'assessmentAlert';
  title: string;
  content: string | null;
  meta: string;
  href: string;
  tone: 'slate' | 'amber' | 'red';
};

export type AssessmentAlertNotice = {
  id: string;
  elderId: string;
  elderName: string;
  cmsLevel: string | null;
  cdrLevel: string | null;
  alertLabel: string;
  tone: 'red' | 'amber';
};

export type CareVisitReminderNotice = {
  id: string;
  elderId: string;
  elderName: string;
  latestVisitedAt: string | null;
  nextDueDate: string;
  statusLabel: string;
  intervalLabel: string;
  latestNote: string | null;
  tone: 'red';
};

export async function getSiteNoticeBundle(siteId: string) {
  const today = startOfUtcDay(new Date());
  const [manualNotices, elders, assessmentElders] = await Promise.all([
    prisma.siteNotice.findMany({
      where: {
        siteId,
        isActive: true,
        OR: [{ expiresAt: null }, { expiresAt: { gte: today } }],
      },
      select: {
        id: true,
        title: true,
        content: true,
        expiresAt: true,
        createdAt: true,
        createdBy: true,
      },
      orderBy: [{ createdAt: 'desc' }],
    }),
    prisma.elder.findMany({
      where: {
        siteId,
        isActive: true,
        diagnosisCertificates: { some: {} },
      },
      select: {
        id: true,
        name: true,
        intakeDate: true,
        createdAt: true,
        isLivingAlone: true,
        careVisitRecords: true,
        diagnosisCertificates: {
          select: {
            documentDate: true,
            notes: true,
            createdAt: true,
          },
          orderBy: [{ documentDate: 'desc' }, { createdAt: 'desc' }],
          take: 1,
        },
      },
      orderBy: { name: 'asc' },
    }),
    prisma.elder.findMany({
      where: {
        siteId,
        isActive: true,
        OR: [
          { cmsLevel: { in: ['4', '5', '6', '7', '8'] } },
          { cdrLevel: { in: ['2', '3'] } },
        ],
      },
      select: { id: true, name: true, cmsLevel: true, cdrLevel: true },
      orderBy: { name: 'asc' },
    }),
  ]);

  const formattedManualNotices: ManualSiteNotice[] = manualNotices.map((notice) => ({
    id: notice.id,
    title: notice.title,
    content: notice.content,
    expiresAt: formatDateInput(notice.expiresAt),
    createdAt: formatDateInput(notice.createdAt),
    createdBy: notice.createdBy,
  }));

  const certificateReminders: CertificateReminderNotice[] = elders
    .flatMap((elder) => {
      const latestCertificate = elder.diagnosisCertificates[0];
      if (!latestCertificate) return [];

      const reminder = getCertificateReminder(latestCertificate.documentDate);
      if (!reminder.isExpired && !reminder.isDueSoon) return [];

      return [
        {
          id: `certificate-${elder.id}`,
          elderId: elder.id,
          elderName: elder.name,
          documentDate: formatDateInput(latestCertificate.documentDate),
          expiresAt: reminder.expiresDate,
          statusLabel: reminder.label,
          notes: latestCertificate.notes,
          tone: reminder.isExpired ? 'red' : 'amber',
        } satisfies CertificateReminderNotice,
      ];
    })
    .sort((a, b) => {
      if (a.tone !== b.tone) return a.tone === 'red' ? -1 : 1;
      return a.expiresAt.localeCompare(b.expiresAt);
    });

  const careVisitReminders: CareVisitReminderNotice[] = elders
    .flatMap((elder) => {
      const careVisitRecords = normalizeCareVisitRecords(elder.careVisitRecords);
      const reminder = getCareVisitReminder({
        isLivingAlone: elder.isLivingAlone,
        intakeDate: elder.intakeDate,
        createdAt: elder.createdAt,
        careVisitRecords,
      });
      if (!reminder.isOverdue) return [];

      return [
        {
          id: `care-visit-${elder.id}`,
          elderId: elder.id,
          elderName: elder.name,
          latestVisitedAt: reminder.latestVisitedAt,
          nextDueDate: reminder.nextDueDate,
          statusLabel: reminder.statusLabel,
          intervalLabel: reminder.intervalLabel,
          latestNote: careVisitRecords[0]?.note || null,
          tone: 'red',
        } satisfies CareVisitReminderNotice,
      ];
    })
    .sort((a, b) => a.nextDueDate.localeCompare(b.nextDueDate));

  const assessmentAlerts: AssessmentAlertNotice[] = assessmentElders.map((elder) => {
    const parts: string[] = [];
    const cdrVal = parseFloat(elder.cdrLevel || '0');
    const cmsVal = parseInt(elder.cmsLevel || '0', 10);
    if (cdrVal >= 2) parts.push(`CDR ${elder.cdrLevel} 分`);
    if (cmsVal >= 4) parts.push(`CMS ${elder.cmsLevel} 級`);
    const tone: 'red' | 'amber' = cdrVal >= 2 ? 'red' : 'amber';
    return {
      id: `assessment-${elder.id}`,
      elderId: elder.id,
      elderName: elder.name,
      cmsLevel: elder.cmsLevel,
      cdrLevel: elder.cdrLevel,
      alertLabel: parts.join('、'),
      tone,
    } satisfies AssessmentAlertNotice;
  });

  const popupItems: SiteNoticePopupItem[] = [
    ...assessmentAlerts.map((alert) => ({
      id: alert.id,
      kind: 'assessmentAlert' as const,
      title: `${alert.elderName} ${alert.alertLabel}，請盡快處理`,
      content: null,
      meta: '評估等級警示',
      href: `/${siteId}/elders/${alert.elderId}`,
      tone: alert.tone,
    })),
    ...careVisitReminders.map((reminder) => ({
      id: reminder.id,
      kind: 'careVisit' as const,
      title: `${reminder.elderName} 關懷訪視提醒`,
      content: reminder.latestNote,
      meta: `${reminder.intervalLabel}｜應填 ${reminder.nextDueDate}｜${reminder.statusLabel}`,
      href: `/${siteId}/elders/${reminder.elderId}`,
      tone: reminder.tone,
    })),
    ...certificateReminders.map((reminder) => ({
      id: reminder.id,
      kind: 'certificate' as const,
      title: `${reminder.elderName} 診斷書提醒`,
      content: reminder.notes,
      meta: `文件日期 ${reminder.documentDate}｜到期 ${reminder.expiresAt}｜${reminder.statusLabel}`,
      href: `/${siteId}/elders/${reminder.elderId}`,
      tone: reminder.tone,
    })),
    ...formattedManualNotices.map((notice) => ({
      id: notice.id,
      kind: 'manual' as const,
      title: notice.title,
      content: notice.content,
      meta: notice.expiresAt ? `公告至 ${notice.expiresAt}` : `建立於 ${notice.createdAt}`,
      href: `/${siteId}`,
      tone: 'slate' as const,
    })),
  ];

  return {
    manualNotices: formattedManualNotices,
    certificateReminders,
    careVisitReminders,
    assessmentAlerts,
    popupItems,
  };
}
