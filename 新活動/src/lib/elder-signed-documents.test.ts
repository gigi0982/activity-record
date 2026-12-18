import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  ATTACHMENT_PDF2_DOCUMENT_TYPE,
  hasSignedDocumentForYear,
  latestSignedDocumentRecord,
  PORTRAIT_CONSENT_DOCUMENT_TYPE,
  REQUIRED_SIGNED_DOCUMENT_TITLES_TEXT,
  SERVICE_APPLICATION_DOCUMENT_TYPE,
  buildSignedDocumentHref,
  normalizeSignedDocumentRecords,
} from './elder-signed-documents';

describe('elder signed document helpers', () => {
  it('keeps all configured signed document types and removes unknown rows', () => {
    const records = normalizeSignedDocumentRecords([
      {
        id: 'service',
        documentType: SERVICE_APPLICATION_DOCUMENT_TYPE,
        signedAt: '2026-05-01',
        photos: ['https://example.com/service.jpg'],
        note: '年度重簽',
        uploadedAt: '2026-05-02T08:00:00.000Z',
      },
      {
        id: 'unknown',
        documentType: 'otherDocument',
        signedAt: '2026-05-04',
        photos: ['https://example.com/unknown.jpg'],
        note: '',
        uploadedAt: '2026-05-04T08:00:00.000Z',
      },
    ]);

    assert.deepEqual(
      records.map((record) => record.documentType),
      [SERVICE_APPLICATION_DOCUMENT_TYPE]
    );
  });

  it('builds in-app links only for tablet-signable documents', () => {
    assert.equal(
      buildSignedDocumentHref(SERVICE_APPLICATION_DOCUMENT_TYPE, 'toucheng', 'elder-1'),
      '/toucheng/elders/elder-1/service-application'
    );
    assert.equal(
      buildSignedDocumentHref(PORTRAIT_CONSENT_DOCUMENT_TYPE, 'toucheng', 'elder-1'),
      '/toucheng/elders/elder-1/service-application#portrait-consent'
    );
    assert.equal(
      buildSignedDocumentHref(ATTACHMENT_PDF2_DOCUMENT_TYPE, 'toucheng', 'elder-1'),
      '/toucheng/elders/elder-1/attachment-pdf2'
    );
  });

  it('includes the newly required attachments in the summary text', () => {
    assert.match(REQUIRED_SIGNED_DOCUMENT_TITLES_TEXT, /服務使用說明暨同意書/);
  });

  it('finds the latest uploaded record for a document type from normalized rows', () => {
    const records = normalizeSignedDocumentRecords([
      {
        id: 'service-old',
        documentType: SERVICE_APPLICATION_DOCUMENT_TYPE,
        signedAt: '2025-12-31',
        photos: ['https://example.com/service-old.jpg'],
        note: '',
        uploadedAt: '2025-12-31T08:00:00.000Z',
      },
      {
        id: 'pdf2-new',
        documentType: ATTACHMENT_PDF2_DOCUMENT_TYPE,
        signedAt: '2026-05-04',
        photos: ['https://example.com/pdf2-new.jpg'],
        note: '年度重簽',
        uploadedAt: '2026-05-04T08:00:00.000Z',
      },
      {
        id: 'service-new',
        documentType: SERVICE_APPLICATION_DOCUMENT_TYPE,
        signedAt: '2026-01-01',
        photos: ['https://example.com/service-new.jpg'],
        note: '補登',
        uploadedAt: '2026-01-02T08:00:00.000Z',
      },
    ]);

    assert.equal(latestSignedDocumentRecord(records, SERVICE_APPLICATION_DOCUMENT_TYPE)?.id, 'service-new');
    assert.equal(latestSignedDocumentRecord(records, PORTRAIT_CONSENT_DOCUMENT_TYPE), null);
  });

  it('detects whether a yearly-renewal document has a record in the requested year', () => {
    const records = normalizeSignedDocumentRecords([
      {
        id: 'service-prior-year',
        documentType: SERVICE_APPLICATION_DOCUMENT_TYPE,
        signedAt: '2025-12-31',
        photos: ['https://example.com/service-prior-year.jpg'],
        note: '',
        uploadedAt: '2025-12-31T08:00:00.000Z',
      },
      {
        id: 'service-current-year',
        documentType: SERVICE_APPLICATION_DOCUMENT_TYPE,
        signedAt: '2026-01-01',
        photos: ['https://example.com/service-current-year.jpg'],
        note: '',
        uploadedAt: '2026-01-01T08:00:00.000Z',
      },
      {
        id: 'pdf2-current-year',
        documentType: ATTACHMENT_PDF2_DOCUMENT_TYPE,
        signedAt: '2026-05-05',
        photos: ['https://example.com/pdf2-current-year.jpg'],
        note: '',
        uploadedAt: '2026-05-05T08:00:00.000Z',
      },
    ]);

    assert.equal(hasSignedDocumentForYear(records, SERVICE_APPLICATION_DOCUMENT_TYPE, 2026), true);
    assert.equal(hasSignedDocumentForYear(records, SERVICE_APPLICATION_DOCUMENT_TYPE, 2025), true);
    assert.equal(hasSignedDocumentForYear(records, PORTRAIT_CONSENT_DOCUMENT_TYPE, 2026), false);
  });
});
