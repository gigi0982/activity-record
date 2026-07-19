import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { parseElderSheets } from './elder-import';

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
