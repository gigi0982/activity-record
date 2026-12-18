import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { buildReminderKey, isValidReminderKey } from './reminder-dismissals';

describe('reminder dismissal keys', () => {
  it('stays stable for one reminder occurrence and changes with its source data', () => {
    const first = buildReminderKey('certificate', 'elder-1', '2026-07-20');
    assert.equal(first, buildReminderKey('certificate', 'elder-1', '2026-07-20'));
    assert.notEqual(first, buildReminderKey('certificate', 'elder-1', '2027-07-20'));
    assert.equal(isValidReminderKey(first), true);
    assert.equal(isValidReminderKey('certificate:elder-1'), false);
  });
});
