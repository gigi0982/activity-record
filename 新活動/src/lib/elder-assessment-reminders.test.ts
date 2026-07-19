import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  ASSESSMENT_FREQUENCY_MONTHS,
  buildAssessmentFrequencyReminders,
  getAssessmentFrequencyReminder,
} from './elder-assessment-reminders';

describe('elder assessment frequency reminders', () => {
  const referenceDate = new Date('2026-05-09T00:00:00.000Z');

  it('marks semiannual assessments overdue after six months', () => {
    const reminder = getAssessmentFrequencyReminder({
      latestAssessedAt: '2025-10-01',
      fallbackDate: '2025-01-01',
      referenceDate,
    });

    assert.equal(reminder.intervalMonths, ASSESSMENT_FREQUENCY_MONTHS);
    assert.equal(reminder.nextDueDate, '2026-04-01');
    assert.equal(reminder.isOverdue, true);
    assert.equal(reminder.statusLabel, '已逾期 38 天');
  });

  it('does not mark a fresh semiannual assessment overdue', () => {
    const reminder = getAssessmentFrequencyReminder({
      latestAssessedAt: '2026-02-01',
      fallbackDate: '2025-01-01',
      referenceDate,
    });

    assert.equal(reminder.nextDueDate, '2026-08-01');
    assert.equal(reminder.isOverdue, false);
    assert.equal(reminder.statusLabel, '84 天後到期');
  });

  it('uses intake or created date when an assessment has never been filled', () => {
    const reminder = getAssessmentFrequencyReminder({
      latestAssessedAt: null,
      fallbackDate: '2025-01-01',
      referenceDate,
    });

    assert.equal(reminder.nextDueDate, '2025-07-01');
    assert.equal(reminder.isOverdue, true);
    assert.equal(reminder.statusLabel, '尚未填寫，已逾期 312 天');
  });

  it('builds one reminder per overdue assessment item with assessment-center targets and excludes optional NPIQ', () => {
    const reminders = buildAssessmentFrequencyReminders({
      elderId: 'elder-1',
      elderName: '王小明',
      intakeDate: '2025-01-01',
      createdAt: '2025-01-01',
      referenceDate,
      items: [
        { kind: 'npiq', label: 'NPIQ', latestAssessedAt: null },
        { kind: 'cdr', label: 'CDR', latestAssessedAt: '2025-10-01' },
        { kind: 'satisfaction', label: '滿意度調查', latestAssessedAt: '2026-02-01' },
        { kind: 'site', label: '據點評估', latestAssessedAt: null },
      ],
    });

    assert.deepEqual(
      reminders.map((reminder) => ({
        id: reminder.id,
        assessmentLabel: reminder.assessmentLabel,
        nextDueDate: reminder.nextDueDate,
        statusLabel: reminder.statusLabel,
        tone: reminder.tone,
      })),
      [
        {
          id: 'assessment-frequency-elder-1-site',
          assessmentLabel: '據點評估',
          nextDueDate: '2025-07-01',
          statusLabel: '尚未填寫，已逾期 312 天',
          tone: 'red',
        },
        {
          id: 'assessment-frequency-elder-1-cdr',
          assessmentLabel: 'CDR',
          nextDueDate: '2026-04-01',
          statusLabel: '已逾期 38 天',
          tone: 'red',
        },
      ]
    );
  });
});
