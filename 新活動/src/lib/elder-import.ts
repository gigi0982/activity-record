import readXlsxFile from 'read-excel-file/browser';
import { getSiteShortName } from '../config/sites';

export const TARGET_IMPORT_SHEET = '服務中個案清冊';

export type ElderImportRow = {
  caseNumber: string | null;
  name: string;
  birthDate: string | null;
  intakeDate: string | null;
  closureDate: string | null;
  closureReason: string | null;
  cmsLevel: string | null;
  cdrLevel: string | null;
  caseSource: string | null;
  followUpHospital: string | null;
  dynamicInterests: string[];
  staticInterests: string[];
  notes: string | null;
  isActive: boolean;
};

type Cell = string | number | boolean | Date | typeof Date | null | undefined;
type WorkbookSheet = {
  sheet: string;
  data: Cell[][];
};

function cleanText(value: Cell) {
  const text = value instanceof Date ? formatDateValue(value) : String(value ?? '');
  const trimmed = text.trim();
  if (!trimmed || trimmed === '/' || /^\\+$/.test(trimmed) || trimmed.toLowerCase() === 'na') return null;
  return trimmed;
}

function normalizeLevel(value: Cell) {
  const text = cleanText(value);
  if (!text) return null;
  return text.replace(/\.0$/, '');
}

function splitList(value: Cell) {
  const text = cleanText(value);
  if (!text) return [];
  return Array.from(
    new Set(
      text
        .split(/[、,，\n]/)
        .map((item) => item.trim())
        .filter(Boolean)
    )
  );
}

function formatDateValue(date: Date) {
  return date.toISOString().split('T')[0];
}

function excelSerialToDate(serial: number) {
  const utcDays = Math.floor(serial - 25569);
  const utcValue = utcDays * 86400;
  return new Date(utcValue * 1000);
}

function parseCompactRocDate(text: string) {
  const compact = text.replace(/\.0$/, '');
  if (!/^\d{6,7}$/.test(compact)) return null;
  const rawYear = Number(compact.slice(0, -4));
  const rawMonth = Number(compact.slice(-4, -2));
  const rawDay = Number(compact.slice(-2));
  if (!rawYear || !rawMonth || !rawDay) return null;
  const year = rawYear + 1911;
  const candidate = new Date(Date.UTC(year, rawMonth - 1, rawDay));
  if (
    candidate.getUTCFullYear() !== year ||
    candidate.getUTCMonth() !== rawMonth - 1 ||
    candidate.getUTCDate() !== rawDay
  ) {
    return null;
  }
  return formatDateValue(candidate);
}

export function parseFlexibleDate(value: Cell) {
  if (value instanceof Date && !Number.isNaN(value.getTime())) return formatDateValue(value);
  if (typeof value === 'number' && Number.isFinite(value)) {
    const compactRocDate = parseCompactRocDate(String(value));
    if (compactRocDate) return compactRocDate;
    if (value > 10000) return formatDateValue(excelSerialToDate(value));
  }
  const text = cleanText(value);
  if (!text) return null;
  const dateOnly = text.split(/\s+/)[0];
  const compactRocDate = parseCompactRocDate(dateOnly);
  if (compactRocDate) return compactRocDate;
  const normalized = dateOnly.replace(/[.]/g, '/').replace(/-/g, '/');
  const parts = normalized.split('/').map((part) => part.trim());
  if (parts.length < 3) return null;
  const [rawYear, rawMonth, rawDay] = parts.map(Number);
  if (!rawYear || !rawMonth || !rawDay) return null;
  const year = rawYear < 1911 ? rawYear + 1911 : rawYear;
  const candidate = new Date(Date.UTC(year, rawMonth - 1, rawDay));
  if (
    candidate.getUTCFullYear() !== year ||
    candidate.getUTCMonth() !== rawMonth - 1 ||
    candidate.getUTCDate() !== rawDay
  ) {
    return null;
  }
  return formatDateValue(candidate);
}

function buildHeaderIndex(headerRow: Cell[]) {
  const map = new Map<string, number>();
  headerRow.forEach((cell, index) => {
    const key = cleanText(cell);
    if (key) {
      map.set(key, index);
      map.set(normalizeHeader(key), index);
    }
  });
  return map;
}

function normalizeHeader(value: string) {
  return value.replace(/\s+/g, '').replace(/[：:]/g, '');
}

function getCell(row: Cell[], headers: Map<string, number>, ...names: string[]) {
  const index = names.reduce<number | undefined>((matchedIndex, name) => {
    if (matchedIndex !== undefined) return matchedIndex;
    return headers.get(name) ?? headers.get(normalizeHeader(name));
  }, undefined);
  return index === undefined ? null : row[index];
}

