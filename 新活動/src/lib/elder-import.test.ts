import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { parseElderSheets, resolveElderMatch } from './elder-import';

describe('elder import', () => {
  it('prefers the latest active roster sheet for the target site', () => {
    const parsed = parseElderSheets(
      [
        {
          sheet: '114年礁溪 (4服務中)',
          data: [
            ['序號', '個案編號', '個案姓名', '開案日期', '出生日期', 'CMS', 'CDR分數'],
            [1, 'J114', '舊名單長者', '114/01/02', '040/02/03', '2', '1'],
          ],
        },
        {
          sheet: '115年礁溪 (服務中)',
          data: [
            ['序號', '個案編號', '個案姓名', '開案日期', '出生日期', 'CMS', 'CDR分數'],
            [1, 'J115', '新名單長者', '115/01/02', '040/02/03', '3', '2'],
          ],
        },
      ],
      'jiaoxi'
    );

    assert.equal(parsed.sheetName, '115年礁溪 (服務中)');
    assert.equal(parsed.rows.length, 1);
    assert.equal(parsed.rows[0]?.caseNumber, 'J115');
    assert.equal(parsed.rows[0]?.name, '新名單長者');
  });

  it('treats slash placeholders as empty assessment values', () => {
    const parsed = parseElderSheets(
      [
        {
          sheet: '115年礁溪 (服務中)',
          data: [
            ['序號', '個案編號', '個案姓名', 'CMS', 'CDR分數'],
            [1, 'J001', '空白量表長者', '\\', '/'],
          ],
        },
      ],
      'jiaoxi'
    );

    assert.equal(parsed.rows[0]?.cmsLevel, null);
    assert.equal(parsed.rows[0]?.cdrLevel, null);
  });
});

describe('resolveElderMatch (同名長者防錯)', () => {
  const row = (over: Partial<{ name: string; caseNumber: string | null; birthDate: string | null }> = {}) => ({
    name: '王小明',
    caseNumber: null,
    birthDate: null,
    ...over,
  });

  it('matches uniquely by case number even if the name differs', () => {
    const result = resolveElderMatch(row({ caseNumber: '114B001', name: '打錯的名字' }), [
      { id: 'e1', name: '王小明', caseNumber: '114B001', birthDate: null },
      { id: 'e2', name: '王小明', caseNumber: '114B002', birthDate: null },
    ]);
    assert.deepEqual(result, { kind: 'update', elderId: 'e1', matchedBy: 'caseNumber' });
  });

  it('separates same-name elders by birth date', () => {
    const candidates = [
      { id: 'e1', name: '王小明', caseNumber: null, birthDate: '1940-03-02' },
      { id: 'e2', name: '王小明', caseNumber: null, birthDate: '1948-11-20' },
    ];
    assert.deepEqual(resolveElderMatch(row({ birthDate: '1948-11-20' }), candidates), {
      kind: 'update',
      elderId: 'e2',
      matchedBy: 'nameBirthDate',
    });
  });

  it('never silently picks the first of several same-name elders', () => {
    const result = resolveElderMatch(row(), [
      { id: 'e1', name: '王小明', caseNumber: null, birthDate: '1940-03-02' },
      { id: 'e2', name: '王小明', caseNumber: null, birthDate: '1948-11-20' },
    ]);
    assert.deepEqual(result, { kind: 'ambiguous', candidateIds: ['e1', 'e2'] });
  });

  it('updates when exactly one elder carries that name', () => {
    assert.deepEqual(resolveElderMatch(row(), [{ id: 'e1', name: '王小明', caseNumber: null, birthDate: null }]), {
      kind: 'update',
      elderId: 'e1',
      matchedBy: 'name',
    });
  });

  it('creates a new elder when the name is unknown', () => {
    assert.deepEqual(resolveElderMatch(row({ name: '新來的' }), [
      { id: 'e1', name: '王小明', caseNumber: null, birthDate: null },
    ]), { kind: 'create' });
  });

  it('creates rather than overwrites when a same-name elder has a different birth date', () => {
    assert.deepEqual(
      resolveElderMatch(row({ birthDate: '1955-01-01' }), [
        { id: 'e1', name: '王小明', caseNumber: null, birthDate: '1940-03-02' },
      ]),
      { kind: 'create' }
    );
  });
});
