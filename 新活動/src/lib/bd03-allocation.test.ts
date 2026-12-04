import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  buildCsmsQueryUrl,
  isValidRocYearMonth,
  matchAllocationsToElders,
  BD03_BASELINE_YYYMM,
  bd03BaselinePrice,
  monthToRocYearMonth,
  parseBd03AllocationJson,
  resolveBd03Quota,
  rocYearMonthToLabel,
  rocYearMonthToRocLabel,
  summarizeLatestQuotaByElder,
  type Bd03AllocationRow,
} from './bd03-allocation';
import { calculateTransportChargeTotal } from './transport-billing';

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

  it('treats a blank price as missing but keeps an explicit zero', () => {
    const base = { name: '王小明', yyymm: 11507, ptype: '月結額度' };
    const result = parseBd03AllocationJson(
      JSON.stringify({ rows: [{ ...base, price: '' }, { ...base, price: '  ' }, { ...base, price: 0 }, { ...base, price: '0' }] })
    );
    assert.equal(result.ok, true);
    if (!result.ok) return;
    assert.deepEqual(result.rows.map((item) => item.price), [0, 0]);
    assert.equal(result.skipped, 2);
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
    { id: 'e1', name: '王小明', caseNumber: '114B02837', siteId: 'sanxing', isClosed: false },
    { id: 'e2', name: '陳小華', caseNumber: null, siteId: 'sanxing', isClosed: false },
    { id: 'e3', name: '林重複', caseNumber: null, siteId: 'sanxing', isClosed: false },
    { id: 'e4', name: '林重複', caseNumber: null, siteId: 'luodong', isClosed: false },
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

  const person = (id: string, name: string, caseNumber: string | null, isClosed = false) => ({
    id, name, caseNumber, siteId: 'sanxing', isClosed,
  });
  const outcome = (target: Bd03AllocationRow, list: ReturnType<typeof person>[]) => {
    const { matched, unmatched } = matchAllocationsToElders([target], list);
    return matched[0]?.elderId ?? unmatched[0].reason;
  };

  it('gives a closed case its own allocation instead of the namesake still in service', () => {
    const closed = person('a', '王同名', 'A001', true);
    const open = person('b', '王同名', 'B002');
    assert.equal(outcome(row('王同名', 'A001'), [closed, open]), 'a');
    assert.equal(outcome(row('王同名', 'C003'), [closed, open]), 'ambiguous');
    assert.equal(outcome(row('王同名', null), [closed, open]), 'ambiguous');
    assert.equal(outcome(row('王同名', 'A001'), [open]), 'caseMismatch');
  });

  it('prefers the one open record when a case number was re-registered', () => {
    const old = person('a', '王同名', 'A001', true);
    assert.equal(outcome(row('王同名', 'A001'), [old, person('b', '王同名', 'A001')]), 'b');
    assert.equal(outcome(row('王同名', 'A001'), [old, person('c', '王同名', 'A001', true)]), 'ambiguous');
  });

  it('holds the row when the case number and the name point to different elders', () => {
    const elders = [person('a', '王小明', 'A001'), person('b', '李小華', 'B002')];
    assert.equal(outcome(row('王小明', 'B002'), elders), 'caseNameConflict');
  });

  it('never writes to a closed elder on the name alone', () => {
    assert.equal(outcome(row('陳舊案', null), [person('a', '陳舊案', null, true)]), 'closedNameOnly');
  });

  it('still matches by name when the site uses its own case numbering', () => {
    assert.equal(outcome(row('林內部', '114B00303'), [person('a', '林內部', 'SMH112-274')]), 'a');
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
    isClosed: false,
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

describe('resolveBd03Quota (依服務月份取額度)', () => {
  // 10 月 115 元、11 月 230 元；匯入順序不影響結果
  const allocations = [
    { yyymm: 11511, price: 230 },
    { yyymm: 11510, price: 115 },
  ];

  it('bills each month with its own allocation (10 月兩趟 133、11 月兩趟 36)', () => {
    const october = resolveBd03Quota(allocations, monthToRocYearMonth('2026-10'), 230);
    const november = resolveBd03Quota(allocations, monthToRocYearMonth('2026-11'), 230);

    assert.equal(calculateTransportChargeTotal('general', october, 2), 133);
    assert.equal(calculateTransportChargeTotal('general', november, 2), 36);
  });

  it('sums quota types within the month and carries the latest month forward', () => {
    const rows = [{ yyymm: 11510, price: '100' }, { yyymm: 11510, price: 15 }];
    assert.equal(resolveBd03Quota(rows, 11512, 999), 115);
  });

  it('首次匯入前的月份用匯入前保存的額度，不用被覆寫的主檔', () => {
    const imported = { yyymm: 11512, price: 345 };
    const baseline = (master: number | null) => ({ yyymm: BD03_BASELINE_YYYMM, price: bd03BaselinePrice(master) });
    assert.equal(resolveBd03Quota([baseline(0), imported], 11511, 345), 0);
    assert.equal(resolveBd03Quota([baseline(null), imported], 11511, 345), null);
    assert.equal(resolveBd03Quota([baseline(null), imported], 11512, 345), 345);
  });

  it('falls back to the elder record when nothing was imported by that month', () => {
    assert.equal(resolveBd03Quota([], 11510, 4200), 4200);
    assert.equal(resolveBd03Quota([{ yyymm: 11511, price: 230 }], 11510, null), null);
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
