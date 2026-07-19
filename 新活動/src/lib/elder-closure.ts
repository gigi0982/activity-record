export const ELDER_CLOSURE_REASON_OPTIONS = [
  '轉出日照',
  '轉出關懷據點',
  '無參與意願',
  '搬家',
  '其他',
] as const;

export function buildClosureReason(selected: string, other: string) {
  const normalizedSelected = selected.trim();
  const normalizedOther = other.trim();

  if (!normalizedSelected) return normalizedOther ? `其他：${normalizedOther}` : null;
  if (!ELDER_CLOSURE_REASON_OPTIONS.includes(normalizedSelected as (typeof ELDER_CLOSURE_REASON_OPTIONS)[number])) {
    throw new Error('結案原因格式錯誤');
  }
  if (normalizedSelected !== '其他') return normalizedSelected;
  if (!normalizedOther) throw new Error('結案原因選擇其他時，請補充內容');
  return `其他：${normalizedOther}`;
}

export function splitClosureReason(reason: string | null | undefined) {
  const normalized = String(reason || '').trim();
  if (!normalized) return { selected: '', other: '' };
  if (ELDER_CLOSURE_REASON_OPTIONS.includes(normalized as (typeof ELDER_CLOSURE_REASON_OPTIONS)[number])) {
    return { selected: normalized, other: '' };
  }
  if (normalized.startsWith('其他：')) {
    return { selected: '其他', other: normalized.slice(3) };
  }
  return { selected: '其他', other: normalized };
}
