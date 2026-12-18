export const STATIC_INTEREST_OPTIONS = [
  '聽音樂',
  '唱歌',
  '看電視',
  '聊天',
  '閱讀報章雜誌',
  '懷舊照片',
  '宗教活動',
  '園藝賞花',
  '手作美勞',
  '桌遊牌卡',
] as const;

export const DYNAMIC_INTEREST_OPTIONS = [
  '散步',
  '伸展運動',
  '律動舞蹈',
  '球類活動',
  '健身器材',
  '外出購物',
  '烹飪點心',
  '打掃整理',
  '簡易農作',
  '團體遊戲',
] as const;

export function parseInterestValues(formData: FormData, checkboxName: string, otherName: string) {
  const values = new Set(
    formData
      .getAll(checkboxName)
      .map((value) => String(value).trim())
      .filter(Boolean)
  );
  const otherValues = String(formData.get(otherName) || '')
    .split(/[,\n、，]/)
    .map((value) => value.trim())
    .filter(Boolean);
  otherValues.forEach((value) => values.add(value));
  return Array.from(values);
}

export function getCustomInterestText(values: string[], commonOptions: readonly string[]) {
  const common = new Set(commonOptions);
  return values.filter((value) => !common.has(value)).join('、');
}
