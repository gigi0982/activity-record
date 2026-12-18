import { NextResponse } from 'next/server';
import { writeAuditLog } from '@/lib/audit-log';
import { getClientIpFromHeaders, getUserAgentFromHeaders } from '@/lib/auth-security';
import { canAccessSite } from '@/lib/auth';
import { requireUser } from '@/lib/session';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  let user;
  try {
    user = await requireUser();
  } catch {
    return NextResponse.json({ success: false, message: '請先登入' }, { status: 401 });
  }

  let payload: {
    siteId?: string;
    filename?: string;
    targetType?: string;
    targetId?: string;
    metadata?: unknown;
  } | null = null;

  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ success: false, message: '下載紀錄格式錯誤' }, { status: 400 });
  }

  const siteId = String(payload?.siteId ?? user.siteId).trim();
  if (!siteId || !canAccessSite(user, siteId)) {
    return NextResponse.json({ success: false, message: '沒有權限記錄此下載' }, { status: 403 });
  }

  const filename = String(payload?.filename ?? '').trim().slice(0, 200);
  const targetType = String(payload?.targetType ?? 'file').trim().slice(0, 100) || 'file';
  const targetId = payload?.targetId ? String(payload.targetId).trim().slice(0, 200) : null;

  await writeAuditLog({
    action: 'file.download',
    siteId,
    user,
    targetType,
    targetId,
    ipAddress: getClientIpFromHeaders(request.headers),
    userAgent: getUserAgentFromHeaders(request.headers),
    metadata: {
      filename,
      ...(typeof payload?.metadata === 'object' && payload.metadata !== null ? payload.metadata : {}),
    },
  });

  return NextResponse.json({ success: true });
}
