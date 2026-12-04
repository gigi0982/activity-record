import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { inspectDraft, linesNotIn } from './draft-compare';

const row = (note: string, extra: object = {}) => ({ id: 'slot-0', recordId: 's1', surveyedAt: '2026-06-01', note, deleted: false, deleteReason: '', ...extra });
const draft = (base: unknown, state: unknown) => JSON.stringify({ base, state });

describe('inspectDraft', () => {
  it('資料沒變時接續草稿', () => {
    assert.deepEqual(inspectDraft(draft([row('原')], [row('改到一半')]), [row('原')]), { state: [row('改到一半')], rejected: false, unsaved: [] });
  });

  it('資料在別處變動時不套用，只列出使用者改過且目前看不到的內容', () => {
    const base = [row('原'), row('沒動的舊列')];
    const state = [row('改到一半'), row('沒動的舊列'), row('刪掉的', { deleted: true, deleteReason: '登錄錯誤' }), row('', { surveyedAt: '' })];
    const current = [row('別處改過')];
    assert.deepEqual(inspectDraft(draft(base, state), current), {
      state: current,
      rejected: true,
      unsaved: ['2026-06-01・改到一半', '（標記刪除）2026-06-01・刪掉的・登錄錯誤'],
    });
    assert.deepEqual(inspectDraft(draft(base, state), [row('改到一半')]).unsaved, ['（標記刪除）2026-06-01・刪掉的・登錄錯誤']);
    assert.deepEqual(inspectDraft(draft('3', '7'), '4').unsaved, ['7']);
  });

  it('舊版草稿一律不套用；內容和目前相同（只差識別碼）就沒有要提示的', () => {
    const legacy = JSON.stringify([row('原', { id: 'x', recordId: 'x' })]);
    assert.deepEqual(inspectDraft(legacy, [row('原')]).unsaved, []);
    assert.equal(inspectDraft(legacy, [row('原')]).rejected, true);
    assert.deepEqual(inspectDraft(legacy, [row('新')]).unsaved, ['2026-06-01・原']);
    assert.deepEqual(inspectDraft(JSON.stringify(''), '3').unsaved, []);
    assert.deepEqual(inspectDraft(draft('3', ''), '4').unsaved, ['（清空）'], '使用者清掉的欄位仍要提示');
    assert.deepEqual(inspectDraft('{壞掉', '3'), { state: '3', rejected: true, unsaved: [] });
  });

  it('重新填回並存檔的內容不再提示', () => {
    assert.deepEqual(linesNotIn(['2026-06-01・改到一半', '2026-06-01・改到一半', '9'], [row('改到一半')]), ['9']);
  });
});
