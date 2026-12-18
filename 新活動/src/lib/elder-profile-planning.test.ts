import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  buildElderProfileSummary,
  getAssessmentWorkflowSections,
  getElderMasterProfileSections,
} from './elder-profile-planning';

describe('elder profile planning', () => {
  it('separates master-profile fields from recurring assessment workflow fields', () => {
    const masterSections = getElderMasterProfileSections();
    const assessmentSections = getAssessmentWorkflowSections();

    assert.equal(masterSections.some((section) => section.id === 'basic-info'), true);
    assert.equal(masterSections.some((section) => section.id === 'fee-settings'), true);
    assert.equal(masterSections.some((section) => section.id === 'functional-assessment'), false);
    assert.equal(assessmentSections.some((section) => section.id === 'functional-scales'), true);
    assert.equal(assessmentSections.some((section) => section.fields.includes('ADL 分數')), true);
    assert.equal(assessmentSections.some((section) => section.fields.includes('LINE User ID')), false);
  });

  it('builds latest assessment summary from historical records', () => {
    const summary = buildElderProfileSummary({
      cdrLevel: '1',
      siteAssessment: 'B',
      diagnosisCertificateDates: ['2026-02-01', '2025-01-01'],
      careVisitRecords: [
        { visitedAt: '2026-01-03', note: '電話關懷' },
        { visitedAt: '2026-04-02', note: '到宅訪視' },
      ],
      satisfactionSurveys: [
        { surveyedAt: '2026-03-01', score: 4, note: '良好' },
        { surveyedAt: '2025-12-01', score: 2, note: '待改善' },
      ],
      caregiverBurdenScales: [
        { assessedAt: '2026-01-01', score: 18, note: '' },
        { assessedAt: '2026-05-01', score: 45, note: '壓力增加' },
      ],
    });

    assert.equal(summary.latestCdrLevel, '1');
    assert.equal(summary.latestSiteAssessment, 'B｜功能中等');
    assert.equal(summary.latestDiagnosisCertificateDate, '2026-02-01');
    assert.equal(summary.latestCareVisit?.date, '2026-04-02');
    assert.equal(summary.latestSatisfaction?.score, 4);
    assert.equal(summary.latestCaregiverBurden?.score, 45);
    assert.equal(summary.riskBadges.includes('照顧負荷中重度'), true);
  });

  it('adds follow-up risk badges for overdue or missing tracking data', () => {
    const summary = buildElderProfileSummary({
      cdrLevel: '2',
      siteAssessment: 'C',
      diagnosisCertificateDates: [],
      careVisitRecords: [],
      satisfactionSurveys: [],
      caregiverBurdenScales: [],
    });

    assert.deepEqual(summary.riskBadges, ['CDR 2+', '據點 C 級', '缺診斷書', '未填滿意度', '未填照顧者負荷']);
  });
});
