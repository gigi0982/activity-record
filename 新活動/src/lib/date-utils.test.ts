import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { formatDateInput, parseDateInput } from './date-utils';

describe('date utils', () => {
  it('parses Gregorian date input', () => {
    const parsed = parseDateInput('2026-05-09', '日期');
    assert.equal(formatDateInput(parsed), '2026-05-09');
  });

  it('parses ROC date input', () => {
    const parsed = parseDateInput('115/05/09', '日期');
    assert.equal(formatDateInput(parsed), '2026-05-09');
  });

  it('parses compact ROC date input', () => {
    const parsed = parseDateInput('1150509', '日期');
    assert.equal(formatDateInput(parsed), '2026-05-09');
  });
});
