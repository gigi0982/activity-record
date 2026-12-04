import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { activeSignature, consentContent, createDefaultServiceApplicationDraft, mergeServiceApplicationDraft } from './service-application';

const elder = {
  name: '王阿公', gender: '男', birthDate: '', caseNumber: '', intakeDate: '', diagnosisDate: '',
  followUpHospital: '', emergencyName: '王大明', emergencyPhone: '', emergencyRelation: '子',
};

describe('服務申請表簽名', () => {
  const base = createDefaultServiceApplicationDraft(elder);
  const blank = { ...base, consentRules: true };
  const signed = { ...blank, signatureDataUrl: 'data:image/png;base64,x', signedContent: consentContent(blank) };

  it('同意內容或簽名人改掉後不沿用原簽名，改回原樣恢復', () => {
    assert.equal(activeSignature(signed), signed.signatureDataUrl);
    assert.equal(activeSignature({ ...signed, consentPhoto: true }), '');
    assert.equal(activeSignature({ ...signed, signatureName: '王小美' }), '');
    assert.equal(activeSignature({ ...signed, consentPhoto: false }), signed.signatureDataUrl);
    assert.equal(activeSignature({ ...signed, elderPhone: '0912' }), signed.signatureDataUrl);
  });

  it('改版前的簽名以載入時內容為準', () => {
    const legacy = mergeServiceApplicationDraft(base, { consentRules: true, signatureDataUrl: 'data:image/png;base64,x' });
    assert.equal(activeSignature(legacy), 'data:image/png;base64,x');
    assert.equal(activeSignature({ ...legacy, consentRules: false }), '');
  });
});
