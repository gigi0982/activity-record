import { timingSafeEqual } from 'node:crypto';
import { NextResponse } from 'next/server';
import { writeAuditLog } from '@/lib/audit-log';
import {
  checkMemoryRateLimit,
  getClientIpFromHeaders,
  getUserAgentFromHeaders,
} from '@/lib/auth-security';
import { pushLineMessages } from '@/lib/line';

export const runtime = 'nodejs';

const MAX_TEXT_LENGTH = 200;
const MAX_DETAILS_LENGTH = 1000;
const MAX_RATE_LIMIT_ATTEMPTS = 20;
const RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;

interface AssignDriverBody {
  userId: string;
  driverName?: string;
  location: string;
  fee?: string | number;
  details?: string;
  date?: string;
}

type ValidatedAssignDriverBody = {
  userId: string;
  driverName?: string;
  location: string;
  fee?: string;
  details?: string;
  date?: string;
};

function secureCompare(value: string, expected: string) {
  const valueBuffer = Buffer.from(value);
  const expectedBuffer = Buffer.from(expected);
  if (valueBuffer.length !== expectedBuffer.length) return false;
  return timingSafeEqual(valueBuffer, expectedBuffer);
}

function getBearerToken(request: Request) {
  const authHeader = request.headers.get('authorization') || '';
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  return match?.[1]?.trim() || null;
}

function normalizeText(value: unknown, fieldName: string, maxLength = MAX_TEXT_LENGTH) {
  if (value === undefined || value === null) return undefined;
  const normalized = String(value).trim();
  if (!normalized) return undefined;
  if (normalized.length > maxLength) {
    throw new Error(`${fieldName} 長度不可超過 ${maxLength} 字`);
  }
  return normalized;
}

function validateAssignDriverBody(body: AssignDriverBody): ValidatedAssignDriverBody {
  const userId = normalizeText(body.userId, 'userId', 100);
  const location = normalizeText(body.location, 'location', 100);
  const driverName = normalizeText(body.driverName, 'driverName', 100);
  const details = normalizeText(body.details, 'details', MAX_DETAILS_LENGTH);
  const date = normalizeText(body.date, 'date', 50);
  const fee = normalizeText(body.fee, 'fee', 50);

  if (!userId) throw new Error('缺少 userId');
  if (!location) throw new Error('缺少工作據點 (location)');
  if (!/^U[a-fA-F0-9]{32}$/.test(userId)) throw new Error('userId 格式不正確');

  return { userId, driverName, location, fee, details, date };
}

// ── Flex Message：工作指派通知卡片 ───────────────────────────────────────────
function buildAssignmentCard({ driverName, location, fee, details, date }: Omit<ValidatedAssignDriverBody, 'userId'>) {
  const today = date ?? new Date().toLocaleDateString('zh-TW', { year: 'numeric', month: '2-digit', day: '2-digit', timeZone: 'Asia/Taipei' });
  const detailLines = (details ?? '').split('\n').filter(Boolean).slice(0, 20);

  return {
    type: 'flex',
    altText: `🚗 工作指派通知 - ${location}`,
    contents: {
      type: 'bubble',
      size: 'mega',
      header: {
        type: 'box',
        layout: 'vertical',
        backgroundColor: '#27AE60',
        paddingAll: '20px',
        contents: [
          { type: 'text', text: '🚗 工作指派通知', color: '#FFFFFF', size: 'lg', weight: 'bold' },
          { type: 'text', text: `指派日期：${today}`, color: '#D5F5E3', size: 'xs', margin: 'xs' },
        ],
      },
      body: {
        type: 'box',
        layout: 'vertical',
        spacing: 'sm',
        paddingAll: '20px',
        contents: [
          ...(driverName
            ? [{
                type: 'box', layout: 'horizontal',
                contents: [
                  { type: 'text', text: '👤 司機', size: 'sm', color: '#555555', flex: 2 },
                  { type: 'text', text: driverName, size: 'sm', color: '#333333', weight: 'bold', flex: 5, wrap: true },
                ],
              }]
            : []),
          {
            type: 'box', layout: 'horizontal', margin: 'sm',
            contents: [
              { type: 'text', text: '📍 據點', size: 'sm', color: '#555555', flex: 2 },
              { type: 'text', text: location, size: 'sm', color: '#333333', weight: 'bold', flex: 5, wrap: true },
            ],
          },
          {
            type: 'box', layout: 'horizontal', margin: 'sm',
            contents: [
              { type: 'text', text: '💰 費用', size: 'sm', color: '#555555', flex: 2 },
              { type: 'text', text: fee ? `NT$ ${fee}` : '待確認', size: 'sm', color: '#E74C3C', weight: 'bold', flex: 5 },
            ],
          },
          { type: 'separator', margin: 'md' },
          { type: 'text', text: '📝 工作明細', size: 'sm', color: '#333333', weight: 'bold', margin: 'md' },
          ...(detailLines.length > 0
            ? detailLines.map((line, i) => ({
                type: 'text', text: `• ${line.slice(0, MAX_TEXT_LENGTH)}`, size: 'sm', color: '#555555', wrap: true,
                margin: i === 0 ? 'sm' : 'xs',
              }))
            : [{ type: 'text', text: '管理員尚未填寫明細', size: 'sm', color: '#AAAAAA', margin: 'sm' }]),
        ],
      },
      footer: {
        type: 'box',
        layout: 'vertical',
        paddingAll: '16px',
        spacing: 'sm',
        contents: [
          {
            type: 'button',
            action: { type: 'message', label: '✅ 確認收到', text: '我已確認收到工作指派' },
            style: 'primary', color: '#27AE60', height: 'sm',
          },
          {
            type: 'button',
            action: { type: 'message', label: '❓ 有問題詢問', text: '我對工作指派有疑問' },
            style: 'secondary', height: 'sm',
          },
        ],
      },
    },
  };
}

