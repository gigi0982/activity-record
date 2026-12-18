export function calculateBmi(
  weight: number | null | undefined,
  heightCm: number | null | undefined
): number | null {
  if (
    typeof weight !== 'number' ||
    typeof heightCm !== 'number' ||
    !Number.isFinite(weight) ||
    !Number.isFinite(heightCm) ||
    weight <= 0 ||
    heightCm <= 0
  ) {
    return null;
  }

  return Math.round((weight / (heightCm / 100) ** 2) * 10) / 10;
}

/** 至少要有一項量測值或備註，才算一筆健康紀錄（空白表單不算完成）。 */
export function hasHealthMeasurement(values: {
  systolic?: unknown;
  diastolic?: unknown;
  pulse?: unknown;
  temperature?: unknown;
  weight?: unknown;
  height?: unknown;
  notes?: unknown;
}) {
  return [
    values.systolic,
    values.diastolic,
    values.pulse,
    values.temperature,
    values.weight,
    values.height,
    values.notes,
  ].some((value) => value !== null && value !== undefined && value !== '');
}

export const HEALTH_FIELD_LABELS = {
  systolic: '收縮壓',
  diastolic: '舒張壓',
  pulse: '脈搏',
  temperature: '體溫',
  weight: '體重',
  height: '身高',
  notes: '備註',
} as const;

export type HealthValues = {
  systolic: number | null;
  diastolic: number | null;
  pulse: number | null;
  temperature: number | null;
  weight: number | null;
  height: number | null;
  notes: string | null;
};

/** 資料庫或表單的值轉成可比對的形式；單行輸入框不保留換行。 */
export function toHealthValues(source: Partial<Record<keyof HealthValues, unknown>> | undefined): HealthValues {
  const num = (value: unknown) => (value === null || value === undefined || value === '' ? null : Number(String(value)));
  return {
    systolic: num(source?.systolic),
    diastolic: num(source?.diastolic),
    pulse: num(source?.pulse),
    temperature: num(source?.temperature),
    weight: num(source?.weight),
    height: num(source?.height),
    notes: String(source?.notes ?? '').replace(/[\r\n]/g, '').trim() || null,
  };
}

/**
 * 依「開啟畫面時看到的值」合併：沒動的欄位保留資料庫現值；
 * 自己改的欄位若別人也改成了不同的值，列為衝突，由呼叫端整筆拒絕。
 */
export function mergeHealthValues(base: HealthValues, submitted: HealthValues, current: HealthValues) {
  const values = { ...submitted };
  const conflicts: string[] = [];
  for (const field of Object.keys(HEALTH_FIELD_LABELS) as (keyof HealthValues)[]) {
    if (submitted[field] === base[field]) {
      Object.assign(values, { [field]: current[field] });
    } else if (current[field] !== base[field] && current[field] !== submitted[field]) {
      conflicts.push(HEALTH_FIELD_LABELS[field]);
    }
  }
  return { values, conflicts };
}

// 血壓成對補，避免收縮壓、舒張壓來自不同次量測。
const HEALTH_FIELD_GROUPS: (keyof HealthValues)[][] = [['systolic', 'diastolic'], ['pulse'], ['temperature'], ['weight'], ['height'], ['notes']];

/**
 * 同時段的舊重複列併進要保留的那一列：畫面沒帶出的量測（保留列原本就空）向舊列補值。
 * covered[i] 表示第 i 列的值都已在結果裡，可以刪除；有不同數值的列要留著，才不會從病歷消失。
 * shown 是保留列的現值；duplicates 由新到舊。
 */
export function mergeDuplicateHealthValues(shown: HealthValues, values: HealthValues, duplicates: HealthValues[]) {
  const merged = { ...values };
  for (const group of HEALTH_FIELD_GROUPS) {
    if (group.some((field) => shown[field] !== null || merged[field] !== null)) continue;
    const source = duplicates.find((row) => group.some((field) => row[field] !== null));
    if (source) for (const field of group) Object.assign(merged, { [field]: source[field] });
  }
  const covered = duplicates.map((row) =>
    (Object.keys(HEALTH_FIELD_LABELS) as (keyof HealthValues)[]).every((field) => row[field] === null || row[field] === merged[field])
  );
  return { values: merged, covered };
}

export function normalizeHealthHistoryElderId(value: string | undefined): string | undefined {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value || '')
    ? value
    : undefined;
}
