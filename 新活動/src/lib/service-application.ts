import { todayTW } from './utils';

export const SERVICE_APPLICATION_PDF_URL = '/forms/service-application-first-two-pages.pdf';
export const SERVICE_APPLICATION_PAGE_IMAGES = [
  '/forms/service-application-page-1.png',
  '/forms/service-application-page-2.png',
] as const;

// 原始 PDF 的前言寫死「羅東」，只有這個據點能提供原始檔。
export const SERVICE_APPLICATION_TEMPLATE_SITE_ID = 'luodong';

export type SiteNameSlot = {
  x: number;
  width: number;
  baseline: number;
  fontSize: number;
  bold?: boolean;
  cover?: { x: number; y: number; width: number; height: number };
};

export const SERVICE_APPLICATION_PAGE_SIZE = { width: 1240, height: 1754 } as const;

// 兩頁底圖上要填據點簡稱的位置（底圖保留「樂智據點」），單位是底圖像素：x/width 是可用寬度，baseline 是字底。
// cover 表示底圖那裡原本印著「羅東」，要先蓋白；其餘是空白底線。
export const SERVICE_APPLICATION_SITE_NAME_SLOTS: readonly (readonly SiteNameSlot[])[] = [
  [
    { x: 498, width: 94, baseline: 203, fontSize: 36.5, bold: true }, // 標題
    { x: 334.25, width: 58, baseline: 373, fontSize: 29.5, cover: { x: 333.5, y: 344, width: 59.5, height: 37 } }, // 前言
    { x: 238, width: 58, baseline: 749, fontSize: 29.5 }, // 第 2 點
  ],
  [{ x: 393, width: 73, baseline: 273, fontSize: 28 }], // 第二頁第一個同意事項
];

// 座標是第二頁底圖的百分比：文字的 top 是底線（日期列為字底），文字底部貼齊；勾選框的 left/top 是方框中心。
export const SERVICE_APPLICATION_OVERLAY = {
  consentRules: { left: 21.05, top: 14.9 },
  consentEmergency: { left: 21.05, top: 19.2 },
  consentPhoto: { left: 21.05, top: 27.75 },
  elderName: { left: 27.2, top: 43.04, width: 25.2 },
  familyName: { left: 64.7, top: 43.04, width: 19.8 },
  elderIdentityNumber: { left: 34.2, top: 48.06, width: 18.5 },
  familyIdentityNumber: { left: 71.7, top: 48.06, width: 13.2 },
  elderPhone: { left: 31.8, top: 53.02, width: 20.9 },
  familyPhone: { left: 69.4, top: 53.02, width: 15.5 },
  consentSelfName: { left: 35.4, top: 58.04, width: 22 },
  // 家屬線留給手寫簽名，打字姓名放在線的右側，兩者才不會疊在一起。
  consentFamilyName: { left: 58.2, top: 62.88, width: 26 },
  familySignature: { left: 35.1, top: 59, width: 22.4, height: 4.9 },
  dateYear: { left: 32.6, top: 72.92, width: 17 },
  dateMonth: { left: 51.7, top: 72.92, width: 16.8 },
  dateDay: { left: 70, top: 72.92, width: 13.1 },
} as const;

export type ElderApplicationSeed = {
  name: string;
  gender: string;
  birthDate: string;
  caseNumber: string;
  intakeDate: string;
  diagnosisDate: string;
  followUpHospital: string;
  emergencyName: string;
  emergencyPhone: string;
  emergencyRelation: string;
};

export type ServiceApplicationDraftState = {
  applicantName: string;
  applicantRelation: string;
  applicantPhone: string;
  elderIdentityNumber: string;
  familyIdentityNumber: string;
  elderPhone: string;
  familyPhone: string;
  applicantAddress: string;
  preferredSchedule: string;
  transportNeed: string;
  mealArrangement: string;
  caregiverAttendance: string;
  assistiveDevice: string;
  medicalNotes: string;
  behaviorNotes: string;
  emergencyName: string;
  emergencyRelation: string;
  emergencyPhone: string;
  backupContact: string;
  specialNotes: string;
  consentRules: boolean;
  consentEmergency: boolean;
  consentPhoto: boolean;
  consentSelfName: string;
  consentFamilyName: string;
  signatureName: string;
  signatureDate: string;
  signatureDataUrl: string;
  /** 簽名當下的同意內容（consentContent）。 */
  signedContent: string;
};

