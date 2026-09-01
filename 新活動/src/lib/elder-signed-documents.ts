export const SERVICE_APPLICATION_DOCUMENT_TYPE = 'serviceApplication';
export const PORTRAIT_CONSENT_DOCUMENT_TYPE = 'portraitConsent';
export const ATTACHMENT_PDF2_DOCUMENT_TYPE = 'attachmentPdf2';

export const SIGNED_DOCUMENT_TYPES = [
  SERVICE_APPLICATION_DOCUMENT_TYPE,
  PORTRAIT_CONSENT_DOCUMENT_TYPE,
  ATTACHMENT_PDF2_DOCUMENT_TYPE,
] as const;

export type SignedDocumentType = (typeof SIGNED_DOCUMENT_TYPES)[number];

export type SignedDocumentDefinition = {
  type: SignedDocumentType;
  title: string;
  description: string;
  actionLabel?: string;
  allowPhotoUpload?: boolean;
  yearlyRenewal?: boolean;
};

export const SIGNED_DOCUMENT_DEFINITIONS: readonly SignedDocumentDefinition[] = [
  {
    type: SERVICE_APPLICATION_DOCUMENT_TYPE,
    title: '服務申請表',
    description:
      '現場可直接拿平板給家屬閱讀、簽名；若是舊案已先簽紙本，也可拍照上傳留存。此文件每年都需要重新簽訂。',
    actionLabel: '開啟服務申請表',
    allowPhotoUpload: true,
    yearlyRenewal: true,
  },
  {
    type: PORTRAIT_CONSENT_DOCUMENT_TYPE,
    title: '肖像權同意書',
    description: '目前整合在服務申請表第二頁的同意事項與簽名區，家屬可一併完成勾選與簽名。',
    actionLabel: '前往肖像權同意',
  },
  {
    type: ATTACHMENT_PDF2_DOCUMENT_TYPE,
    title: '服務使用說明暨同意書',
    description:
      '對應附件「pdf2.pdf」。現場可直接拿平板完成簽名並匯出 PDF；若是舊案已先簽紙本，也可拍照上傳留存。此文件每年都需要重新簽訂。',
    actionLabel: '開啟同意書',
    allowPhotoUpload: true,
    yearlyRenewal: true,
  },
] as const;

const SIGNED_DOCUMENT_DEFINITION_MAP = new Map(
  SIGNED_DOCUMENT_DEFINITIONS.map((definition) => [definition.type, definition] as const)
);

export const REQUIRED_SIGNED_DOCUMENT_TITLES_TEXT = SIGNED_DOCUMENT_DEFINITIONS.map(
  (definition) => definition.title
).join(' / ');

export type SignedDocumentRecord = {
  id: string;
  documentType: SignedDocumentType;
  signedAt: string;
  photos: string[];
  note: string;
  uploadedAt: string;
  uploadedBy?: string;
  uploadedByName?: string;
};

function asRecord(value: unknown) {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

export function isSignedDocumentType(value: unknown): value is SignedDocumentType {
  return typeof value === 'string' && SIGNED_DOCUMENT_TYPES.includes(value as SignedDocumentType);
}

export function getSignedDocumentDefinition(documentType: SignedDocumentType) {
  return SIGNED_DOCUMENT_DEFINITION_MAP.get(documentType) || null;
}

export function buildSignedDocumentHref(documentType: SignedDocumentType, siteId: string, elderId?: string) {
  if (!elderId) return null;

    switch (documentType) {
      case SERVICE_APPLICATION_DOCUMENT_TYPE:
        return `/${siteId}/elders/${elderId}/service-application`;
      case PORTRAIT_CONSENT_DOCUMENT_TYPE:
        return `/${siteId}/elders/${elderId}/service-application#portrait-consent`;
      case ATTACHMENT_PDF2_DOCUMENT_TYPE:
        return `/${siteId}/elders/${elderId}/attachment-pdf2`;
      default:
      return null;
  }
}

function isPhotoValue(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    Boolean(value) &&
    (/^data:image\/(jpeg|jpg|png|webp);base64,/i.test(value) ||
      /^https?:\/\//i.test(value) ||
      // 私有 Storage 參照（storage://bucket/path），顯示前才換成有效期限的簽名連結。
      value.startsWith('storage://'))
  );
}

export function normalizeSignedDocumentRecords(value: unknown): SignedDocumentRecord[] {
  if (!Array.isArray(value)) return [];

  const rows: SignedDocumentRecord[] = value.flatMap((entry) => {
    const record = asRecord(entry);
    if (!record) return [];

    const documentType = record.documentType;
    const signedAt = record.signedAt;
    const uploadedAt = record.uploadedAt;
    const id = record.id;
    if (!isSignedDocumentType(documentType) || typeof signedAt !== 'string' || typeof uploadedAt !== 'string' || typeof id !== 'string') {
      return [];
    }

    const photos = Array.isArray(record.photos) ? record.photos.filter(isPhotoValue).slice(0, 2) : [];
    if (photos.length === 0) return [];

    return [
        {
          id,
          documentType,
          signedAt,
          photos,
          note: typeof record.note === 'string' ? record.note : '',
        uploadedAt,
        uploadedBy: typeof record.uploadedBy === 'string' ? record.uploadedBy : undefined,
        uploadedByName: typeof record.uploadedByName === 'string' ? record.uploadedByName : undefined,
      } satisfies SignedDocumentRecord,
    ];
  });

  return [...rows].sort(
    (a, b) => b.signedAt.localeCompare(a.signedAt) || b.uploadedAt.localeCompare(a.uploadedAt)
  );
}

export function latestSignedDocumentRecord(records: SignedDocumentRecord[], documentType: SignedDocumentType) {
  return records.find((record) => record.documentType === documentType) || null;
}

export function hasSignedDocumentForYear(
  records: SignedDocumentRecord[],
  documentType: SignedDocumentType,
  year: number
) {
  const prefix = `${year}-`;
  return records.some((record) => record.documentType === documentType && record.signedAt.startsWith(prefix));
}

/**
 * 只保留判斷「是否已簽、何時簽」所需的欄位。
 * 簽名照片以 base64 存在 audit_logs.metadata，列表頁若整包讀出會產生大量 egress，
 * 因此清單類查詢改用這個輕量結構（由 SQL 端萃取，照片完全不離開資料庫）。
 */
export type SignedDocumentSummary = {
  documentType: SignedDocumentType;
  signedAt: string;
};

export function normalizeSignedDocumentSummaries(value: unknown): SignedDocumentSummary[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((entry) => {
    const record = asRecord(entry);
    if (!record) return [];
    const { documentType, signedAt, photoCount } = record;
    if (!isSignedDocumentType(documentType) || typeof signedAt !== 'string') return [];
    // 沒有照片的紀錄在完整版也會被濾掉，這裡維持一致。
    if (typeof photoCount === 'number' && photoCount <= 0) return [];
    return [{ documentType, signedAt }];
  });
}

export function hasSignedDocumentSummaryForYear(
  summaries: SignedDocumentSummary[],
  documentType: SignedDocumentType,
  year: number
) {
  return summaries.some(
    (summary) => summary.documentType === documentType && summary.signedAt.startsWith(`${year}-`)
  );
}

export function latestSignedDocumentSummary(
  summaries: SignedDocumentSummary[],
  documentType: SignedDocumentType
) {
  return summaries.find((summary) => summary.documentType === documentType) || null;
}
