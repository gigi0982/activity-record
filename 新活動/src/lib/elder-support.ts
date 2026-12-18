import { formatDateInput, startOfUtcDay } from './date-utils';
import { todayTWDate } from './utils';

export const DIAGNOSIS_CERTIFICATE_REMINDER_DAYS = 30;

export const SITE_ASSESSMENT_OPTIONS = [
  { value: 'A', label: 'A', description: '功能最佳' },
  { value: 'B', label: 'B', description: '功能中等' },
  { value: 'C', label: 'C', description: '功能較弱' },
] as const;

export type SiteAssessmentGrade = (typeof SITE_ASSESSMENT_OPTIONS)[number]['value'];

export function getCertificateExpiryDate(documentDate: Date | string): Date {
  const source =
    typeof documentDate === 'string'
      ? new Date(`${documentDate}T00:00:00.000Z`)
      : new Date(documentDate.getTime());

  return new Date(
    Date.UTC(source.getUTCFullYear() + 1, source.getUTCMonth(), source.getUTCDate())
  );
}

export function getCertificateReminder(
  documentDate: Date | string,
  reminderDays = DIAGNOSIS_CERTIFICATE_REMINDER_DAYS,
  referenceDate = todayTWDate()
) {
  const expiresAt = getCertificateExpiryDate(documentDate);
  const today = startOfUtcDay(referenceDate);
  const daysUntilExpiry = Math.ceil((expiresAt.getTime() - today.getTime()) / 86_400_000);
  const isExpired = daysUntilExpiry < 0;
  const isDueSoon = !isExpired && daysUntilExpiry <= reminderDays;

  let label = '有效中';
  if (isExpired) {
    label = `已逾期 ${Math.abs(daysUntilExpiry)} 天`;
  } else if (daysUntilExpiry === 0) {
    label = '今天到期';
  } else if (isDueSoon) {
    label = `${daysUntilExpiry} 天後到期`;
  }

  return {
    expiresAt,
    expiresDate: formatDateInput(expiresAt),
    daysUntilExpiry,
    isExpired,
    isDueSoon,
    label,
  };
}