const STRING_KEYS = [
  'applicantName',
  'applicantRelation',
  'applicantPhone',
  'elderIdentityNumber',
  'familyIdentityNumber',
  'elderPhone',
  'familyPhone',
  'applicantAddress',
  'preferredSchedule',
  'transportNeed',
  'mealArrangement',
  'caregiverAttendance',
  'assistiveDevice',
  'medicalNotes',
  'behaviorNotes',
  'emergencyName',
  'emergencyRelation',
  'emergencyPhone',
  'backupContact',
  'specialNotes',
  'consentSelfName',
  'consentFamilyName',
  'signatureName',
  'signatureDate',
  'signatureDataUrl',
  'signedContent',
] as const satisfies ReadonlyArray<keyof ServiceApplicationDraftState>;

const BOOLEAN_KEYS = [
  'consentRules',
  'consentEmergency',
  'consentPhoto',
] as const satisfies ReadonlyArray<keyof ServiceApplicationDraftState>;

function todayString() {
  return todayTW();
}

export function createDefaultServiceApplicationDraft(
  elder: ElderApplicationSeed
): ServiceApplicationDraftState {
  return {
    applicantName: elder.emergencyName,
    applicantRelation: elder.emergencyRelation,
    applicantPhone: elder.emergencyPhone,
    elderIdentityNumber: '',
    familyIdentityNumber: '',
    elderPhone: '',
    familyPhone: elder.emergencyPhone,
    applicantAddress: '',
    preferredSchedule: '',
    transportNeed: '待評估',
    mealArrangement: '一般餐食',
    caregiverAttendance: '視需要',
    assistiveDevice: '',
    medicalNotes: '',
    behaviorNotes: '',
    emergencyName: elder.emergencyName,
    emergencyRelation: elder.emergencyRelation,
    emergencyPhone: elder.emergencyPhone,
    backupContact: '',
    specialNotes: '',
    consentRules: false,
    consentEmergency: false,
    consentPhoto: false,
    consentSelfName: elder.name,
    consentFamilyName: elder.emergencyName,
    signatureName: elder.emergencyName,
    signatureDate: todayString(),
    signatureDataUrl: '',
    signedContent: '',
  };
}

export function sanitizeServiceApplicationDraft(
  value: unknown
): Partial<ServiceApplicationDraftState> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};

  const record = value as Record<string, unknown>;
  const sanitized: Partial<ServiceApplicationDraftState> = {};

  for (const key of STRING_KEYS) {
    const field = record[key];
    if (typeof field === 'string') {
      sanitized[key] = field;
    }
  }

  for (const key of BOOLEAN_KEYS) {
    const field = record[key];
    if (typeof field === 'boolean') {
      sanitized[key] = field;
    }
  }

  return sanitized;
}

export function mergeServiceApplicationDraft(
  base: ServiceApplicationDraftState,
  value: unknown
): ServiceApplicationDraftState {
  const merged = {
    ...base,
    ...sanitizeServiceApplicationDraft(value),
    // 畫面上不能編輯，一律跟著長者主檔：舊草稿不可以把改名前的名字印在同意書上。
    consentSelfName: base.consentSelfName,
  };
  // 改版前的簽名沒有記錄簽署內容，以載入時的內容為準。
  if (merged.signatureDataUrl && !merged.signedContent) merged.signedContent = consentContent(merged);
  return merged;
}

/** 簽名所同意的內容與簽名人。 */
export function consentContent(draft: ServiceApplicationDraftState) {
  return JSON.stringify([
    draft.consentRules,
    draft.consentEmergency,
    draft.consentPhoto,
    draft.consentSelfName,
    draft.applicantName,
    draft.consentFamilyName,
    draft.signatureName,
  ]);
}

/** 可以印在目前內容上的簽名；簽完之後內容改過就是空字串。 */
export function activeSignature(draft: ServiceApplicationDraftState) {
  return draft.signedContent && draft.signedContent !== consentContent(draft) ? '' : draft.signatureDataUrl;
}
