import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { parseAssessmentHistoryFormData, latestCdrLevel, latestSiteAssessment } from './elder-assessment-form';

function formDataFromEntries(entries: [string, string][]) {
  const formData = new FormData();
  entries.forEach(([key, value]) => formData.append(key, value));
  return formData;
}

function withoutGeneratedIds<T extends { id?: string }>(records: T[]) {
  return records.map((record) => {
    const { id, ...recordWithoutId } = record;
    void id;
    return recordWithoutId;
  });
}

function assertGeneratedIds(records: { id?: string }[]) {
  records.forEach((record) => assert.match(record.id ?? '', /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/));
}

describe('elder assessment history form parser', () => {
  it('parses and sorts CDR and site assessment history records', () => {
    const formData = formDataFromEntries([
      ['cdrAssessmentDate', '2026-04-01'],
      ['cdrAssessmentLevel', '1'],
      ['cdrAssessmentNote', '初評'],
      ['cdrAssessmentDate', '2026-05-01'],
      ['cdrAssessmentLevel', '2'],
      ['cdrAssessmentNote', '退化追蹤'],
      ['siteAssessmentDate', '2026-03-01'],
      ['siteAssessmentGrade', 'B'],
      ['siteAssessmentNote', '功能中等'],
      ['siteAssessmentDate', '2026-05-02'],
      ['siteAssessmentGrade', 'A'],
      ['siteAssessmentNote', '功能佳'],
    ]);

    const parsed = parseAssessmentHistoryFormData(formData);

    assertGeneratedIds(parsed.cdrAssessmentRecords);
    assertGeneratedIds(parsed.siteAssessmentRecords);
    assert.deepEqual(withoutGeneratedIds(parsed.cdrAssessmentRecords), [
      { assessedAt: '2026-05-01', level: '2', note: '退化追蹤' },
      { assessedAt: '2026-04-01', level: '1', note: '初評' },
    ]);
    assert.deepEqual(withoutGeneratedIds(parsed.siteAssessmentRecords), [
      { assessedAt: '2026-05-02', grade: 'A', note: '功能佳' },
      { assessedAt: '2026-03-01', grade: 'B', note: '功能中等' },
    ]);
    assert.equal(latestCdrLevel(parsed.cdrAssessmentRecords), '2');
    assert.equal(latestSiteAssessment(parsed.siteAssessmentRecords), 'A');
  });

  it('parses numeric ADL and IADL records and ignores blank rows', () => {
    const formData = formDataFromEntries([
      ['adlAssessmentDate', ''],
      ['adlAssessmentScore', ''],
      ['adlAssessmentNote', ''],
      ['adlAssessmentDate', '2026-05-03'],
      ['adlAssessmentScore', '85'],
      ['adlAssessmentNote', '可自理'],
      ['iadlAssessmentDate', '2026-05-04'],
      ['iadlAssessmentScore', '6'],
      ['iadlAssessmentNote', '需部分協助'],
    ]);

    const parsed = parseAssessmentHistoryFormData(formData);

    assertGeneratedIds(parsed.adlAssessmentRecords);
    assertGeneratedIds(parsed.iadlAssessmentRecords);
    assert.deepEqual(withoutGeneratedIds(parsed.adlAssessmentRecords), [
      { assessedAt: '2026-05-03', score: 85, note: '可自理' },
    ]);
    assert.deepEqual(withoutGeneratedIds(parsed.iadlAssessmentRecords), [
      { assessedAt: '2026-05-04', score: 6, note: '需部分協助' },
    ]);
  });

  it('requires date and value when any field in a row is filled', () => {
    assert.throws(
      () =>
        parseAssessmentHistoryFormData(
          formDataFromEntries([
            ['siteAssessmentDate', '2026-05-01'],
            ['siteAssessmentGrade', ''],
            ['siteAssessmentNote', '缺等級'],
          ])
        ),
      /據點評估 第 1 筆分級為必填/
    );

    assert.throws(
      () =>
        parseAssessmentHistoryFormData(
          formDataFromEntries([
            ['adlAssessmentDate', '2026-05-01'],
            ['adlAssessmentScore', '-1'],
            ['adlAssessmentNote', '錯誤分數'],
          ])
        ),
      /ADL 第 1 筆分數格式錯誤/
    );
  });
});
