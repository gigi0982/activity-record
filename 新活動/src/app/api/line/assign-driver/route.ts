import { NextResponse } from 'next/server';
import { pushLineMessages } from '@/lib/line';

export const runtime = 'nodejs';

interface AssignDriverBody {
  userId: string;
  driverName?: string;
  location: string;
  fee?: string | number;
  details?: string;
  date?: string;
}

// ── Flex Message：工作指派通知卡片 ───────────────────────────────────────────
function buildAssignmentCard({ driverName, location, fee, details, date }: Omit<AssignDriverBody, 'userId'>) {
  const today = date ?? new Date().toLocaleDateString('zh-TW', { year: 'numeric', month: '2-digit', day: '2-digit' });
  const detailLines = (details ?? '').split('\n').filter(Boolean);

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
                type: 'text', text: `• ${line}`, size: 'sm', color: '#555555', wrap: true,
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
// Body: { userId, driverName?, location, fee?, details?, date? }
export async function POST(request: Request) {
  let body: AssignDriverBody;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: '無效的 JSON 格式' }, { status: 400 });
  }

  const { userId, driverName, location, fee, details, date } = body;

  if (!userId)   return NextResponse.json({ error: '缺少 userId' }, { status: 400 });
  if (!location) return NextResponse.json({ error: '缺少工作據點 (location)' }, { status: 400 });

  try {
    const card = buildAssignmentCard({ driverName, location, fee, details, date });
    await pushLineMessages(userId, [card]);
    return NextResponse.json({ ok: true, message: `已成功傳送工作指派給 ${userId}` });
  } catch (err) {
    const message = err instanceof Error ? err.message : '未知錯誤';
    console.error('[assign-driver]', err);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
