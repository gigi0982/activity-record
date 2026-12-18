import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  canonCertificate,
  canonNpiq,
  planHistorySync,
  type NpiqValue,
  type StoredHistoryRow,
  type SubmittedHistoryRow,
} from './elder-history-sync';

const npiq = (date: string, score: number, notes = ''): NpiqValue => ({ date, score, notes });
const stored = (id: string, value: NpiqValue): StoredHistoryRow<NpiqValue> => ({ id, value });
const plan = (submitted: SubmittedHistoryRow<NpiqValue>[], current: StoredHistoryRow<NpiqValue>[]) =>
  planHistorySync(submitted, current, canonNpiq);

describe('planHistorySync (NPI)', () => {
  const mine = npiq('2026-09-01', 5);
  const colleague = npiq('2026-11-20', 8);

  it('keeps a colleague\'s new record when the stale form never saw it', () => {
    // 乙的舊畫面只有 mine；資料庫已經多了甲剛新增的 colleague
    const result = plan(
      [{ rowId: 'a', base: canonNpiq(mine), remove: false, value: mine }],
      [stored('a', mine), stored('b', colleague)]
    );
    assert.deepEqual(result, { creates: [], updates: [], deletes: [], conflicts: [] });
  });

  it('adds new rows, and updates a row the user edited from the version they saw', () => {
    const edited = npiq('2026-09-01', 6);
    const result = plan(
      [
        { rowId: 'a', base: canonNpiq(mine), remove: false, value: edited },
        { rowId: '', base: '', remove: false, value: npiq('2026-12-01', 3) },
      ],
      [stored('a', mine)]
    );
    assert.deepEqual(result.updates, [{ id: 'a', value: edited }]);
    assert.deepEqual(result.creates, [npiq('2026-12-01', 3)]);
    assert.deepEqual(result.conflicts, []);
  });

  it('reports a conflict instead of overwriting a row someone else already changed', () => {
    const theirs = npiq('2026-09-01', 9);
    const result = plan([{ rowId: 'a', base: canonNpiq(mine), remove: false, value: npiq('2026-09-01', 6) }], [stored('a', theirs)]);
    assert.deepEqual(result.conflicts, [{ rowId: 'a', reason: 'modified' }]);
    assert.deepEqual(result.updates, []);
  });

  it('reports a conflict when the row being edited was deleted by someone else', () => {
    const result = plan([{ rowId: 'a', base: canonNpiq(mine), remove: false, value: npiq('2026-09-01', 6) }], []);
    assert.deepEqual(result.conflicts, [{ rowId: 'a', reason: 'missing' }]);
  });

  it('deletes only rows explicitly removed, and only if unchanged since the user saw them', () => {
    const ok = plan([{ rowId: 'a', base: canonNpiq(mine), remove: true, value: null }], [stored('a', mine), stored('b', colleague)]);
    assert.deepEqual(ok.deletes, ['a']);

    const changed = plan([{ rowId: 'a', base: canonNpiq(mine), remove: true, value: null }], [stored('a', npiq('2026-09-01', 9))]);
    assert.deepEqual(changed.deletes, []);
    assert.deepEqual(changed.conflicts, [{ rowId: 'a', reason: 'modified' }]);
  });

  it('ignores removing something that is already gone, and blank placeholder rows', () => {
    const result = plan(
      [
        { rowId: 'gone', base: canonNpiq(mine), remove: true, value: null },
        { rowId: '', base: '', remove: true, value: null },
      ],
      []
    );
    assert.deepEqual(result, { creates: [], updates: [], deletes: [], conflicts: [] });
  });

  it('does not touch a row the user never edited, even if someone else changed or deleted it meanwhile', () => {
    const stale = [{ rowId: 'a', base: canonNpiq(mine), remove: false, value: mine }];
    assert.deepEqual(plan(stale, [stored('a', npiq('2026-09-01', 9))]), { creates: [], updates: [], deletes: [], conflicts: [] });
    assert.deepEqual(plan(stale, []), { creates: [], updates: [], deletes: [], conflicts: [] });
  });

  it('treats resubmitting content the database already has as a no-op, even with an old base', () => {
    const result = plan([{ rowId: 'a', base: 'older-version', remove: false, value: mine }], [stored('a', mine)]);
    assert.deepEqual(result, { creates: [], updates: [], deletes: [], conflicts: [] });
  });

  it('normalises score and empty notes when comparing', () => {
    assert.equal(canonNpiq({ date: '2026-01-01', score: '7' as unknown as number, notes: undefined as unknown as string }), canonNpiq(npiq('2026-01-01', 7)));
    assert.notEqual(canonCertificate({ date: '2026-01-01', notes: 'a' }), canonCertificate({ date: '2026-01-02', notes: 'a' }));
  });
});
