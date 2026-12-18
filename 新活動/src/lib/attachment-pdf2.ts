import { todayTW } from './utils';

export const ATTACHMENT_PDF2_PDF_URL = '/forms/attachment-pdf2.pdf';
export const ATTACHMENT_PDF2_PAGE_IMAGES = [
  '/forms/attachment-pdf2-page-1.png',
  '/forms/attachment-pdf2-page-2.png',
] as const;

// 座標是第二頁底圖的百分比；日期的 top 是底線，文字底部貼齊。
export const ATTACHMENT_PDF2_OVERLAY = {
  signature: { left: 37.1, top: 44.4, width: 18.8, height: 4.6 },
  signedDate: { left: 24, top: 50.77, width: 18.4 },
} as const;

export type AttachmentPdf2DraftState = {
  signerName: string;
  signerRelation: string;
  signatureDate: string;
  signatureDataUrl: string;
  /** 簽名當下的簽名人與關係（attachmentSigner）。 */
  signedBy: string;
};

function todayString() {
  return todayTW();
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
    signedBy: '',
  };
}

export function sanitizeAttachmentPdf2Draft(value: unknown): Partial<AttachmentPdf2DraftState> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};

  const record = value as Record<string, unknown>;
  const sanitized: Partial<AttachmentPdf2DraftState> = {};
  for (const key of ['signerName', 'signerRelation', 'signatureDate', 'signatureDataUrl', 'signedBy'] as const) {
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
  const merged = { ...base, ...sanitizeAttachmentPdf2Draft(value) };
  // 改版前的簽名沒有記錄簽名人，以載入時的內容為準。
  if (merged.signatureDataUrl && !merged.signedBy) merged.signedBy = attachmentSigner(merged);
  return merged;
}

export function attachmentSigner(draft: AttachmentPdf2DraftState) {
  return JSON.stringify([draft.signerName, draft.signerRelation]);
}

/** 紙本只印簽跡與日期，但匯出紀錄會寫簽名人：簽完後換了人，原簽跡不能記在新的人名下。 */
export function activeAttachmentSignature(draft: AttachmentPdf2DraftState) {
  return draft.signedBy && draft.signedBy !== attachmentSigner(draft) ? '' : draft.signatureDataUrl;
}
