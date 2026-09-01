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

export function normalizeHealthHistoryElderId(value: string | undefined): string | undefined {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value || '')
    ? value
    : undefined;
}
