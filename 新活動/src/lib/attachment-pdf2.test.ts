import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { activeAttachmentSignature, attachmentSigner, createDefaultAttachmentPdf2Draft, mergeAttachmentPdf2Draft } from './attachment-pdf2';

describe('附件同意書簽名', () => {
  const base = createDefaultAttachmentPdf2Draft({ signerName: '王大明', signerRelation: '子' });

  it('簽名人或關係改掉後不沿用原簽名', () => {
    const signed = { ...base, signatureDataUrl: 'data:image/png;base64,x', signedBy: attachmentSigner(base) };
    assert.equal(activeAttachmentSignature(signed), signed.signatureDataUrl);
    assert.equal(activeAttachmentSignature({ ...signed, signerName: '王小美' }), '');
    assert.equal(activeAttachmentSignature({ ...signed, signerRelation: '女' }), '');
    assert.equal(activeAttachmentSignature({ ...signed, signatureDate: '2026-01-01' }), signed.signatureDataUrl);
  });

  it('改版前的簽名以載入時的簽名人為準', () => {
    const legacy = mergeAttachmentPdf2Draft(base, { signatureDataUrl: 'data:image/png;base64,x' });
    assert.equal(activeAttachmentSignature(legacy), 'data:image/png;base64,x');
    assert.equal(activeAttachmentSignature({ ...legacy, signerName: '王小美' }), '');
  });
});
