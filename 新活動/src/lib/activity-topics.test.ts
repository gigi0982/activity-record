import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  buildActivityTopicOptions,
  getActivityTopicSyncPaths,
  normalizeActivityTopicCategory,
  normalizeActivityTopicName,
} from './activity-topics';

describe('activity topic helpers', () => {
  it('normalizes user-entered topic names', () => {
    assert.equal(normalizeActivityTopicName('  懷舊   回憶治療  '), '懷舊 回憶治療');
    assert.equal(normalizeActivityTopicName(''), '');
    assert.equal(normalizeActivityTopicName(null), '');
  });

  it('normalizes optional categories to null when blank', () => {
    assert.equal(normalizeActivityTopicCategory('  認知功能  '), '認知功能');
    assert.equal(normalizeActivityTopicCategory('   '), null);
  });

  it('builds sorted active dropdown options from topic rows', () => {
    assert.deepEqual(
      buildActivityTopicOptions([
        { name: ' 園藝療法 ' },
        { name: '認知促進' },
        { name: '園藝療法' },
        { name: '已刪除主題', isActive: false },
        { name: '' },
      ]),
      ['園藝療法', '認知促進']
    );
  });

  it('returns all pages that must refresh after topic changes', () => {
    assert.deepEqual(getActivityTopicSyncPaths('daycare'), [
      '/daycare/topics',
      '/daycare/activities/new',
      '/daycare/schedule',
    ]);
  });
});