// ── POST /api/line/assign-driver ─────────────────────────────────────────────
// Headers: Authorization: Bearer ${ASSIGN_DRIVER_API_SECRET}
// Body: { userId, driverName?, location, fee?, details?, date? }
export async function POST(request: Request) {
  const ipAddress = getClientIpFromHeaders(request.headers);
  const userAgent = getUserAgentFromHeaders(request.headers);
  const apiSecrets = [process.env.ASSIGN_DRIVER_API_SECRET, process.env.ASSIGN_DRIVER_API_SECRET_PREVIOUS]
    .map((value) => String(value || '').trim())
    .filter(Boolean);

  if (apiSecrets.length === 0) {
    return NextResponse.json({ error: 'ASSIGN_DRIVER_API_SECRET is not configured' }, { status: 503 });
  }

  const rateLimit = checkMemoryRateLimit({
    key: `assign-driver:${ipAddress}`,
    maxAttempts: MAX_RATE_LIMIT_ATTEMPTS,
    windowMs: RATE_LIMIT_WINDOW_MS,
  });
  if (!rateLimit.allowed) {
    await writeAuditLog({
      action: 'line.assign_driver.rate_limited',
      ipAddress,
      userAgent,
      metadata: { count: rateLimit.count },
      severity: 'warning',
    });
    return NextResponse.json(
      { error: '請求過於頻繁，請稍後再試' },
      { status: 429, headers: { 'Retry-After': String(rateLimit.retryAfterSeconds) } }
    );
  }

  const bearerToken = getBearerToken(request);
  if (!bearerToken || !apiSecrets.some((secret) => secureCompare(bearerToken, secret))) {
    await writeAuditLog({
      action: 'line.assign_driver.unauthorized',
      ipAddress,
      userAgent,
      severity: 'warning',
    });
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  let body: AssignDriverBody;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: '無效的 JSON 格式' }, { status: 400 });
  }

  let payload: ValidatedAssignDriverBody;
  try {
    payload = validateAssignDriverBody(body);
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : '請求格式錯誤' }, { status: 400 });
  }

  try {
    const card = buildAssignmentCard(payload);
    await pushLineMessages(payload.userId, [card], 'driver');
    await writeAuditLog({
      action: 'line.assign_driver.sent',
      ipAddress,
      userAgent,
      metadata: {
        driverName: payload.driverName,
        location: payload.location,
        fee: payload.fee,
        date: payload.date,
        detailsLength: payload.details?.length ?? 0,
        targetLineUserId: payload.userId,
      },
    });
    return NextResponse.json({ ok: true, message: '已成功傳送工作指派' });
  } catch (err) {
    console.error('[assign-driver]', err);
    await writeAuditLog({
      action: 'line.assign_driver.error',
      ipAddress,
      userAgent,
      metadata: { location: payload.location, targetLineUserId: payload.userId },
      severity: 'critical',
    });
    return NextResponse.json({ error: 'LINE 工作指派傳送失敗' }, { status: 500 });
  }
}
