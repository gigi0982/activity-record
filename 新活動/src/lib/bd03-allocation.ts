// 衛福部 LCMS「額度分配列表(QP-LISTQP110)」filterQp110 端點回傳資料的解析與比對。
// CSMS 需登入且擋跨域，無法由伺服器直接抓取；實務做法是在已登入的 LCMS 頁面用書籤工具列
// 取得 JSON 後貼回系統解析，因此這裡只負責「解析 + 比對長者」，不做任何對外連線。

export const CSMS_QP110_URL = 'https://csms.mohw.gov.tw/lcms/qp/listQp110';

export type Bd03AllocationRow = {
  caseNo: string | null;
  name: string;
  yyymm: number;
  periodLabel: string;
  ptype: string;
  price: number;
  caseStatus: string | null;
};

export type Bd03ElderCandidate = {
  id: string;
  name: string;
  caseNumber: string | null;
  siteId: string;
};

export type Bd03MatchedAllocation = Bd03AllocationRow & {
  elderId: string;
  elderName: string;
  siteId: string;
  matchedBy: 'caseNumber' | 'name';
};

export type Bd03UnmatchedAllocation = Bd03AllocationRow & {
  reason: 'notFound' | 'ambiguous';
  candidateNames: string[];
};

export type Bd03MatchResult = {
  matched: Bd03MatchedAllocation[];
  unmatched: Bd03UnmatchedAllocation[];
};

const ROW_ARRAY_KEYS = ['rows', 'data', 'list', 'items', 'records', 'result'];

/** 民國年月(11507)轉西元標籤(2026-07)。 */
export function rocYearMonthToLabel(yyymm: number): string {
  const rocYear = Math.floor(yyymm / 100);
  const month = yyymm % 100;
  return `${rocYear + 1911}-${String(month).padStart(2, '0')}`;
}

/** 民國年月(11507)→ 115年07月，方便對照衛福部畫面。 */
export function rocYearMonthToRocLabel(yyymm: number): string {
  const rocYear = Math.floor(yyymm / 100);
  const month = yyymm % 100;
  return `${rocYear}年${String(month).padStart(2, '0')}月`;
}

export function isValidRocYearMonth(value: unknown): value is number {
  if (typeof value !== 'number' || !Number.isInteger(value)) return false;
  const month = value % 100;
  const rocYear = Math.floor(value / 100);
  return rocYear >= 90 && rocYear <= 999 && month >= 1 && month <= 12;
}

function extractRows(parsed: unknown): unknown[] | null {
  if (Array.isArray(parsed)) return parsed;
  if (!parsed || typeof parsed !== 'object') return null;
  const record = parsed as Record<string, unknown>;
  for (const key of ROW_ARRAY_KEYS) {
    if (Array.isArray(record[key])) return record[key] as unknown[];
  }
  return null;
}

function toTrimmedString(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed === '' ? null : trimmed;
}

function toPrice(value: unknown): number | null {
  const numeric = typeof value === 'string' ? Number(value.replace(/,/g, '')) : value;
  if (typeof numeric !== 'number' || !Number.isFinite(numeric) || numeric < 0) return null;
  return numeric;
}

export type Bd03ParseResult =
  | { ok: true; rows: Bd03AllocationRow[]; skipped: number }
  | { ok: false; error: string };

