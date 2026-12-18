import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { parseAssessmentHistoryFormData, latestCdrLevel, latestSiteAssessment, masterScoreAfterSave } from './elder-assessment-form';
import { recordContent } from './elder-care';
import { assessmentDateKey, normalizeAdlAssessmentRecords, normalizeCdrAssessmentRecords } from './elder-assessment';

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

  it('舊畫面送回沒改過的列時，保留別人的刪除與更正', () => {
    const deleted = { id: 'a', assessedAt: '2026-05-01', score: 80, note: '誤登', deletedAt: '2026-07-01T00:00:00Z', deleteReason: '登錄錯誤' };
    const corrected = { id: 'b', assessedAt: '2026-05-02', score: 90, note: '更正後' };
    const rows: [string, string, string, string][] = [
      ['a', '2026-05-01', '80', '誤登'],
      ['b', '2026-05-02', '70', '更正前'],
    ];
    const entries = rows.flatMap(([id, date, score, note]): [string, string][] => [
      ['adlAssessmentId', id],
      ['adlAssessmentBase', recordContent(date, score, note, false)],
      ['adlAssessmentDate', date],
      ['adlAssessmentScore', score],
      ['adlAssessmentNote', note],
    ]);
    const existing = { adlAssessmentRecords: [deleted, corrected] };

    assert.deepEqual(parseAssessmentHistoryFormData(formDataFromEntries(entries), existing).adlAssessmentRecords, [corrected, deleted]);
    entries[entries.length - 1] = ['adlAssessmentNote', '我也改了'];
    assert.throws(() => parseAssessmentHistoryFormData(formDataFromEntries(entries), existing), /ADL 第 2 筆.*修改或刪除/);
  });

  it('清空既有紀錄的備註會存成空白', () => {
    const entries: [string, string][] = [
      ['adlAssessmentId', 'a'],
      ['adlAssessmentBase', recordContent('2026-05-01', '80', '打錯', false)],
      ['adlAssessmentDate', '2026-05-01'],
      ['adlAssessmentScore', '80'],
      ['adlAssessmentNote', ''],
      ['cdrAssessmentId', 'c'],
      ['cdrAssessmentBase', recordContent('2026-05-01', '1', '打錯', false)],
      ['cdrAssessmentDate', '2026-05-01'],
      ['cdrAssessmentLevel', '1'],
      ['cdrAssessmentNote', ''],
    ];
    const parsed = parseAssessmentHistoryFormData(formDataFromEntries(entries), {
      adlAssessmentRecords: [{ id: 'a', assessedAt: '2026-05-01', score: 80, note: '打錯' }],
      cdrAssessmentRecords: [{ id: 'c', assessedAt: '2026-05-01', level: '1', note: '打錯' }],
    });
    assert.equal(parsed.adlAssessmentRecords[0].note, '');
    assert.equal(parsed.cdrAssessmentRecords[0].note, '');
  });

  it('清空既有紀錄的必填欄位會擋下來，不會默默沿用舊值', () => {
    const row = (date: string, score: string, note: string): [string, string][] => [
      ['adlAssessmentId', 'a'],
      ['adlAssessmentBase', recordContent('2026-05-01', '80', '原備註', false)],
      ['adlAssessmentDate', date],
      ['adlAssessmentScore', score],
      ['adlAssessmentNote', note],
    ];
    const existing = { adlAssessmentRecords: [{ id: 'a', assessedAt: '2026-05-01', score: 80, note: '原備註' }] };
    assert.throws(() => parseAssessmentHistoryFormData(formDataFromEntries(row('', '80', '原備註')), existing), /日期為必填/);
    assert.throws(() => parseAssessmentHistoryFormData(formDataFromEntries(row('2026-05-01', '', '原備註')), existing), /分數為必填/);
    assert.throws(() => parseAssessmentHistoryFormData(formDataFromEntries(row('', '', '')), existing), /日期為必填/);
  });

  it('日期框顯示不出的舊格式日期，沒改就保留原值', () => {
    const existing = { cdrAssessmentRecords: [{ id: 'c', assessedAt: '115/5/1', level: '1', note: '' }] };
    const parsed = parseAssessmentHistoryFormData(
      formDataFromEntries([
        ['cdrAssessmentId', 'c'],
        ['cdrAssessmentBase', recordContent('115/5/1', '1', '', false)],
        ['cdrAssessmentDate', ''],
        ['cdrAssessmentLevel', '1'],
        ['cdrAssessmentNote', ''],
      ]),
      existing
    );
    assert.deepEqual(parsed.cdrAssessmentRecords, existing.cdrAssessmentRecords);
  });

  it('舊格式日期的紀錄可以更正備註或刪除，但改成另一個壞日期仍擋下', () => {
    const existing = { adlAssessmentRecords: [{ id: 'a', assessedAt: '2026/05/01', score: 80, note: '' }] };
    const row = (date: string, note: string, deleted: string): [string, string][] => [
      ['adlAssessmentId', 'a'],
      ['adlAssessmentBase', recordContent('2026/05/01', '80', '', false)],
      ['adlAssessmentDate', date],
      ['adlAssessmentScore', '80'],
      ['adlAssessmentNote', note],
      ['adlAssessmentDeleted', deleted],
      ['adlAssessmentDeleteReason', deleted ? '誤登' : ''],
    ];
    // 日期框顯示不出舊格式，送回的是空字串。
    const [corrected] = parseAssessmentHistoryFormData(formDataFromEntries(row('', '補記', '')), existing).adlAssessmentRecords;
    assert.deepEqual([corrected.assessedAt, corrected.note], ['2026/05/01', '補記']);
    assert.equal(parseAssessmentHistoryFormData(formDataFromEntries(row('', '', '1')), existing).adlAssessmentRecords[0].deleteReason, '誤登');
    assert.throws(() => parseAssessmentHistoryFormData(formDataFromEntries(row('2026/06/01', '', '')), existing), /日期格式錯誤/);
  });

  it('沒有 id 的早期紀錄讀出固定 id，修改時改到原紀錄', () => {
    const [legacy] = normalizeAdlAssessmentRecords([{ assessedAt: '2026-05-01', score: 80, note: '' }], { includeDeleted: true });
    assert.equal(legacy.id, 'legacy-0');
    const parsed = parseAssessmentHistoryFormData(
      formDataFromEntries([
        ['adlAssessmentId', 'legacy-0'],
        ['adlAssessmentBase', recordContent('2026-05-01', '80', '', false)],
        ['adlAssessmentDate', '2026-05-01'],
        ['adlAssessmentScore', '85'],
        ['adlAssessmentNote', ''],
      ]),
      { adlAssessmentRecords: [legacy] }
    );
    assert.deepEqual(parsed.adlAssessmentRecords.map((record) => record.score), [85]);
  });

  it('刪光有效量表時清掉它帶上主檔的分數，其他舊主檔值保留', () => {
    assert.equal(masterScoreAfterSave('2', '2', null), null);
    assert.equal(masterScoreAfterSave('2', '2', '1'), '1');
    assert.equal(masterScoreAfterSave('1', null, null), '1', '從沒建立歷程');
    assert.equal(masterScoreAfterSave('3', '2', null), '3', '主檔另有不同值');
    assert.equal(masterScoreAfterSave(null, null, null), null);
  });
});

