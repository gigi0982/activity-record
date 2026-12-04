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
  /** 已結案。呼叫端須先排除已刪除（停用且無結案日期）的長者。 */
  isClosed: boolean;
};

export type Bd03MatchedAllocation = Bd03AllocationRow & {
  elderId: string;
  elderName: string;
  siteId: string;
  isClosed: boolean;
  matchedBy: 'caseNumber' | 'name';
};

export type Bd03UnmatchedReason = 'notFound' | 'ambiguous' | 'closedNameOnly' | 'caseMismatch' | 'caseNameConflict';

export const BD03_UNMATCHED_REASON_LABELS: Record<Bd03UnmatchedReason, string> = {
  notFound: '系統查無此長者',
  ambiguous: '待核對：符合的長者不只一位（含已結案），請確認主檔個案編號',
  closedNameOnly: '待核對：同名長者已結案，需以個案編號確認',
  caseMismatch: '待核對：同名長者的個案編號不同',
  caseNameConflict: '待核對：個案編號與姓名指向不同長者',
};

export type Bd03UnmatchedAllocation = Bd03AllocationRow & {
  reason: Bd03UnmatchedReason;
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
  const text = typeof value === 'string' ? value.replace(/,/g, '').trim() : value;
  // Number('') 是 0：空白代表缺值，不能拿去覆蓋既有額度。
  if (text === '') return null;
  const numeric = typeof text === 'string' ? Number(text) : text;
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

/** 兩個案號的字母／數字排列相同，代表出自同一套編號（衛福部案號 vs 據點自編號則不同）。 */
function isSameCaseNumberFormat(a: string, b: string) {
  const shape = (value: string) => value.trim().replace(/[A-Za-z]/g, 'A').replace(/\d/g, '9');
  return shape(a) === shape(b);
}

/**
 * 以個案編號優先（含已結案者）、姓名次之比對長者。無法唯一確認歸屬時列為待核對，不猜測：
 * 只靠姓名時，不寫給已結案者、不寫給同一套編號但案號不同的人，同名（含已結案）多位也不寫。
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
  const accept = (row: Bd03AllocationRow, elder: Bd03ElderCandidate, matchedBy: 'caseNumber' | 'name') =>
    matched.push({
      ...row,
      elderId: elder.id,
      elderName: elder.name,
      siteId: elder.siteId,
      isClosed: elder.isClosed,
      matchedBy,
    });
  const reject = (row: Bd03AllocationRow, reason: Bd03UnmatchedReason, candidates: Bd03ElderCandidate[]) =>
    unmatched.push({ ...row, reason, candidateNames: candidates.map((elder) => elder.name) });

  for (const row of rows) {
    const caseMatches = row.caseNo ? byCaseNumber.get(row.caseNo) ?? [] : [];
    if (caseMatches.length > 0) {
      const sameName = caseMatches.filter((elder) => elder.name.trim() === row.name);
      // 案號對到甲、姓名卻是另一位長者乙：其中一邊登錯，不能猜。（只是姓名打錯字時沒有乙，照案號寫入。）
      const namedElsewhere = byName.get(row.name) ?? [];
      if (sameName.length === 0 && namedElsewhere.length > 0) {
        reject(row, 'caseNameConflict', [...caseMatches, ...namedElsewhere]);
        continue;
      }
      const pool = sameName.length > 0 ? sameName : caseMatches;
      // 同案號有多筆（例如重新收案另建主檔）時，以唯一在案的那筆為準。
      const open = pool.filter((elder) => !elder.isClosed);
      const chosen = open.length === 1 ? open[0] : pool.length === 1 ? pool[0] : null;
      if (chosen) accept(row, chosen, 'caseNumber');
      else reject(row, 'ambiguous', pool);
      continue;
    }

    const nameMatches = byName.get(row.name) ?? [];
    const [only] = nameMatches;
    if (!only) reject(row, 'notFound', nameMatches);
    else if (nameMatches.length > 1) reject(row, 'ambiguous', nameMatches);
    else if (only.isClosed) reject(row, 'closedNameOnly', nameMatches);
    else if (row.caseNo && only.caseNumber && isSameCaseNumberFormat(row.caseNo, only.caseNumber)) {
      reject(row, 'caseMismatch', nameMatches);
    } else accept(row, only, 'name');
  }

  return { matched, unmatched };
}

/** 服務月份 YYYY-MM → 民國年月（2026-07 → 11507）。 */
export function monthToRocYearMonth(month: string): number {
  const [year, monthNumber] = month.split('-').map(Number);
  return (year - 1911) * 100 + monthNumber;
}

/**
 * 首次匯入會覆寫主檔額度，匯入前的原值另存成年月 0 的分配紀錄，供更早的月份計費。
 * price 欄位必填且匯入金額不會是負數，因此用 -1 表示主檔原本沒填額度。
 */
export const BD03_BASELINE_YYYMM = 0;
export const BD03_BASELINE_TYPE = '匯入前主檔額度';

export function bd03BaselinePrice(masterQuota: unknown) {
  return masterQuota === null || masterQuota === undefined ? -1 : Number(masterQuota);
}

/**
 * 服務月份適用的 BD03 額度：加總該月的匯入分配；該月沒有匯入就沿用之前最近一次匯入的月份；
 * 這個月以前完全沒有匯入紀錄時，才用長者主檔上的額度。
 */
export function resolveBd03Quota(
  allocations: { yyymm: number; price: unknown }[],
  yyymm: number,
  masterQuota: number | null
): number | null {
  const applicable = allocations.filter((allocation) => allocation.yyymm <= yyymm);
  if (applicable.length === 0) return masterQuota;
  const latest = Math.max(...applicable.map((allocation) => allocation.yyymm));
  const total = applicable
    .filter((allocation) => allocation.yyymm === latest)
    .reduce((sum, allocation) => sum + Number(allocation.price), 0);
  return total < 0 ? null : total;
}

/** 取每位長者最新分配年月的額度合計，用來同步 Elder.bd03Quota。 */
export function summarizeLatestQuotaByElder(
  allocations: { elderId: string; yyymm: number; price: number }[]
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
