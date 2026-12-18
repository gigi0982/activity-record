// 要用 universal 版：browser 版需要 DOMParser（伺服器沒有），node 版的 unzipper 相依在
// `next build --webpack` 會編譯失敗。
import readXlsxFile from 'read-excel-file/universal';
import { getSiteShortName } from '../config/sites';
import { archiveClosureRecord, archiveServicePeriod } from './elder-closure';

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
  /** 清冊內容有誤、整列不寫入的原因 */
  rowError: string | null;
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
  const date = readDateValue(value);
  // 打錯的民國數值（1150230）套日期格式後會變成 5049 年，超出合理年份一律視為無法辨識。
  return date && date >= '1900' && date < '2101' ? date : null;
}

// 日期與結案原因欄只填這些視為空白；1899-12-30 是公式算出 0 又套日期格式。
const BLANK_PLACEHOLDER = /^(0|無|[-－–—]+|1899-12-30)$/;

function readDateValue(value: Cell) {
  if (value instanceof Date && !Number.isNaN(value.getTime())) return formatDateValue(value);
  if (typeof value === 'number' && Number.isFinite(value)) {
    const compactRocDate = parseCompactRocDate(String(value));
    if (compactRocDate) return compactRocDate;
    // 上限約西元 2119 年：更大的數字不是 Excel 日期序號（多半是打錯的民國日期）。
    if (value > 10000 && value < 80000) return formatDateValue(excelSerialToDate(value));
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

function isClosedSheet(sheetName: string) {
  return /(?<!未)結案/.test(sheetName);
}

function isActiveRosterSheet(sheetName: string) {
  return /服務中|目前服務|在案|收案/.test(sheetName);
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

  // 結案名單通常沒有結案日期欄，匯入會把結案長者改回在案，整個分頁排除。
  const openSheets = candidates.filter((sheet) => !isClosedSheet(sheet.sheet));
  if (openSheets.length === 0) {
    throw new Error(`只找到結案分頁（${candidates.map((sheet) => sheet.sheet).join('、')}），結案分頁不會匯入；請上傳含服務中清冊分頁的檔案`);
  }

  const siteShortName = siteId ? getSiteShortName(siteId) : null;
  return openSheets.sort((left, right) => {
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

export async function parseElderWorkbook(input: Blob, siteId?: string) {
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
    const badDates: string[] = [];
    const readDate = (label: string, ...names: string[]) => {
      const cell = getCell(row, headers, ...names);
      const text = cleanText(cell);
      if (!text || BLANK_PLACEHOLDER.test(text)) return null;
      const date = parseFlexibleDate(cell);
      if (!date) badDates.push(`${label}「${text}」`);
      return date;
    };
    const birthDate = readDate('出生日期', '出生日期', '出生年月日', '生日');
    const intakeDate = readDate('收案日期', '開案日期', '收案日期', '開案日', '收案日');
    const closureDate = readDate('結案日期', '結案日期');
    const reasonText = cleanText(getCell(row, headers, '結案原因'));
    const reason = reasonText && !BLANK_PLACEHOLDER.test(reasonText) ? reasonText : null;
    const rowError = badDates.length
      ? `日期無法辨識，本列不會寫入：${badDates.join('、')}`
      : reason && !closureDate
        ? `有結案原因「${reason}」但沒有結案日期，本列不會寫入；請補上結案日期或清掉原因`
        : null;
    parsedRows.push({
      caseNumber: cleanText(getCell(row, headers, '個案編號', '編號', '案號')),
      name,
      birthDate,
      intakeDate,
      closureDate,
      closureReason: reason,
      cmsLevel: normalizeLevel(getCell(row, headers, 'CMS', 'CMS等級', 'CMS級數')),
      cdrLevel: normalizeLevel(getCell(row, headers, 'CDR分數', 'CDR(114)', 'CDR', 'CDR級數')),
      caseSource: cleanText(getCell(row, headers, '個案來源', '來源', '收案來源', '轉介來源')),
      followUpHospital: cleanText(getCell(row, headers, '確診醫院', '醫院', '診斷醫院', '追蹤醫院')),
      dynamicInterests: splitList(getCell(row, headers, '動態興趣')),
      staticInterests: Array.from(new Set(staticInterests)),
      notes: buildNotes(row, headers),
      isActive: true,
      rowError,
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
      rowError: row.rowError || null,
    } satisfies ElderImportRow;
  });
}

/** 匯入列沒有結案日期時，現有長者會變回在案；結案或停用中的長者要在預覽提醒。 */
export function reopenWarning(
  elder: { isActive: boolean; closureDate: Date | null; closureReason: string | null },
  row: Pick<ElderImportRow, 'intakeDate' | 'closureDate'>
) {
  if (row.closureDate) return null;
  if (elder.closureDate || elder.closureReason) {
    const record = [
      elder.closureDate && `結案日 ${formatDateValue(elder.closureDate)}`,
      elder.closureReason && `原因：${elder.closureReason}`,
    ]
      .filter(Boolean)
      .join('，');
    const restarted = elder.closureDate && row.intakeDate && row.intakeDate > formatDateValue(elder.closureDate);
    const history = restarted
      ? '原服務期間保留供過去的報表使用'
      : '清冊沒有晚於結案日的收案日期，過去的報表會視為一直在案';
    return `目前已結案（${record}），匯入後會改回在案，原結案紀錄移到個案備註；${history}`;
  }
  return elder.isActive ? null : '目前已停用或刪除，匯入後會重新出現在名單';
}

export type ElderMatchCandidate = {
  id: string;
  name: string;
  caseNumber: string | null;
  birthDate: Date | string | null;
  isActive?: boolean;
};

export type ElderMatchResolution =
  | { kind: 'create' }
  | { kind: 'update'; elderId: string; matchedBy: 'caseNumber' | 'nameBirthDate' | 'name' }
  | { kind: 'ambiguous'; candidateIds: string[]; reason?: string }
  | { kind: 'invalid' };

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
      // 案號對到甲、姓名（同名時看生日）卻指向另一位長者乙：其中一邊登錯，交人工處理。
      const [matched] = byCaseNumber;
      const namedElsewhere = candidates.filter(
        (candidate) =>
          candidate !== matched &&
          candidate.name === row.name &&
          (matched.name !== row.name || (sameDay(candidate.birthDate, row.birthDate) && !sameDay(matched.birthDate, row.birthDate)))
      );
      if (namedElsewhere.length > 0) {
        return { kind: 'ambiguous', candidateIds: [byCaseNumber[0].id, ...namedElsewhere.map((candidate) => candidate.id)] };
      }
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

  // 只靠姓名時，案號互相矛盾就不能認定是同一人。
  if (sameName.length === 1 && !(row.caseNumber && sameName[0].caseNumber)) {
    return { kind: 'update', elderId: sameName[0].id, matchedBy: 'name' };
  }
  return { kind: 'ambiguous', candidateIds: sameName.map((candidate) => candidate.id) };
}

/**
 * 依序決定整份清冊每一列的處理方式，預覽與匯入共用。
 * 前面列要新增的長者以 `new:<列號>` 納入候選，前面列補上的案號與生日也套用到候選，
 * 讓同一份檔案內的重複列結果與分批匯入一致。
 */
export function planElderImport(
  rows: (Pick<ElderImportRow, 'name' | 'caseNumber' | 'birthDate'> & { rowError?: string | null; closureDate?: string | null })[],
  existing: ElderMatchCandidate[]
): ElderMatchResolution[] {
  const candidates = existing.map((candidate) => ({ ...candidate }));
  return rows.map((row, index): ElderMatchResolution => {
    // 有誤的列整列不寫入，也不能讓後面的列把它當成已新增的長者。
    if (row.rowError) return { kind: 'invalid' };
    const resolution = resolveElderMatch(row, candidates);
    const isActive = !row.closureDate;
    if (resolution.kind === 'create') {
      candidates.push({ id: `new:${index}`, name: row.name, caseNumber: row.caseNumber, birthDate: row.birthDate, isActive });
    } else if (resolution.kind === 'update') {
      const target = candidates.find((candidate) => candidate.id === resolution.elderId)!;
      // 返案會讓這位長者重新佔用案號。有案號的列只會對到持有者本人，所以只有返案可能造成兩筆同號在案。
      const caseNumber = row.caseNumber || target.caseNumber;
      if (isActive && target.isActive === false && caseNumber) {
        const holder = candidates.find((candidate) => candidate !== target && candidate.isActive && candidate.caseNumber === caseNumber);
        if (holder) {
          return {
            kind: 'ambiguous',
            candidateIds: [target.id, holder.id],
            reason: `返案會和在案長者「${holder.name}」的個案編號 ${caseNumber} 重複`,
          };
        }
      }
      target.isActive = isActive;
      target.caseNumber = row.caseNumber || target.caseNumber;
      target.birthDate = row.birthDate || target.birthDate;
    }
    return resolution;
  });
}

/** 匯入時需要讀回的長者主檔欄位。 */
export type ElderImportTarget = ElderMatchCandidate & {
  birthDate: Date | null;
  intakeDate: Date | null;
  closureDate: Date | null;
  closureReason: string | null;
  closureNotes: string | null;
  cmsLevel: string | null;
  cdrLevel: string | null;
  caseSource: string | null;
  followUpHospital: string | null;
  dynamicInterests: string[];
  staticInterests: string[];
  notes: string | null;
  isActive: boolean;
  serviceHistory?: unknown;
};

/**
 * 每一列的比對結果與返案提醒；網頁預覽與命令列共用。返案與否看的是套用前面各列之後的狀態。
 * holdReopen：會返案的列不寫入（命令列沒有確認畫面），它也就不會改變後面列看到的狀態。
 */
export function reviewElderImport(rows: ElderImportRow[], existing: ElderImportTarget[], holdReopen = false) {
  const original = new Map(existing.map((elder) => [elder.id, elder]));
  const latest = new Map(original);
  return planElderImport(rows, existing).map((resolution, index) => {
    if (resolution.kind !== 'create' && resolution.kind !== 'update') return { resolution, reopen: null };
    const row = rows[index];
    const key = resolution.kind === 'update' ? resolution.elderId : `new:${index}`;
    const before = latest.get(key) ?? null;
    let reopen = before ? reopenWarning(before, row) : null;
    const stored = original.get(key);
    if (reopen && reopen !== (stored ? reopenWarning(stored, row) : null)) {
      reopen = reopen.replace(/^目前/, '套用同一份清冊前面的列後');
    }
    if (!reopen || !holdReopen) {
      latest.set(key, { ...before, id: key, name: before?.name ?? row.name, ...elderImportData(row, before) });
    }
    return { resolution, reopen };
  });
}

function toDate(value: string | null) {
  return value ? new Date(`${value}T00:00:00.000Z`) : null;
}

function mergeUnique(current: string[], incoming: string[]) {
  return Array.from(new Set([...current, ...incoming].map((item) => item.trim()).filter(Boolean)));
}

function mergeNotes(current: string | null, incoming: string | null) {
  if (!incoming) return current;
  if (!current) return incoming;
  if (current.includes(incoming)) return current;
  return `${current}\n\n匯入補充：\n${incoming}`;
}

/** 一列清冊要寫入長者主檔的欄位；existing 為 null 表示新增。清冊沒填的欄位保留原值。 */
export function elderImportData(row: ElderImportRow, existing: ElderImportTarget | null) {
  const closureDate = toDate(row.closureDate);
  // 沒有結案日期代表在案：結案欄位要整組清空（只留備註會讓主檔表單要求結案日期而無法儲存）。
  const notes = existing && !closureDate ? archiveClosureRecord(existing.notes, existing) : existing?.notes ?? null;
  const intakeDate = toDate(row.intakeDate) || existing?.intakeDate || null;
  const serviceHistory = existing ? archiveServicePeriod(existing, { intakeDate, closureDate }) : undefined;
  return {
    ...(serviceHistory ? { serviceHistory } : {}),
    caseNumber: row.caseNumber || existing?.caseNumber || null,
    intakeDate,
    closureDate,
    // 有結案日期但清冊沒填原因時保留原本的。
    closureReason: closureDate ? row.closureReason || existing?.closureReason || null : null,
    closureNotes: closureDate ? existing?.closureNotes ?? null : null,
    birthDate: toDate(row.birthDate) || existing?.birthDate || null,
    cmsLevel: row.cmsLevel || existing?.cmsLevel || null,
    cdrLevel: row.cdrLevel || existing?.cdrLevel || null,
    caseSource: row.caseSource || existing?.caseSource || null,
    followUpHospital: row.followUpHospital || existing?.followUpHospital || null,
    dynamicInterests: mergeUnique(existing?.dynamicInterests ?? [], row.dynamicInterests),
    staticInterests: mergeUnique(existing?.staticInterests ?? [], row.staticInterests),
    notes: mergeNotes(notes, row.notes),
    isActive: !closureDate,
  };
}

/**
 * 依規劃逐列寫入，網頁與命令列共用；資料庫操作由呼叫端提供。
 * held 是呼叫端決定不寫入的列號。回傳因清冊有誤或無法辨識而略過的列。
 */
export async function applyElderImport<T extends ElderImportTarget>(
  rows: ElderImportRow[],
  existing: T[],
  store: {
    create: (name: string, data: ReturnType<typeof elderImportData>) => Promise<T>;
    update: (id: string, data: ReturnType<typeof elderImportData>) => Promise<T>;
  },
  held: ReadonlySet<number> = new Set()
) {
  const plan = planElderImport(rows, existing);
  const byKey = new Map(existing.map((elder) => [elder.id, elder]));
  const skipped: { row: ElderImportRow; reason: string }[] = [];

  for (const [index, row] of rows.entries()) {
    const resolution = plan[index];
    if (resolution.kind === 'invalid' || resolution.kind === 'ambiguous') {
      skipped.push({ row, reason: resolution.kind === 'invalid' ? row.rowError! : resolution.reason ?? '同名無法辨識' });
      continue;
    }
    if (held.has(index)) continue;
    // 同一份清冊的後續列用同一個鍵讀回最新內容；本次新增的長者鍵是 new:<列號>。
    const key = resolution.kind === 'update' ? resolution.elderId : `new:${index}`;
    const before = byKey.get(key) ?? null;
    const data = elderImportData(row, before);
    byKey.set(key, before ? await store.update(before.id, data) : await store.create(row.name, data));
  }

  return skipped;
}
