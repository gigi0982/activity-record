export const ATTACHMENT_PDF2_PDF_URL = '/forms/attachment-pdf2.pdf';
export const ATTACHMENT_PDF2_PAGE_IMAGES = [
  '/forms/attachment-pdf2-page-1.png',
  '/forms/attachment-pdf2-page-2.png',
] as const;

export const ATTACHMENT_PDF2_OVERLAY = {
  signature: {
    left: 37.1,
    top: 46.3,
    width: 18.8,
    height: 5.0,
  },
  signedDate: {
    left: 23.7,
    top: 48.9,
    width: 18.8,
  },
} as const;

export type AttachmentPdf2DraftState = {
  signerName: string;
  signerRelation: string;
  signatureDate: string;
  signatureDataUrl: string;
};

function todayString() {
  return new Date().toISOString().split('T')[0];
}

export function createDefaultAttachmentPdf2Draft({
  signerName,
  signerRelation,
}: {
  signerName: string;
  signerRelation: string;
}): AttachmentPdf2DraftState {
  return {
    signerName,
    signerRelation,
    signatureDate: todayString(),
    signatureDataUrl: '',
  };
}

export function sanitizeAttachmentPdf2Draft(value: unknown): Partial<AttachmentPdf2DraftState> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};

  const record = value as Record<string, unknown>;
  const sanitized: Partial<AttachmentPdf2DraftState> = {};
  for (const key of ['signerName', 'signerRelation', 'signatureDate', 'signatureDataUrl'] as const) {
    if (typeof record[key] === 'string') {
      sanitized[key] = record[key];
    }
  }
  return sanitized;
}

export function mergeAttachmentPdf2Draft(
  base: AttachmentPdf2DraftState,
  value: unknown
): AttachmentPdf2DraftState {
  return {
    ...base,
    ...sanitizeAttachmentPdf2Draft(value),
  };
}
