import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  mergeCaregiverBurdenHistory,
  normalizeCareVisitRecords,
  recordContent,
  shouldWriteRecord,
} from './elder-care';

const manual = (assessedAt: string, score: number) => ({ assessedAt, score, note: '' });

describe('mergeCaregiverBurdenHistory', () => {
  it('shows an online-only submission (the case the assessment page used to drop)', () => {
    const history = mergeCaregiverBurdenHistory([], [{ submittedAt: new Date('2026-11-20T02:00:00Z'), totalScore: 44 }]);
    assert.deepEqual(history, [{ assessedAt: '2026-11-20', score: 44, note: '', source: 'online' }]);
  });

  it('uses the Taiwan calendar day for an online submission', () => {
    // UTC 17:30 已是台灣隔天 01:30
    const [entry] = mergeCaregiverBurdenHistory([], [{ submittedAt: new Date('2026-11-20T17:30:00Z'), totalScore: 30 }]);
    assert.equal(entry.assessedAt, '2026-11-21');
  });

  it('orders manual and online records newest first and keeps the source', () => {
    const history = mergeCaregiverBurdenHistory(
      [manual('2026-10-01', 20), manual('2026-11-25', 50)],
      [{ submittedAt: new Date('2026-11-10T01:00:00Z'), totalScore: 44 }]
    );
    assert.deepEqual(
      history.map((entry) => [entry.assessedAt, entry.score, entry.source]),
      [
        ['2026-11-25', 50, 'manual'],
        ['2026-11-10', 44, 'online'],
        ['2026-10-01', 20, 'manual'],
      ]
    );
  });

  it('puts the online submission first when both happen on the same day', () => {
    const history = mergeCaregiverBurdenHistory(
      [manual('2026-11-10', 20)],
      [{ submittedAt: new Date('2026-11-10T05:00:00Z'), totalScore: 44 }]
    );
    assert.equal(history[0].source, 'online');
    assert.equal(history[0].score, 44);
  });

  it('ignores links that were never submitted or have no score', () => {
    const history = mergeCaregiverBurdenHistory(
      [],
      [
        { submittedAt: null, totalScore: null },
        { submittedAt: new Date('2026-11-10T01:00:00Z'), totalScore: null },
        { submittedAt: null, totalScore: 10 },
      ]
    );
    assert.deepEqual(history, []);
  });
});

describe('紀錄識別', () => {
  it('沒有 id 或 id 重複的舊紀錄補上固定且不重複的 id，含不含已刪除紀錄都一樣', () => {
    const stored = [
      { visitedAt: '2026-06-01', note: 'A' },
      { id: 'x', visitedAt: '2026-06-02', note: 'B' },
      { id: 'x', visitedAt: '2026-06-03', note: 'C' },
      { id: 'legacy-0', visitedAt: '2026-06-04', note: 'D', deletedAt: '2026-07-01T00:00:00Z' },
    ];
    const ids = (includeDeleted: boolean) =>
      Object.fromEntries(normalizeCareVisitRecords(stored, { includeDeleted }).map((record) => [record.note, record.id]));
    assert.deepEqual(ids(true), { A: 'legacy-0~', B: 'x', C: 'legacy-2', D: 'legacy-0' });
    assert.deepEqual(ids(false), { A: 'legacy-0~', B: 'x', C: 'legacy-2' });
  });

  it('舊畫面沒改過的列不寫入；兩邊都改同一筆才請使用者核對', () => {
    const opened = recordContent('2026-11-01', '', '未接聽', false);
    const corrected = recordContent('2026-11-01', '', '已聯絡家屬', false);
    const mine = recordContent('2026-11-01', '', '乙的更正', false);
    const removed = recordContent('2026-11-01', '', '未接聽', true);
    const write = (submitted: string, current: string | null, deleted = false, from = opened) =>
      shouldWriteRecord('第 1 筆', { opened: from, submitted, next: submitted }, current === null ? null : { content: current, deleted });

    assert.equal(write(opened, corrected), false, '沒改過：保留別人的更正');
    assert.equal(write(opened, removed, true), false, '沒改過：不帶回已刪紀錄');
    assert.equal(write(mine, opened), true);
    assert.equal(write(corrected, corrected), false, '內容已經一樣');
    assert.equal(write(removed, removed, true), false, '兩人都刪同一筆');
    assert.equal(write(mine, null, false, ''), true, '新增的列');
    assert.throws(() => write(mine, corrected), /第 1 筆在你開啟畫面後已被其他人修改或刪除.*重新整理/);
    assert.throws(() => write(mine, removed, true), /修改或刪除/);
    assert.throws(() => write(mine, removed, true, removed), /修改或刪除/, '已刪除的紀錄不能由表單改寫');
    assert.equal(recordContent('2026-11-01', 80, ' 一\r\n二 ', false), recordContent('2026-11-01', '80', '一\n二', false));
  });
});
