import type { Elder } from '@prisma/client';

type ElderMasterFields = Pick<
  Elder,
  | 'name' | 'gender' | 'birthDate' | 'caseNumber' | 'intakeDate' | 'closureDate' | 'closureReason' | 'closureNotes'
  | 'diagnosisDate' | 'bankPaymentCode' | 'paymentAddress' | 'caseSource' | 'followUpHospital' | 'bd03Quota'
  | 'welfareStatus' | 'staticInterests' | 'dynamicInterests' | 'feeOverrides' | 'isLivingAlone' | 'isSelfFunded'
  | 'isForeign' | 'isActive' | 'notes' | 'emergencyContact'
>;

export const ELDER_MASTER_STALE_MESSAGE =
  '這位長者的主檔在你開啟畫面後已被更新（例如其他人編輯、結案、返案或清冊匯入），為避免蓋掉較新的內容，這次沒有儲存。請記下要改的內容，重新整理頁面後再改。';

/**
 * 主檔表單會寫入的欄位目前的內容。表單開啟時帶著它，儲存時不一致就代表畫面是舊的。
 * 在別處儲存的欄位（評估、訪視紀錄等）不列入，才不會誤擋。
 */
export function elderMasterVersion(elder: ElderMasterFields) {
  return JSON.stringify([
    elder.name, elder.gender, elder.birthDate, elder.caseNumber, elder.intakeDate,
    elder.closureDate, elder.closureReason, elder.closureNotes, elder.diagnosisDate,
    elder.bankPaymentCode, elder.paymentAddress, elder.caseSource, elder.followUpHospital, elder.bd03Quota,
    elder.welfareStatus, elder.staticInterests, elder.dynamicInterests, elder.feeOverrides,
    elder.isLivingAlone, elder.isSelfFunded, elder.isForeign, elder.isActive, elder.notes, elder.emergencyContact,
  ]);
}
