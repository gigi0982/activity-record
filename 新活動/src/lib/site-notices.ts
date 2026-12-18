import { cache } from 'react';
import { prisma } from './prisma';
import { buildAssessmentScalesHref } from './assessment-links';
import { formatDateInput } from './date-utils';
import { normalizeCdrAssessmentRecords, normalizeSiteAssessmentRecords, normalizeAdlAssessmentRecords, normalizeIadlAssessmentRecords } from './elder-assessment';
import {
  buildAssessmentFrequencyReminders,
  groupAssessmentFrequencyReminders,
  type AssessmentFrequencyReminder,
} from './elder-assessment-reminders';
import { getCertificateReminder } from './elder-support';
import { getCareVisitReminder, mergeCaregiverBurdenHistory, normalizeCareVisitRecords, normalizeCaregiverBurdenScaleRecords, normalizeSatisfactionSurveyRecords } from './elder-care';
import { buildReminderKey } from './reminder-dismissals';
import { todayTWDate } from './utils';

export type ManualSiteNotice = {
  id: string;
  reminderKey: string;
  title: string;
  content: string | null;
  expiresAt: string | null;
  createdAt: string;
  createdBy: string | null;
};

export type CertificateReminderNotice = {
  id: string;
  reminderKey: string;
  elderId: string;
  elderName: string;
  documentDate: string | null;
  expiresAt: string;
  statusLabel: string;
  notes: string | null;
  tone: 'amber' | 'red';
};

export type SiteNoticePopupItem = {
  id: string;
  reminderKey: string;
  kind: 'manual' | 'certificate' | 'careVisit' | 'assessmentAlert' | 'assessmentFrequency';
  title: string;
  content: string | null;
  meta: string;
  href: string;
  tone: 'slate' | 'amber' | 'red';
};

export type AssessmentAlertNotice = {
  id: string;
  reminderKey: string;
  elderId: string;
  elderName: string;
  cmsLevel: string | null;
  cdrLevel: string | null;
  alertLabel: string;
  tone: 'red' | 'amber';
};

export type CareVisitReminderNotice = {
  id: string;
  reminderKey: string;
  elderId: string;
  elderName: string;
  latestVisitedAt: string | null;
  nextDueDate: string;
  statusLabel: string;
  intervalLabel: string;
  latestNote: string | null;
  tone: 'red';
};

