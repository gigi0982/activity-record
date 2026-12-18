import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { formatAuditMetadataPreview, normalizeAuditFilters } from './audit-view';

describe('audit view helpers', () => {
  it('normalizes audit filters against valid site ids and severities', () => {
    const filters = normalizeAuditFilters('sanxing', 'warning', new Set(['sanxing', 'luodong']));
    assert.deepEqual(filters, { siteId: 'sanxing', severity: 'warning' });

    const fallback = normalizeAuditFilters('invalid', 'bad', new Set(['sanxing']));
    assert.deepEqual(fallback, { siteId: '', severity: '' });
  });

  it('truncates large audit metadata previews', () => {
    const preview = formatAuditMetadataPreview({ a: 'x'.repeat(400) });
    assert.ok(preview.length <= 221);
    assert.ok(preview.endsWith('…'));
  });
});
