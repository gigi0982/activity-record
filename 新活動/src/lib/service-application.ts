export const SERVICE_APPLICATION_PDF_URL = '/forms/service-application-first-two-pages.pdf';
export const SERVICE_APPLICATION_PAGE_IMAGES = [
  '/forms/service-application-page-1.png',
  '/forms/service-application-page-2.png',
] as const;

export const SERVICE_APPLICATION_OVERLAY = {
  familySignature: {
    left: 34.2,
    top: 60.9,
    width: 24.8,
    height: 5.3,
  },
  dateYear: {
    left: 43.8,
    top: 78.6,
    width: 10,
  },
  dateMonth: {
    left: 66.6,
    top: 78.6,
    width: 7,
  },
  dateDay: {
    left: 82,
    top: 78.6,
    width: 5,
  },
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
  signatureName: string;
  signatureDate: string;
  signatureDataUrl: string;
};

const STRING_KEYS = [
  'applicantName',
  'applicantRelation',
  'applicantPhone',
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
  'signatureName',
  'signatureDate',
  'signatureDataUrl',
] as const satisfies ReadonlyArray<keyof ServiceApplicationDraftState>;

const BOOLEAN_KEYS = [
  'consentRules',
  'consentEmergency',
  'consentPhoto',
] as const satisfies ReadonlyArray<keyof ServiceApplicationDraftState>;

function todayString() {
  return new Date().toISOString().split('T')[0];
}

export function createDefaultServiceApplicationDraft(
  elder: ElderApplicationSeed
): ServiceApplicationDraftState {
  return {
    applicantName: elder.emergencyName,
    applicantRelation: elder.emergencyRelation,
    applicantPhone: elder.emergencyPhone,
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
    signatureName: elder.emergencyName,
    signatureDate: todayString(),
    signatureDataUrl: '',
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
  return {
    ...base,
    ...sanitizeServiceApplicationDraft(value),
  };
}
