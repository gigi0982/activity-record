import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createClientRecordId } from './client-id';

describe('createClientRecordId', () => {
  it('uses crypto.randomUUID when available', () => {
    const id = createClientRecordId({
      randomUUID: () => 'uuid-from-browser',
    });

    assert.equal(id, 'uuid-from-browser');
  });

  it('falls back when crypto.randomUUID is unavailable', () => {
    const id = createClientRecordId({}, {
      random: () => 0.123456789,
      now: () => 1_777_777_777_777,
    });

    assert.match(id, /^client-1777777777777-[a-z0-9]+$/);
  });

  it('falls back when crypto.randomUUID throws in an older browser', () => {
    const id = createClientRecordId(
      {
        randomUUID: () => {
          throw new Error('randomUUID unavailable');
        },
      },
      {
        random: () => 0.987654321,
        now: () => 1_777_777_777_888,
      }
    );

    assert.match(id, /^client-1777777777888-[a-z0-9]+$/);
  });
});
