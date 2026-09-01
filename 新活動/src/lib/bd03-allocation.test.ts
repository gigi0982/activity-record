import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  buildCsmsQueryUrl,
  isValidRocYearMonth,
  matchAllocationsToElders,
  parseBd03AllocationJson,
  rocYearMonthToLabel,
  rocYearMonthToRocLabel,
  summarizeLatestQuotaByElder,
  type Bd03AllocationRow,
} from './bd03-allocation';

const sampleJson = JSON.stringify({
  total: 2,
  rows: [
    {
      id: 123,
      caseno: '114B02837',
      caseStatusCh: '開案服務中',
      name: '羅林美惠',
      idno: 'G201005151',
      yyymm: 11507,
      ptype: '照顧及專業服務-月結額度',
      price: 5290,
    },
    {
      id: 124,
      caseno: '114B02838',
      caseStatusCh: '開案服務中',
      name: '王小明',
      idno: 'A123456789',
      yyymm: 11507,
      ptype: '交通接送-月結額度',
      price: 1840,
    },
  ],
});

describe('roc year-month conversion', () => {
  it('converts 民國年月 to western label', () => {
    assert.equal(rocYearMonthToLabel(11507), '2026-07');
    assert.equal(rocYearMonthToLabel(11412), '2025-12');
  });

  it('formats 民國 label for cross-checking the government screen', () => {
    assert.equal(rocYearMonthToRocLabel(11507), '115年07月');
  });

  it('rejects malformed year-month values', () => {
    assert.equal(isValidRocYearMonth(11513), false, 'month 13 is invalid');
    assert.equal(isValidRocYearMonth(11500), false, 'month 0 is invalid');
    assert.equal(isValidRocYearMonth('11507'), false, 'string is invalid');
    assert.equal(isValidRocYearMonth(11507), true);
  });
});

describe('parseBd03AllocationJson', () => {
  it('parses filterQp110 rows', () => {
    const result = parseBd03AllocationJson(sampleJson);
    assert.equal(result.ok, true);
    if (!result.ok) return;
    assert.equal(result.rows.length, 2);
    assert.deepEqual(result.rows[0], {
      caseNo: '114B02837',
      name: '羅林美惠',
      yyymm: 11507,
      periodLabel: '2026-07',
      ptype: '照顧及專業服務-月結額度',
      price: 5290,
      caseStatus: '開案服務中',
    });
  });

  it('never carries the national id (idno) into parsed rows', () => {
    const result = parseBd03AllocationJson(sampleJson);
    assert.equal(result.ok, true);
    if (!result.ok) return;
    assert.equal(JSON.stringify(result.rows).includes('G201005151'), false);
  });

  it('accepts a bare array and alternative row keys', () => {
    const bare = parseBd03AllocationJson(
      JSON.stringify([{ name: '陳小華', yyymm: 11506, ptype: '交通接送-月結額度', price: 1000 }])
    );
    assert.equal(bare.ok, true);

    const listKey = parseBd03AllocationJson(
      JSON.stringify({ list: [{ name: '陳小華', yyymm: 11506, ptype: '交通接送-月結額度', price: 1000 }] })
    );
    assert.equal(listKey.ok, true);
  });

  it('skips rows missing required fields and reports the count', () => {
    const result = parseBd03AllocationJson(
      JSON.stringify({
        rows: [
          { name: '王小明', yyymm: 11507, ptype: '交通接送-月結額度', price: 1840 },
          { name: '缺月份', ptype: '交通接送-月結額度', price: 100 },
          { name: '缺金額', yyymm: 11507, ptype: '交通接送-月結額度' },
        ],
      })
    );
    assert.equal(result.ok, true);
    if (!result.ok) return;
    assert.equal(result.rows.length, 1);
    assert.equal(result.skipped, 2);
  });

  it('parses prices given as comma-formatted strings', () => {
    const result = parseBd03AllocationJson(
      JSON.stringify({ rows: [{ name: '王小明', yyymm: 11507, ptype: '月結額度', price: '5,290' }] })
    );
    assert.equal(result.ok, true);
    if (!result.ok) return;
    assert.equal(result.rows[0].price, 5290);
  });

  it('returns a readable error for malformed input', () => {
    assert.deepEqual(parseBd03AllocationJson('   '), {
      ok: false,
      error: '請先貼上 filterQp110 回傳的 JSON 資料。',
    });
    assert.equal(parseBd03AllocationJson('{not json').ok, false);
    assert.equal(parseBd03AllocationJson(JSON.stringify({ foo: 'bar' })).ok, false);
    assert.equal(parseBd03AllocationJson(JSON.stringify({ rows: [] })).ok, false);
  });
});

