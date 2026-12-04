import { formatDateInput, parseDateInput, startOfUtcDay } from './date-utils';
import { todayTWDate } from './utils';

export const ASSESSMENT_FREQUENCY_MONTHS = 6;

export type AssessmentFrequencyKind =
  | 'npiq'
  | 'cdr'
  | 'site'
  | 'adl'
  | 'iadl'
  | 'satisfaction'
  | 'caregiverBurden';

export type AssessmentFrequencyInput = {
  kind: AssessmentFrequencyKind;
  label: string;
  latestAssessedAt: string | null | undefined;
};

export type AssessmentFrequencyReminder = {
  id: string;
  elderId: string;
  elderName: string;
  assessmentKind: AssessmentFrequencyKind;
  assessmentLabel: string;
  latestAssessedAt: string | null;
  nextDueDate: string;
  intervalMonths: number;
  intervalLabel: string;
  statusLabel: string;
  tone: 'red';
};

function addMonths(date: Date, months: number) {
  const next = new Date(date.getTime());
  const originalDay = next.getUTCDate();
  next.setUTCDate(1);
  next.setUTCMonth(next.getUTCMonth() + months);
  const lastDay = new Date(Date.UTC(next.getUTCFullYear(), next.getUTCMonth() + 1, 0)).getUTCDate();
  next.setUTCDate(Math.min(originalDay, lastDay));
  return next;
}

function normalizeDateString(value: Date | string | null | undefined) {
  const formatted = formatDateInput(value);
  return formatted || null;
}

export function getAssessmentFrequencyReminder({
  latestAssessedAt,
  fallbackDate,
  referenceDate = todayTWDate(),
  intervalMonths = ASSESSMENT_FREQUENCY_MONTHS,
}: {
  latestAssessedAt: Date | string | null | undefined;
  fallbackDate: Date | string | null | undefined;
  referenceDate?: Date;
  intervalMonths?: number;
}) {
  const latestDate = normalizeDateString(latestAssessedAt);
  const fallback = normalizeDateString(fallbackDate);
  const baseDate =
    parseDateInput(latestDate || fallback || formatDateInput(referenceDate), '評估基準日') || startOfUtcDay(referenceDate);
  const dueDate = addMonths(baseDate, intervalMonths);
  const today = startOfUtcDay(referenceDate);
  const daysUntilDue = Math.ceil((dueDate.getTime() - today.getTime()) / 86_400_000);
  const isOverdue = daysUntilDue < 0;

  let statusLabel = `${daysUntilDue} 天後到期`;
  if (!latestDate) {
    statusLabel = isOverdue ? `尚未填寫，已逾期 ${Math.abs(daysUntilDue)} 天` : `尚未填寫，${daysUntilDue} 天後到期`;
  } else if (isOverdue) {
    statusLabel = `已逾期 ${Math.abs(daysUntilDue)} 天`;
  } else if (daysUntilDue === 0) {
    statusLabel = '今天到期';
  }

  return {
    latestAssessedAt: latestDate,
    nextDueDate: formatDateInput(dueDate),
    intervalMonths,
    intervalLabel: `每 ${intervalMonths} 個月更新一次`,
    isOverdue,
    statusLabel,
  };
}

export function buildAssessmentFrequencyReminders({
  elderId,
  elderName,
  intakeDate,
  createdAt,
  items,
  referenceDate = todayTWDate(),
}: {
  elderId: string;
  elderName: string;
  intakeDate: Date | string | null | undefined;
  createdAt: Date | string;
  items: AssessmentFrequencyInput[];
  referenceDate?: Date;
}): AssessmentFrequencyReminder[] {
  const fallbackDate = normalizeDateString(intakeDate) || formatDateInput(createdAt);

  return items
    .filter((item) => item.kind !== 'npiq')
    .flatMap((item) => {
      const reminder = getAssessmentFrequencyReminder({
        latestAssessedAt: item.latestAssessedAt,
        fallbackDate,
        referenceDate,
      });

      if (!reminder.isOverdue) return [];

      return [
        {
          id: `assessment-frequency-${elderId}-${item.kind}`,
          elderId,
          elderName,
          assessmentKind: item.kind,
          assessmentLabel: item.label,
          latestAssessedAt: reminder.latestAssessedAt,
          nextDueDate: reminder.nextDueDate,
          intervalMonths: reminder.intervalMonths,
          intervalLabel: reminder.intervalLabel,
          statusLabel: reminder.statusLabel,
          tone: 'red' as const,
        },
      ];
    })
    .sort((a, b) => a.nextDueDate.localeCompare(b.nextDueDate) || a.assessmentLabel.localeCompare(b.assessmentLabel));
}

export type GroupedAssessmentFrequencyReminder = {
  elderId: string;
  elderName: string;
  earliestDueDate: string;
  statusLabel: string;
  focusKind: AssessmentFrequencyKind;
  items: { assessmentKind: AssessmentFrequencyKind; assessmentLabel: string; nextDueDate: string }[];
};

// 同一位長者可能同時逾期多項評估,儀表板依長者收合成一張卡片,避免同一人洗版整欄。
export function groupAssessmentFrequencyReminders(
  reminders: AssessmentFrequencyReminder[]
): GroupedAssessmentFrequencyReminder[] {
  const groups = new Map<string, GroupedAssessmentFrequencyReminder>();
  // reminders 已依到期日升冪排序,故各組第一筆即為最早到期(最逾期)那項。
  for (const reminder of reminders) {
    const existing = groups.get(reminder.elderId);
    if (existing) {
      existing.items.push({
        assessmentKind: reminder.assessmentKind,
        assessmentLabel: reminder.assessmentLabel,
        nextDueDate: reminder.nextDueDate,
      });
      continue;
    }
    groups.set(reminder.elderId, {
      elderId: reminder.elderId,
      elderName: reminder.elderName,
      earliestDueDate: reminder.nextDueDate,
      statusLabel: reminder.statusLabel,
      focusKind: reminder.assessmentKind,
      items: [{
        assessmentKind: reminder.assessmentKind,
        assessmentLabel: reminder.assessmentLabel,
        nextDueDate: reminder.nextDueDate,
      }],
    });
  }
  return [...groups.values()];
}