function hasHeader(headers: Map<string, number>, ...names: string[]) {
  return names.some((name) => headers.has(name) || headers.has(normalizeHeader(name)));
}

function findHeaderRow(rows: Cell[][]) {
  const maxScanRows = Math.min(rows.length, 12);
  for (let index = 0; index < maxScanRows; index += 1) {
    const headers = buildHeaderIndex(rows[index] || []);
    if (hasHeader(headers, '個案姓名', '姓名', '長者姓名', '案主姓名')) {
      return { index, headers };
    }
  }
  return null;
}

function isActiveRosterSheet(sheetName: string) {
  return /服務中|目前服務|在案|收案/.test(sheetName) && !/結案|已結案/.test(sheetName);
}

function extractSheetRocYear(sheetName: string) {
  const match = sheetName.match(/(?:^|[^\d])(\d{2,3})年/);
  return match ? Number(match[1]) : -1;
}

function rankRosterSheet(sheetName: string, siteShortName: string | null) {
  return {
    siteMatched: siteShortName ? Number(sheetName.includes(siteShortName)) : 0,
    activeMatched: Number(isActiveRosterSheet(sheetName)),
    exactServiceSheet: Number(/\(\s*\d*\s*服務中\s*\)/.test(sheetName) || /服務中/.test(sheetName)),
    year: extractSheetRocYear(sheetName),
  };
}

function pickRosterSheet(sheets: WorkbookSheet[], siteId?: string) {
  const candidates = sheets
    .map((sheet) => {
      const header = findHeaderRow(sheet.data);
      if (!header) return null;
      return { ...sheet, header };
    })
    .filter((sheet): sheet is WorkbookSheet & { header: NonNullable<ReturnType<typeof findHeaderRow>> } => Boolean(sheet));

  if (candidates.length === 0) {
    throw new Error(`找不到長者清冊分頁，可用分頁：${sheets.map((sheet) => sheet.sheet).join('、') || '無'}`);
  }

  const siteShortName = siteId ? getSiteShortName(siteId) : null;
  return [...candidates].sort((left, right) => {
    const leftRank = rankRosterSheet(left.sheet, siteShortName);
    const rightRank = rankRosterSheet(right.sheet, siteShortName);
    return (
      rightRank.siteMatched - leftRank.siteMatched ||
      rightRank.activeMatched - leftRank.activeMatched ||
      rightRank.year - leftRank.year ||
      rightRank.exactServiceSheet - leftRank.exactServiceSheet ||
      left.sheet.localeCompare(right.sheet)
    );
  })[0];
}

function buildNotes(row: Cell[], headers: Map<string, number>) {
  const noteFields = [
    [['服務狀態', '狀態'], '服務狀態'],
    [['曾任工作', '職業'], '曾任工作'],
    [['失智症類型', '失智類型'], '失智症類型'],
    [['失智程度/極輕、輕、中、重', '失智程度'], '失智程度'],
    [['參與時段', '上課時段'], '參與時段'],
    [['居住狀態', '同住情形'], '居住狀態'],
    [['個案特性', '特性'], '個案特性'],
  ] as const;
  const notes = noteFields
    .map(([columns, label]) => {
      const value = cleanText(getCell(row, headers, ...columns));
      return value ? `${label}：${value}` : null;
    })
    .filter(Boolean);
  return notes.length ? notes.join('\n') : null;
}

export async function parseElderWorkbook(input: Blob | ArrayBuffer, siteId?: string) {
  let sheets: WorkbookSheet[];
  try {
    sheets = (await readXlsxFile(input)) as WorkbookSheet[];
  } catch {
    throw new Error('Excel 檔案讀取失敗，請確認檔案格式為 .xlsx');
  }
  return parseElderSheets(sheets, siteId);
}

