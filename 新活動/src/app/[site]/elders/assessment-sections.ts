/** 據點評估編輯區的各個儲存區塊；每個區塊的儲存鈕只寫入自己的欄位。 */
export const ASSESSMENT_SECTIONS = ['npiq', 'careVisit', 'feedback', 'level', 'cms'] as const;
export type AssessmentSectionName = (typeof ASSESSMENT_SECTIONS)[number];
/** 'all'＝畫面最下方的「儲存評估紀錄」，一次儲存全部區塊。 */
export type AssessmentSection = AssessmentSectionName | 'all';

/** 各區塊在本機草稿用到的 key 後綴（完整 key＝草稿前綴＋後綴）。 */
export const ASSESSMENT_DRAFT_SUFFIXES: Record<AssessmentSectionName, string[]> = {
  npiq: [':npiq2', ':certificate2'],
  careVisit: [':care-visit'],
  feedback: [':satisfaction', ':caregiver-burden'],
  level: [':cdr', ':site', ':adl', ':iadl'],
  cms: [':cms-level'],
};

export function parseAssessmentSection(value: unknown): AssessmentSection {
  if (value === undefined || value === null || value === '' || value === 'all') return 'all';
  if ((ASSESSMENT_SECTIONS as readonly unknown[]).includes(value)) return value as AssessmentSectionName;
  throw new Error('儲存區塊錯誤，請重新整理頁面後再試。');
}
