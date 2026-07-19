function buildUtcDate(year: number, month: number, day: number, label: string) {
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    throw new Error(`${label}格式錯誤`);
  }
  return date;
}

function parseCompactDate(raw: string) {
  if (!/^\d{6,8}$/.test(raw)) return null;
  if (raw.length === 8) {
    return {
      year: Number(raw.slice(0, 4)),
      month: Number(raw.slice(4, 6)),
      day: Number(raw.slice(6, 8)),
    };
  }
  return {
    year: Number(raw.slice(0, raw.length - 4)),
    month: Number(raw.slice(-4, -2)),
    day: Number(raw.slice(-2)),
  };
}

export function parseDateInput(rawValue: string, label: string): Date | null {
  const raw = rawValue.trim();
  if (!raw) return null;

  const compact = parseCompactDate(raw.replace(/[^\d]/g, ''));
  if (compact) {
    const normalizedYear = compact.year < 1911 ? compact.year + 1911 : compact.year;
    return buildUtcDate(normalizedYear, compact.month, compact.day, label);
  }

  const normalized = raw.replace(/[.]/g, '/').replace(/-/g, '/');
  const parts = normalized.split('/').map((part) => part.trim()).filter(Boolean);
  if (parts.length !== 3) throw new Error(`${label}格式錯誤`);

  const [rawYear, rawMonth, rawDay] = parts.map(Number);
  if (!rawYear || !rawMonth || !rawDay) throw new Error(`${label}格式錯誤`);

  const year = rawYear < 1911 ? rawYear + 1911 : rawYear;
  return buildUtcDate(year, rawMonth, rawDay, label);
}

export function formatDateInput(date: Date | string | null | undefined): string {
  if (!date) return '';
  if (typeof date === 'string') return date;
  return date.toISOString().split('T')[0];
}

export function startOfUtcDay(date: Date): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
}