describe('哪一筆是最新的評估', () => {
  const cdr = (rows: [string, string, string, string][]) =>
    formDataFromEntries(
      rows.flatMap(([id, date, level, note]) => [
        ['cdrAssessmentId', id],
        ['cdrAssessmentBase', ''],
        ['cdrAssessmentDate', date],
        ['cdrAssessmentLevel', level],
        ['cdrAssessmentNote', note],
      ] as [string, string][])
    );

  it('舊格式日期不會因字串排序蓋過較新的紀錄', () => {
    const records = normalizeCdrAssessmentRecords([
      { id: 'old', assessedAt: '2026/05/01', level: '1', note: '' },
      { id: 'roc', assessedAt: '115.06.01', level: '0.5', note: '' },
      { id: 'new', assessedAt: '2026-12-01', level: '2', note: '' },
      { id: 'unreadable', assessedAt: '未註明', level: '3', note: '' },
    ]);
    assert.deepEqual(records.map((record) => record.id), ['new', 'roc', 'old', 'unreadable']);
  });

  it('同一天的舊紀錄只改備註不換位置，新增的排在同日最前', () => {
    const existing = normalizeCdrAssessmentRecords([
      { id: 'a', assessedAt: '2026-05-01', level: '2', note: '' },
      { id: 'b', assessedAt: '2026-05-01', level: '1', note: '' },
    ]);
    const edit = cdr([['b', '2026-05-01', '1', '補記']]);
    edit.set('cdrAssessmentBase', recordContent('2026-05-01', '1', '', false));
    const edited = parseAssessmentHistoryFormData(edit, { cdrAssessmentRecords: existing });
    assert.deepEqual(edited.cdrAssessmentRecords.map((record) => record.id), ['a', 'b']);
    assert.equal(latestCdrLevel(edited.cdrAssessmentRecords), '2');

    const added = parseAssessmentHistoryFormData(cdr([['c', '2026-05-01', '3', '']]), { cdrAssessmentRecords: existing });
    assert.deepEqual(added.cdrAssessmentRecords.map((record) => record.id), ['c', 'a', 'b']);
  });
});

describe('assessmentDateKey', () => {
  it('不存在的日期排最舊', () => {
    assert.equal(assessmentDateKey('115/13/01'), '');
    assert.equal(assessmentDateKey('2026-02-30'), '');
    assert.equal(assessmentDateKey('115/12/311'), '');
    assert.equal(assessmentDateKey('2026-12-01 上午'), '2026-12-01');
    assert.equal(assessmentDateKey('115.02.28'), '2026-02-28');
  });
});
