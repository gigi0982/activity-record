import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  applyElderImport,
  elderImportData,
  parseElderSheets,
  parseElderWorkbook,
  planElderImport,
  reopenWarning,
  resolveElderMatch,
  reviewElderImport,
  type ElderImportRow,
  type ElderImportTarget,
} from './elder-import';

// 合成的最小清冊（一列假資料），用來走完整的 .xlsx 解析流程。
const TINY_ROSTER_XLSX =
  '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';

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

  it('reads a real .xlsx on the server (the browser reader needs DOMParser)', async () => {
    const bytes = Buffer.from(TINY_ROSTER_XLSX, 'base64');
    const parsed = await parseElderWorkbook(new File([bytes], 'roster.xlsx'), 'jiaoxi');

    assert.equal(parsed.sheetName, '115年礁溪 (服務中)');
    assert.deepEqual(parsed.rows.map((row) => [row.caseNumber, row.name, row.birthDate]), [['J001', '測試長者', '1951-02-03']]);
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

describe('elder import safety', () => {
  const header = ['個案編號', '個案姓名', '收案日期', '出生日期', '結案日期'];

  it('never imports a closed-case sheet, even when only its name matches the site', () => {
    const closed = { sheet: '115年礁溪 (結案)', data: [header, ['J001', '結案長者']] };
    const active = { sheet: '115年服務中', data: [header, ['J002', '在案長者']] };
    assert.equal(parseElderSheets([closed, active], 'jiaoxi').sheetName, '115年服務中');
    assert.throws(() => parseElderSheets([closed], 'jiaoxi'), /只找到結案分頁/);
    assert.equal(parseElderSheets([{ ...active, sheet: '未結案清冊' }], 'jiaoxi').sheetName, '未結案清冊');
  });

  it('blocks rows with unreadable dates instead of guessing or dropping them', () => {
    const { rows } = parseElderSheets([
      {
        sheet: '服務中',
        data: [
          header,
          ['J004', '無效民國數值', 1150230],
          ['J005', '無效值套日期格式', new Date(Date.UTC(5049, 2, 21))],
          ['J006', '結案日期打錯', null, null, '115/02/30'],
          ['J007', '合法民國數值', 1150228],
          ['J008', '合法日期序號', 46081],
          ['J009', '佔位符', 0, '無', '-'],
        ],
      },
    ]);
    assert.deepEqual(rows.map((row) => Boolean(row.rowError)), [true, true, true, false, false, false]);
    assert.match(rows[0]!.rowError!, /收案日期「1150230」/);
    assert.deepEqual(rows.slice(3).map((row) => row.intakeDate), ['2026-02-28', '2026-02-28', null]);
    // 被擋下的列不算新增過的長者，下一列同一人仍要新增。
    assert.deepEqual(planElderImport([rows[0]!, { ...rows[0]!, rowError: null }], []), [{ kind: 'invalid' }, { kind: 'create' }]);
  });
});

describe('closure reason cell', () => {
  it('treats placeholders as not filled, so the existing reason is kept', () => {
    const { rows } = parseElderSheets([
      { sheet: '服務中', data: [['個案姓名', '結案原因'], ['甲', '-'], ['乙', '無'], ['丙', 0], ['丁', '搬家']] },
    ]);
    assert.deepEqual(rows.map((row) => row.closureReason), [null, null, null, '搬家']);
  });
});

describe('reopenWarning', () => {
  const active = { isActive: true, closureDate: null, closureReason: null };
  const closed = { isActive: false, closureDate: new Date('2026-10-01T00:00:00.000Z'), closureReason: '搬家' };

  it('warns only when a row without a closure date would reopen a closed or deactivated elder', () => {
    assert.match(reopenWarning(closed, { intakeDate: null, closureDate: null })!, /已結案（結案日 2026-10-01，原因：搬家）.*移到個案備註/);
    assert.match(reopenWarning({ ...active, isActive: false }, { intakeDate: null, closureDate: null })!, /停用或刪除/);
    assert.equal(reopenWarning(closed, { intakeDate: null, closureDate: '2026-10-01' }), null);
    assert.equal(reopenWarning(active, { intakeDate: null, closureDate: null }), null);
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

  it('holds the row when the case number and the name point to different elders', () => {
    const result = resolveElderMatch(row({ caseNumber: '114B002' }), [
      { id: 'e1', name: '王小明', caseNumber: '114B001', birthDate: null },
      { id: 'e2', name: '李小華', caseNumber: '114B002', birthDate: null },
    ]);
    assert.deepEqual(result, { kind: 'ambiguous', candidateIds: ['e2', 'e1'] });
  });

  it('holds the row when the case number and name plus birth date point to different same-name elders', () => {
    const candidates = [
      { id: 'e1', name: '王小明', caseNumber: '114B001', birthDate: '1940-01-01' },
      { id: 'e2', name: '王小明', caseNumber: '114B002', birthDate: '1945-02-02' },
    ];
    assert.deepEqual(resolveElderMatch(row({ caseNumber: '114B001', birthDate: '1945-02-02' }), candidates), {
      kind: 'ambiguous',
      candidateIds: ['e1', 'e2'],
    });
    // 生日只是和誰都對不上（例如清冊在更正生日）時，仍以案號為準。
    assert.equal(resolveElderMatch(row({ caseNumber: '114B001', birthDate: '1950-05-05' }), candidates).kind, 'update');
    assert.equal(resolveElderMatch(row({ caseNumber: '114B001', birthDate: '1940-01-01' }), candidates).kind, 'update');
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

  it('does not overwrite a same-name elder whose case number conflicts', () => {
    assert.deepEqual(
      resolveElderMatch(row({ caseNumber: '115B999' }), [{ id: 'e1', name: '王小明', caseNumber: '114B001', birthDate: null }]),
      { kind: 'ambiguous', candidateIds: ['e1'] }
    );
  });

  it('plans the same outcome for preview and commit, including duplicate rows in one file', () => {
    const twins = [
      { id: 'e1', name: '王小明', caseNumber: null, birthDate: null },
      { id: 'e2', name: '王小明', caseNumber: null, birthDate: null },
    ];

    assert.deepEqual(planElderImport([row(), row({ name: '新來的' }), row({ name: '新來的' })], twins), [
      { kind: 'ambiguous', candidateIds: ['e1', 'e2'] },
      { kind: 'create' },
      { kind: 'update', elderId: 'new:1', matchedBy: 'name' },
    ]);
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

describe('匯入寫入規則（網頁與命令列共用）', () => {
  const importRow = (extra: Partial<ElderImportRow>): ElderImportRow => ({
    caseNumber: null, name: '同批長者', birthDate: null, intakeDate: null, closureDate: null, closureReason: null,
    cmsLevel: null, cdrLevel: null, caseSource: null, followUpHospital: null, dynamicInterests: [], staticInterests: [],
    notes: null, isActive: true, rowError: null, ...extra,
  });
  const store = () => {
    const saved = new Map<string, ElderImportTarget>();
    return {
      saved,
      create: async (name: string, data: ReturnType<typeof elderImportData>) => {
        const elder = { id: `id${saved.size}`, name, ...data };
        saved.set(elder.id, elder);
        return elder;
      },
      update: async (id: string, data: ReturnType<typeof elderImportData>) => {
        const elder = { ...saved.get(id)!, id, ...data };
        saved.set(id, elder);
        return elder;
      },
    };
  };

  it('同批先前列補上的案號與生日，用於比對後面的列', async () => {
    const memory = store();
    await applyElderImport(
      [
        importRow({ caseNumber: 'J010' }),
        importRow({ caseNumber: 'J010', birthDate: '1948-03-12' }),
        importRow({ birthDate: '1948-03-12', followUpHospital: '測試醫院' }),
      ],
      [],
      memory
    );
    const [only] = memory.saved.values();
    assert.equal(memory.saved.size, 1);
    assert.deepEqual([only!.caseNumber, only!.followUpHospital], ['J010', '測試醫院']);
  });

  it('返案時結案欄位整組清空，原紀錄移到備註', () => {
    const closed = {
      ...elderImportData(importRow({}), null), id: 'a', name: '同批長者', isActive: false, notes: '原本備註',
      closureDate: new Date('2026-09-01T00:00:00.000Z'), closureReason: '搬家', closureNotes: '家屬已回覆',
    };
    const data = elderImportData(importRow({ notes: '清冊備註' }), closed);
    assert.deepEqual([data.isActive, data.closureDate, data.closureReason, data.closureNotes], [true, null, null, null]);
    assert.match(data.notes!, /^原本備註\n\n返案前的結案紀錄：結案日 2026-09-01，原因：搬家，備註：家屬已回覆\n\n匯入補充：\n清冊備註$/);
    const stillClosed = elderImportData(importRow({ closureDate: '2026-10-05' }), closed);
    assert.deepEqual([stillClosed.closureReason, stillClosed.closureNotes, stillClosed.notes], ['搬家', '家屬已回覆', '原本備註']);
    assert.equal(stillClosed.serviceHistory, undefined);
    const returned = elderImportData(importRow({ intakeDate: '2026-11-01' }), { ...closed, intakeDate: new Date('2026-01-01T00:00:00.000Z') });
    assert.deepEqual(returned.serviceHistory, [
      { intakeDate: '2026-01-01', closureDate: '2026-09-01', closureReason: '搬家', closureNotes: '家屬已回覆' },
    ]);
  });

  it('有結案原因但沒有結案日期的列不寫入', () => {
    const { rows } = parseElderSheets([{ sheet: '服務中', data: [['個案姓名', '結案日期', '結案原因'], ['甲', null, '搬家'], ['乙', null, '無']] }]);
    assert.match(rows[0]!.rowError!, /沒有結案日期/);
    assert.equal(rows[1]!.rowError, null);
  });
});

describe('reviewElderImport：返案看套用前面各列之後的狀態', () => {
  const row = (caseNumber: string, extra: Partial<ElderImportRow> = {}): ElderImportRow => ({
    caseNumber, name: caseNumber, birthDate: null, intakeDate: null, closureDate: null, closureReason: null,
    cmsLevel: null, cdrLevel: null, caseSource: null, followUpHospital: null, dynamicInterests: [], staticInterests: [],
    notes: null, isActive: true, rowError: null, ...extra,
  });
  const active: ElderImportTarget = {
    id: 'e1', name: 'A', caseNumber: 'A', birthDate: null, intakeDate: null, closureDate: null, closureReason: null,
    closureNotes: null, cmsLevel: null, cdrLevel: null, caseSource: null, followUpHospital: null,
    dynamicInterests: [], staticInterests: [], notes: null, isActive: true,
  };
  const closing = { closureDate: '2026-11-25', closureReason: '搬家' };
  const rows = [row('A', closing), row('A', { followUpHospital: '醫院' }), row('B', closing), row('B'), row('A')];

  it('同一份清冊先結案、下一列沒有結案日期就要提醒（現有與本次新增的長者都一樣）', () => {
    const reopen = reviewElderImport(rows, [active]).map((item) => item.reopen);
    assert.deepEqual([reopen[0], reopen[2], reopen[4]], [null, null, null], '返案那一列之後已是在案，不重複提醒');
    for (const warning of [reopen[1], reopen[3]]) assert.match(warning ?? '', /前面的列後已結案（結案日 2026-11-25，原因：搬家）/);
  });

  it('不寫入返案列時，後面的列仍看到結案狀態', () => {
    const reopen = reviewElderImport(rows, [active], true).map((item) => Boolean(item.reopen));
    assert.deepEqual(reopen, [false, true, false, true, true]);
  });
});

describe('reopening must not create two active elders with one case number', () => {
  const closed = { id: 'closed', name: '王返案', caseNumber: 'A1', birthDate: '1940-01-01', isActive: false };
  const holder = { id: 'holder', name: '李在案', caseNumber: 'A1', birthDate: '1941-01-01', isActive: true };
  const row = { name: '王返案', caseNumber: null, birthDate: '1940-01-01' };

  it('holds the row and names the active holder', () => {
    const [resolution] = planElderImport([row], [closed, holder]);
    assert.equal(resolution.kind, 'ambiguous');
    assert.match(resolution.kind === 'ambiguous' ? resolution.reason! : '', /李在案.*A1/);
  });

  it('allows it when nobody else active uses the number, or the row closes the elder', () => {
    assert.equal(planElderImport([row], [closed, { ...holder, isActive: false }])[0].kind, 'update');
    assert.equal(planElderImport([{ ...row, closureDate: '2026-01-01' }], [closed, holder])[0].kind, 'update');
  });
});