/** 解析 filterQp110 回傳的 JSON；欄位不全或格式錯誤的列會被略過並回報筆數。 */
export function parseBd03AllocationJson(text: string): Bd03ParseResult {
  const trimmed = text.trim();
  if (!trimmed) return { ok: false, error: '請先貼上 filterQp110 回傳的 JSON 資料。' };

  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    return { ok: false, error: 'JSON 格式錯誤，請確認是否完整複製 filterQp110 的回傳內容。' };
  }

  const rawRows = extractRows(parsed);
  if (!rawRows) {
    return { ok: false, error: '找不到資料陣列（已嘗試 rows / data / list / items / records / result）。' };
  }
  if (rawRows.length === 0) {
    return { ok: false, error: 'JSON 解析成功，但沒有任何額度分配紀錄。' };
  }

  const rows: Bd03AllocationRow[] = [];
  let skipped = 0;

  for (const rawRow of rawRows) {
    if (!rawRow || typeof rawRow !== 'object') {
      skipped += 1;
      continue;
    }
    const record = rawRow as Record<string, unknown>;
    const name = toTrimmedString(record.name);
    const price = toPrice(record.price);
    const ptype = toTrimmedString(record.ptype);
    // 身分證字號(idno)刻意不解析、不保存，避免在本系統留存非必要的個資。
    if (!name || price === null || !ptype || !isValidRocYearMonth(record.yyymm)) {
      skipped += 1;
      continue;
    }

    rows.push({
      caseNo: toTrimmedString(record.caseno),
      name,
      yyymm: record.yyymm,
      periodLabel: rocYearMonthToLabel(record.yyymm),
      ptype,
      price,
      caseStatus: toTrimmedString(record.caseStatusCh),
    });
  }

  if (rows.length === 0) {
    return { ok: false, error: `共 ${skipped} 筆資料缺少必要欄位（name / yyymm / ptype / price），無法匯入。` };
  }

  return { ok: true, rows, skipped };
}

/**
 * 以個案編號優先、姓名次之比對長者。
 * 同名多筆且無個案編號可判斷時列為 ambiguous，交由人工確認，不猜測。
 */
export function matchAllocationsToElders(
  rows: Bd03AllocationRow[],
  elders: Bd03ElderCandidate[]
): Bd03MatchResult {
  const byCaseNumber = new Map<string, Bd03ElderCandidate[]>();
  const byName = new Map<string, Bd03ElderCandidate[]>();
  for (const elder of elders) {
    if (elder.caseNumber) {
      const key = elder.caseNumber.trim();
      byCaseNumber.set(key, [...(byCaseNumber.get(key) ?? []), elder]);
    }
    const nameKey = elder.name.trim();
    byName.set(nameKey, [...(byName.get(nameKey) ?? []), elder]);
  }

  const matched: Bd03MatchedAllocation[] = [];
  const unmatched: Bd03UnmatchedAllocation[] = [];

  for (const row of rows) {
    const caseMatches = row.caseNo ? byCaseNumber.get(row.caseNo) ?? [] : [];
    if (caseMatches.length === 1) {
      const elder = caseMatches[0];
      matched.push({
        ...row,
        elderId: elder.id,
        elderName: elder.name,
        siteId: elder.siteId,
        matchedBy: 'caseNumber',
      });
      continue;
    }

    const nameMatches = byName.get(row.name) ?? [];
    if (nameMatches.length === 1) {
      const elder = nameMatches[0];
      matched.push({
        ...row,
        elderId: elder.id,
        elderName: elder.name,
        siteId: elder.siteId,
        matchedBy: 'name',
      });
      continue;
    }

    unmatched.push({
      ...row,
      reason: nameMatches.length > 1 ? 'ambiguous' : 'notFound',
      candidateNames: nameMatches.map((elder) => elder.name),
    });
  }

  return { matched, unmatched };
}

/** 取每位長者最新分配年月的額度合計，用來同步 Elder.bd03Quota。 */
export function summarizeLatestQuotaByElder(
  allocations: Bd03MatchedAllocation[]
): Map<string, { yyymm: number; total: number }> {
  const latest = new Map<string, { yyymm: number; total: number }>();
  for (const allocation of allocations) {
    const current = latest.get(allocation.elderId);
    if (!current || allocation.yyymm > current.yyymm) {
      latest.set(allocation.elderId, { yyymm: allocation.yyymm, total: allocation.price });
    } else if (current.yyymm === allocation.yyymm) {
      current.total += allocation.price;
    }
  }
  return latest;
}

/** 產生單一長者的 CSMS 額度查詢連結，方便從長者主檔直接開啟核對。 */
export function buildCsmsQueryUrl(name: string): string {
  return `${CSMS_QP110_URL}?name=${encodeURIComponent(name.trim())}`;
}