export const getSiteNoticeBundle = cache(async (siteId: string) => {
  const today = todayTWDate();
  const [manualNotices, elders, submittedBurdenSurveys] = await Promise.all([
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
      },
      select: {
        id: true,
        name: true,
        intakeDate: true,
        createdAt: true,
        isLivingAlone: true,
        careVisitRecords: true,
        cdrLevel: true,
        cmsLevel: true,
        siteAssessment: true,
        cdrAssessmentRecords: true,
        siteAssessmentRecords: true,
        adlAssessmentRecords: true,
        iadlAssessmentRecords: true,
        satisfactionSurveys: true,
        caregiverBurdenScales: true,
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
    // 家屬線上填寫的照顧者負荷量表也算「已評估」，否則剛填完仍會被提醒。
    prisma.caregiverBurdenSurvey.findMany({
      where: { siteId, submittedAt: { not: null }, totalScore: { not: null } },
      select: { elderId: true, submittedAt: true, totalScore: true },
    }),
  ]);
  const onlineBurdenByElder = new Map<string, typeof submittedBurdenSurveys>();
  for (const survey of submittedBurdenSurveys) {
    onlineBurdenByElder.set(survey.elderId, [...(onlineBurdenByElder.get(survey.elderId) ?? []), survey]);
  }

  const formattedManualNotices: ManualSiteNotice[] = manualNotices.map((notice) => ({
    id: notice.id,
    reminderKey: buildReminderKey('manual', notice.id),
    title: notice.title,
    content: notice.content,
    expiresAt: formatDateInput(notice.expiresAt),
    createdAt: formatDateInput(notice.createdAt),
    createdBy: notice.createdBy,
  }));

  const certificateReminders: CertificateReminderNotice[] = elders
    .flatMap<CertificateReminderNotice>((elder) => {
      const latestCertificate = elder.diagnosisCertificates[0];
      if (!latestCertificate) {
        const fallbackDate = elder.intakeDate || elder.createdAt;
        const reminder = getCertificateReminder(fallbackDate);
        if (!reminder.isExpired && !reminder.isDueSoon) return [];

        return [
          {
            id: `certificate-${elder.id}`,
            reminderKey: buildReminderKey('certificate', elder.id, 'missing', reminder.expiresDate),
            elderId: elder.id,
            elderName: elder.name,
            documentDate: null,
            expiresAt: reminder.expiresDate,
            statusLabel: `尚未填寫，${reminder.label}`,
            notes: null,
            tone: reminder.isExpired ? 'red' : 'amber',
          },
        ];
      }

      const reminder = getCertificateReminder(latestCertificate.documentDate);
      if (!reminder.isExpired && !reminder.isDueSoon) return [];

      return [
        {
          id: `certificate-${elder.id}`,
          reminderKey: buildReminderKey(
            'certificate',
            elder.id,
            formatDateInput(latestCertificate.documentDate),
            reminder.expiresDate
          ),
          elderId: elder.id,
          elderName: elder.name,
          documentDate: formatDateInput(latestCertificate.documentDate),
          expiresAt: reminder.expiresDate,
          statusLabel: reminder.label,
          notes: latestCertificate.notes,
          tone: reminder.isExpired ? 'red' : 'amber',
        },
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
          reminderKey: buildReminderKey('care-visit', elder.id, reminder.nextDueDate),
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

  const assessmentAlerts: AssessmentAlertNotice[] = elders.flatMap((elder) => {
    const parts: string[] = [];
    const cdrVal = parseFloat(elder.cdrLevel || '0');
    const cmsVal = parseInt(elder.cmsLevel || '0', 10);
    if (cdrVal >= 2) parts.push(`CDR ${elder.cdrLevel} 分`);
    if (cmsVal >= 4) parts.push(`CMS ${elder.cmsLevel} 級`);
    if (parts.length === 0) return [];
    const tone: 'red' | 'amber' = cdrVal >= 2 ? 'red' : 'amber';
    return [
      {
        id: `assessment-${elder.id}`,
        reminderKey: buildReminderKey(
          'assessment-alert',
          elder.id,
          elder.cdrLevel || '',
          elder.cmsLevel || ''
        ),
        elderId: elder.id,
        elderName: elder.name,
        cmsLevel: elder.cmsLevel,
        cdrLevel: elder.cdrLevel,
        alertLabel: parts.join('、'),
        tone,
      } satisfies AssessmentAlertNotice,
    ];
  });

  const assessmentFrequencyReminders: AssessmentFrequencyReminder[] = elders.flatMap((elder) => {
    const cdrRecords = normalizeCdrAssessmentRecords(elder.cdrAssessmentRecords);
    const siteRecords = normalizeSiteAssessmentRecords(elder.siteAssessmentRecords);
    const adlRecords = normalizeAdlAssessmentRecords(elder.adlAssessmentRecords);
    const iadlRecords = normalizeIadlAssessmentRecords(elder.iadlAssessmentRecords);
    const satisfactionRecords = normalizeSatisfactionSurveyRecords(elder.satisfactionSurveys);
    const caregiverBurdenRecords = mergeCaregiverBurdenHistory(
      normalizeCaregiverBurdenScaleRecords(elder.caregiverBurdenScales),
      onlineBurdenByElder.get(elder.id) ?? []
    );

    return buildAssessmentFrequencyReminders({
      elderId: elder.id,
      elderName: elder.name,
      intakeDate: elder.intakeDate,
      createdAt: elder.createdAt,
      items: [
        { kind: 'cdr', label: 'CDR', latestAssessedAt: cdrRecords[0]?.assessedAt || null },
        { kind: 'site', label: '據點評估', latestAssessedAt: siteRecords[0]?.assessedAt || null },
        { kind: 'adl', label: 'ADL', latestAssessedAt: adlRecords[0]?.assessedAt || null },
        { kind: 'iadl', label: 'IADL', latestAssessedAt: iadlRecords[0]?.assessedAt || null },
        { kind: 'satisfaction', label: '滿意度調查', latestAssessedAt: satisfactionRecords[0]?.surveyedAt || null },
        { kind: 'caregiverBurden', label: '照顧者負荷量表', latestAssessedAt: caregiverBurdenRecords[0]?.assessedAt || null },
      ],
    });
  });

  const groupedAssessmentReminders = groupAssessmentFrequencyReminders(assessmentFrequencyReminders).map((reminder) => ({
    ...reminder,
    reminderKey: buildReminderKey(
      'assessment-frequency',
      reminder.elderId,
      ...reminder.items.map((item) => `${item.assessmentKind}:${item.nextDueDate}`)
    ),
  }));

  const popupItems: SiteNoticePopupItem[] = [
    ...assessmentAlerts.map((alert) => ({
      id: alert.id,
      reminderKey: alert.reminderKey,
      kind: 'assessmentAlert' as const,
      title: `${alert.elderName}｜${alert.alertLabel}`,
      content: null,
      meta: '需補資料',
      href: assessmentFocusHref(siteId, alert.elderId, 'levelAlert'),
      tone: alert.tone,
    })),
    ...groupedAssessmentReminders.map((reminder) => ({
      id: `assessment-frequency-${reminder.elderId}`,
      reminderKey: reminder.reminderKey,
      kind: 'assessmentFrequency' as const,
      title: `${reminder.elderName}｜${reminder.items.map((item) => item.assessmentLabel).join('、')}`,
      content: null,
      meta: `${compactReminderStatus(reminder.statusLabel)}｜最早期限 ${reminder.earliestDueDate}`,
      href: assessmentFocusHref(siteId, reminder.elderId, reminder.focusKind),
      tone: 'red' as const,
    })),
    ...careVisitReminders.map((reminder) => ({
      id: reminder.id,
      reminderKey: reminder.reminderKey,
      kind: 'careVisit' as const,
      title: `${reminder.elderName}｜關懷訪視`,
      content: reminder.latestNote,
      meta: `${compactReminderStatus(reminder.statusLabel)}｜期限 ${reminder.nextDueDate}`,
      href: assessmentFocusHref(siteId, reminder.elderId, 'careVisit'),
      tone: reminder.tone,
    })),
    ...certificateReminders.map((reminder) => ({
      id: reminder.id,
      reminderKey: reminder.reminderKey,
      kind: 'certificate' as const,
      title: `${reminder.elderName}｜診斷書`,
      content: reminder.notes,
      meta: `${getCertificateStatusLabel(reminder)}｜期限 ${reminder.expiresAt}`,
      href: assessmentFocusHref(siteId, reminder.elderId, 'certificate'),
      tone: reminder.tone,
    })),
    ...formattedManualNotices.map((notice) => ({
      id: notice.id,
      reminderKey: notice.reminderKey,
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
    assessmentFrequencyReminders,
    groupedAssessmentReminders,
    popupItems,
  };
});

export const getVisibleSiteNoticeBundle = cache(async (siteId: string, userId: string) => {
  const now = new Date();
  const [bundle, dismissals] = await Promise.all([
    getSiteNoticeBundle(siteId),
    prisma.reminderDismissal.findMany({
      where: {
        siteId,
        userId,
        OR: [{ dismissedUntil: null }, { dismissedUntil: { gt: now } }],
      },
      select: { reminderKey: true },
    }),
  ]);
  const hiddenKeys = new Set(dismissals.map((item) => item.reminderKey));
  const visible = <T extends { reminderKey: string }>(items: T[]) =>
    items.filter((item) => !hiddenKeys.has(item.reminderKey));

  return {
    ...bundle,
    manualNotices: visible(bundle.manualNotices),
    certificateReminders: visible(bundle.certificateReminders),
    careVisitReminders: visible(bundle.careVisitReminders),
    assessmentAlerts: visible(bundle.assessmentAlerts),
    groupedAssessmentReminders: visible(bundle.groupedAssessmentReminders),
    popupItems: visible(bundle.popupItems),
  };
});

function assessmentFocusHref(siteId: string, elderId: string, focus: string) {
  return buildAssessmentScalesHref(siteId, { elderId, focus, edit: true });
}

export function compactReminderStatus(label: string) {
  const normalized = label.replace(/^尚未填寫，?/, '').trim();
  const overdueMatch = normalized.match(/已逾期\s*(\d+)\s*天/);
  if (overdueMatch) {
    const overdueDays = Number(overdueMatch[1]);
    return overdueDays > 1095 ? '逾期 3 年以上' : `逾期 ${overdueDays} 天`;
  }

  const dueSoonMatch = normalized.match(/(\d+)\s*天後到期/);
  if (dueSoonMatch) return `${dueSoonMatch[1]} 天後到期`;

  return normalized || label;
}

export function getCertificateStatusLabel(reminder: {
  documentDate: string | null;
  statusLabel: string;
}) {
  if (!reminder.documentDate) return '未上傳診斷書';
  return compactReminderStatus(reminder.statusLabel);
}
