export type ElderLabelCandidate = {
  id: string;
  name: string;
  caseNumber?: string | null;
  birthDate?: Date | string | null;
};

function birthDateText(birthDate: Date | string | null | undefined) {
  if (!birthDate) return null;
  return typeof birthDate === 'string' ? birthDate.slice(0, 10) : birthDate.toISOString().slice(0, 10);
}

/**
 * 同名長者在下拉選單中無法分辨，選錯就會把資料綁到別人身上。
 * 因此只在該姓名重複時才附上個案編號或出生日期，一般情況維持乾淨的姓名。
 */
export function buildElderLabelMap(elders: ElderLabelCandidate[]): Map<string, string> {
  const nameCounts = new Map<string, number>();
  for (const elder of elders) {
    nameCounts.set(elder.name, (nameCounts.get(elder.name) ?? 0) + 1);
  }

  const labels = new Map<string, string>();
  for (const elder of elders) {
    if ((nameCounts.get(elder.name) ?? 0) <= 1) {
      labels.set(elder.id, elder.name);
      continue;
    }
    const hint = elder.caseNumber?.trim() || birthDateText(elder.birthDate) || elder.id.slice(0, 8);
    labels.set(elder.id, `${elder.name}（${hint}）`);
  }
  return labels;
}
