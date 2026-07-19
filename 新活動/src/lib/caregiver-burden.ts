// 照顧者負荷量表 (Zarit Burden Interview, ZBI) — 22 題中文版

export const ZBI_QUESTIONS = [
  '您覺得您的親人要求您做的事情，超過他/她所需要的嗎？',
  '您覺得因照顧親人，您沒有足夠的時間給自己嗎？',
  '當您同時要照顧親人和做其他工作時，您是否感到有壓力？',
  '您是否感到不知所措，因為您的親人行為會令您感到為難？',
  '您是否有時感到憤怒，因為要照顧您的親人？',
  '您是否覺得因為照顧的關係，影響了您與家人、朋友的相處？',
  '您是否因為照顧的關係，不知道下一步該怎麼做？',
  '您是否覺得您的親人依賴您？',
  '您是否覺得在您親人旁邊時感到緊張？',
  '您是否覺得因為照顧親人，影響了您的健康？',
  '您是否覺得因為照顧親人，您沒有私人的空間？',
  '您是否覺得因為照顧親人，影響了您的社交生活？',
  '您是否因照顧親人而感到不自在，以致不邀請朋友來家裡？',
  '您是否覺得您的親人似乎依賴您看顧他/她？',
  '除了開銷之外，您覺得您沒有足夠的錢照顧您的親人嗎？',
  '您是否覺得您已無法繼續照顧您的親人更長時間了？',
  '您是否覺得自照顧以來，已失去了對生活的控制？',
  '您是否希望讓別人來照顧您的親人？',
  '您是否不確定您的親人需要什麼？',
  '您是否覺得應該為您的親人做更多事情？',
  '您是否覺得在照顧親人方面，您可以做得更好？',
  '整體而言，您覺得照顧親人有多大負擔？',
] as const;

export const ZBI_OPTIONS = [
  { value: 0, label: '從不' },
  { value: 1, label: '偶爾' },
  { value: 2, label: '有時' },
  { value: 3, label: '時常' },
  { value: 4, label: '幾乎總是' },
] as const;

// 第 22 題（索引 21）使用不同的選項
export const ZBI_LAST_OPTIONS = [
  { value: 0, label: '完全沒有負擔' },
  { value: 1, label: '有點負擔' },
  { value: 2, label: '中等負擔' },
  { value: 3, label: '嚴重負擔' },
  { value: 4, label: '非常嚴重負擔' },
] as const;

export type BurdenLevel = {
  level: string;
  color: 'green' | 'yellow' | 'orange' | 'red';
  range: string;
  description: string;
  suggestion: string;
};

export function calcBurdenLevel(score: number): BurdenLevel {
  if (score <= 20)
    return {
      level: '輕度負擔',
      color: 'green',
      range: '0–20 分',
      description: '目前照顧負擔較輕，生活尚能維持良好平衡。',
      suggestion: '請持續維持自我照顧習慣，若壓力有增加趨勢，可主動向據點反映。',
    };
  if (score <= 40)
    return {
      level: '輕中度負擔',
      color: 'yellow',
      range: '21–40 分',
      description: '已出現一定程度的照顧負擔，需要適時的支持。',
      suggestion: '建議主動聯繫據點了解喘息服務或社區資源，並確保有足夠的休息時間。',
    };
  if (score <= 60)
    return {
      level: '中重度負擔',
      color: 'orange',
      range: '41–60 分',
      description: '照顧負擔明顯，對身心健康可能已產生影響。',
      suggestion: '強烈建議申請喘息服務，並與社工師討論進一步的照顧支持計畫。',
    };
  return {
    level: '重度負擔',
    color: 'red',
    range: '61–88 分',
    description: '照顧負擔嚴重，需要立即的介入與支持。',
    suggestion: '請儘速聯繫照顧管理專員或社工師，評估緊急喘息服務及長照資源的使用。',
  };
}

export function burdenLevelBadgeClass(color: BurdenLevel['color']): string {
  switch (color) {
    case 'green':
      return 'bg-green-100 text-green-800 border-green-200';
    case 'yellow':
      return 'bg-yellow-100 text-yellow-800 border-yellow-200';
    case 'orange':
      return 'bg-orange-100 text-orange-800 border-orange-200';
    case 'red':
      return 'bg-red-100 text-red-800 border-red-200';
  }
}