describe('matchAllocationsToElders', () => {
  const row = (name: string, caseNo: string | null): Bd03AllocationRow => ({
    caseNo,
    name,
    yyymm: 11507,
    periodLabel: '2026-07',
    ptype: '照顧及專業服務-月結額度',
    price: 5290,
    caseStatus: '開案服務中',
  });

  const elders = [
    { id: 'e1', name: '王小明', caseNumber: '114B02837', siteId: 'sanxing' },
    { id: 'e2', name: '陳小華', caseNumber: null, siteId: 'sanxing' },
    { id: 'e3', name: '林重複', caseNumber: null, siteId: 'sanxing' },
    { id: 'e4', name: '林重複', caseNumber: null, siteId: 'luodong' },
  ];

  it('prefers case number over name', () => {
    const { matched } = matchAllocationsToElders([row('打錯的名字', '114B02837')], elders);
    assert.equal(matched.length, 1);
    assert.equal(matched[0].elderId, 'e1');
    assert.equal(matched[0].matchedBy, 'caseNumber');
  });

  it('falls back to a unique name match', () => {
    const { matched } = matchAllocationsToElders([row('陳小華', null)], elders);
    assert.equal(matched[0].elderId, 'e2');
    assert.equal(matched[0].matchedBy, 'name');
  });

  it('flags duplicate names as ambiguous instead of guessing', () => {
    const { matched, unmatched } = matchAllocationsToElders([row('林重複', null)], elders);
    assert.equal(matched.length, 0);
    assert.equal(unmatched[0].reason, 'ambiguous');
    assert.deepEqual(unmatched[0].candidateNames, ['林重複', '林重複']);
  });

  it('reports names with no elder record', () => {
    const { unmatched } = matchAllocationsToElders([row('查無此人', null)], elders);
    assert.equal(unmatched[0].reason, 'notFound');
  });
});

describe('summarizeLatestQuotaByElder', () => {
  const matched = (elderId: string, yyymm: number, price: number) => ({
    caseNo: null,
    name: '王小明',
    yyymm,
    periodLabel: '',
    ptype: '月結額度',
    price,
    caseStatus: null,
    elderId,
    elderName: '王小明',
    siteId: 'sanxing',
    matchedBy: 'name' as const,
  });

  it('sums multiple quota types within the newest month', () => {
    const latest = summarizeLatestQuotaByElder([
      matched('e1', 11507, 5290),
      matched('e1', 11507, 1840),
      matched('e1', 11506, 9999),
    ]);
    assert.deepEqual(latest.get('e1'), { yyymm: 11507, total: 7130 });
  });

  it('keeps the newest month when rows arrive out of order', () => {
    const latest = summarizeLatestQuotaByElder([matched('e1', 11506, 100), matched('e1', 11507, 200)]);
    assert.deepEqual(latest.get('e1'), { yyymm: 11507, total: 200 });
  });
});

describe('buildCsmsQueryUrl', () => {
  it('encodes the elder name into the CSMS query link', () => {
    assert.equal(
      buildCsmsQueryUrl('王小明'),
      'https://csms.mohw.gov.tw/lcms/qp/listQp110?name=%E7%8E%8B%E5%B0%8F%E6%98%8E'
    );
  });
});
