import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { buildPaginationHref, normalizePage, paginateItems } from './pagination';

describe('pagination', () => {
  it('normalizes invalid pages and preserves filters in links', () => {
    assert.equal(normalizePage('-2'), 1);
    assert.equal(normalizePage('2.5'), 1);
    assert.equal(normalizePage(['3', '4']), 3);
    assert.equal(
      buildPaginationHref('/dongguashan/activities', { month: '2026-07', q: '音樂' }, 2),
      '/dongguashan/activities?month=2026-07&q=%E9%9F%B3%E6%A8%82&page=2'
    );
  });

  it('shows ten items per page and clamps pages after filtering', () => {
    const values = Array.from({ length: 23 }, (_, index) => index + 1);
    assert.deepEqual(paginateItems(values, 2, 10), {
      items: [11, 12, 13, 14, 15, 16, 17, 18, 19, 20],
      page: 2,
      totalPages: 3,
    });
    assert.deepEqual(paginateItems(values.slice(0, 4), 3, 10), {
      items: [1, 2, 3, 4],
      page: 1,
      totalPages: 1,
    });
  });
});