export function parseElderSheets(sheets: WorkbookSheet[], siteId?: string) {
  const selectedSheet = pickRosterSheet(sheets, siteId);
  const { data: rows, sheet: sheetName, header } = selectedSheet;
  const headers = header.headers;

  const parsedRows: ElderImportRow[] = [];
  for (const row of rows.slice(header.index + 1)) {
    const name = cleanText(getCell(row, headers, '個案姓名', '姓名', '長者姓名', '案主姓名'));
    if (!name) continue;
    const staticInterests = [
      ...splitList(getCell(row, headers, '靜態興趣')),
      ...splitList(getCell(row, headers, '興趣')),
    ];
    parsedRows.push({
      caseNumber: cleanText(getCell(row, headers, '個案編號', '編號', '案號')),
      name,
      birthDate: parseFlexibleDate(getCell(row, headers, '出生日期', '出生年月日', '生日')),
      intakeDate: parseFlexibleDate(getCell(row, headers, '開案日期', '收案日期', '開案日', '收案日')),
      closureDate: parseFlexibleDate(getCell(row, headers, '結案日期')),
      closureReason: cleanText(getCell(row, headers, '結案原因')),
      cmsLevel: normalizeLevel(getCell(row, headers, 'CMS', 'CMS等級', 'CMS級數')),
      cdrLevel: normalizeLevel(getCell(row, headers, 'CDR分數', 'CDR(114)', 'CDR', 'CDR級數')),
      caseSource: cleanText(getCell(row, headers, '個案來源', '來源', '收案來源', '轉介來源')),
      followUpHospital: cleanText(getCell(row, headers, '確診醫院', '醫院', '診斷醫院', '追蹤醫院')),
      dynamicInterests: splitList(getCell(row, headers, '動態興趣')),
      staticInterests: Array.from(new Set(staticInterests)),
      notes: buildNotes(row, headers),
      isActive: true,
    });
  }

  return { sheetName, rows: parsedRows };
}

export function parseImportPayload(payload: string) {
  const parsed = JSON.parse(payload) as ElderImportRow[];
  if (!Array.isArray(parsed)) throw new Error('匯入資料格式錯誤');
  return parsed.map((row) => {
    if (!row.name || typeof row.name !== 'string') throw new Error('匯入資料缺少姓名');
    return {
      caseNumber: row.caseNumber || null,
      name: row.name.trim(),
      birthDate: row.birthDate || null,
      intakeDate: row.intakeDate || null,
      closureDate: row.closureDate || null,
      closureReason: row.closureReason || null,
      cmsLevel: row.cmsLevel || null,
      cdrLevel: row.cdrLevel || null,
      caseSource: row.caseSource || null,
      followUpHospital: row.followUpHospital || null,
      dynamicInterests: Array.isArray(row.dynamicInterests) ? row.dynamicInterests : [],
      staticInterests: Array.isArray(row.staticInterests) ? row.staticInterests : [],
      notes: row.notes || null,
      isActive: true,
    } satisfies ElderImportRow;
  });
}

export type ElderMatchCandidate = {
  id: string;
  name: string;
  caseNumber: string | null;
  birthDate: Date | string | null;
};

export type ElderMatchResolution =
  | { kind: 'create' }
  | { kind: 'update'; elderId: string; matchedBy: 'caseNumber' | 'nameBirthDate' | 'name' }
  | { kind: 'ambiguous'; candidateIds: string[] };

function sameDay(left: Date | string | null, right: Date | string | null) {
  if (!left || !right) return false;
  const leftText = typeof left === 'string' ? left.slice(0, 10) : left.toISOString().slice(0, 10);
  const rightText = typeof right === 'string' ? right.slice(0, 10) : right.toISOString().slice(0, 10);
  return leftText === rightText;
}

/**
 * 決定清冊列要對應到哪位長者。
 * 同名長者是實務常態，因此只在能唯一確認時才更新；無法確認就回報 ambiguous 交人工處理，
 * 絕不「取第一筆」以免把資料寫到同名的另一個人身上。
 */
export function resolveElderMatch(
  row: Pick<ElderImportRow, 'name' | 'caseNumber' | 'birthDate'>,
  candidates: ElderMatchCandidate[]
): ElderMatchResolution {
  if (row.caseNumber) {
    const byCaseNumber = candidates.filter((candidate) => candidate.caseNumber === row.caseNumber);
    if (byCaseNumber.length === 1) {
      return { kind: 'update', elderId: byCaseNumber[0].id, matchedBy: 'caseNumber' };
    }
    if (byCaseNumber.length > 1) {
      return { kind: 'ambiguous', candidateIds: byCaseNumber.map((candidate) => candidate.id) };
    }
  }

  const sameName = candidates.filter((candidate) => candidate.name === row.name);
  if (sameName.length === 0) return { kind: 'create' };

  if (row.birthDate) {
    const byBirthDate = sameName.filter((candidate) => sameDay(candidate.birthDate, row.birthDate));
    if (byBirthDate.length === 1) {
      return { kind: 'update', elderId: byBirthDate[0].id, matchedBy: 'nameBirthDate' };
    }
    if (byBirthDate.length > 1) {
      return { kind: 'ambiguous', candidateIds: byBirthDate.map((candidate) => candidate.id) };
    }
    // 同名但生日都對不上：可能是新的同名長者，建立新資料比覆蓋既有資料安全。
    return { kind: 'create' };
  }

  if (sameName.length === 1) {
    return { kind: 'update', elderId: sameName[0].id, matchedBy: 'name' };
  }
  return { kind: 'ambiguous', candidateIds: sameName.map((candidate) => candidate.id) };
}
