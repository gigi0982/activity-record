import { createHmac } from 'crypto';
import { NextResponse } from 'next/server';
import { pushLineMessages } from '@/lib/line';

export const runtime = 'nodejs';

// ── 簽名驗證 ────────────────────────────────────────────────────────────────
function verifySignature(body: string, signature: string): boolean {
  const secret = process.env.LINE_CHANNEL_SECRET;
  if (!secret) return false;
  const digest = createHmac('sha256', secret).update(body).digest('base64');
  return digest === signature;
}

// ── Flex Message：歡迎卡片（顯示 User ID）───────────────────────────────────
function buildWelcomeCard(userId: string) {
  return {
    type: 'flex',
    altText: '🚗 歡迎加入司機載客通知系統',
    contents: {
      type: 'bubble',
      size: 'mega',
      header: {
        type: 'box',
        layout: 'vertical',
        backgroundColor: '#1A73E8',
        paddingAll: '20px',
        contents: [
          { type: 'text', text: '🚗 司機載客通知系統', color: '#FFFFFF', size: 'lg', weight: 'bold' },
          { type: 'text', text: '歡迎加入！', color: '#DDEEFF', size: 'sm', margin: 'xs' },
        ],
      },
      body: {
        type: 'box',
        layout: 'vertical',
        spacing: 'md',
        paddingAll: '20px',
        contents: [
          { type: 'text', text: '您的 LINE User ID', size: 'sm', color: '#555555', weight: 'bold' },
          {
            type: 'box',
            layout: 'vertical',
            backgroundColor: '#F0F4FF',
            cornerRadius: '8px',
            paddingAll: '14px',
            margin: 'sm',
            contents: [
              { type: 'text', text: userId, size: 'xs', color: '#1A73E8', wrap: true, weight: 'bold' },
            ],
          },
          { type: 'separator', margin: 'md' },
          { type: 'text', text: '📋 下一步', size: 'sm', color: '#333333', weight: 'bold', margin: 'md' },
          {
            type: 'text',
            text: '請將上方 User ID 提供給管理員，管理員將為您指定工作據點、費用及明細。',
            size: 'sm', color: '#666666', wrap: true, margin: 'sm',
          },
          {
            type: 'text',
            text: '指派完成後，系統將主動通知您。',
            size: 'xs', color: '#999999', wrap: true, margin: 'xs',
          },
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
            action: {
              type: 'message',
              label: '📤 發送 ID 給管理員',
              text: `【登記申請】\n我的 LINE User ID：\n${userId}`,
            },
            style: 'primary',
            color: '#27AE60',
            height: 'sm',
          },
          {
            type: 'button',
            action: { type: 'message', label: '🔍 再次查詢我的 ID', text: '我的id' },
            style: 'secondary',
            height: 'sm',
          },
        ],
      },
    },
  };
}

// ── Flex Message：User ID 查詢小卡 ──────────────────────────────────────────
function buildIdCard(userId: string) {
  return {
    type: 'flex',
    altText: '您的 LINE User ID',
    contents: {
      type: 'bubble',
      size: 'kilo',
      header: {
        type: 'box',
        layout: 'vertical',
        backgroundColor: '#1A73E8',
        paddingAll: '16px',
        contents: [
          { type: 'text', text: '🔑 您的 LINE User ID', color: '#FFFFFF', size: 'sm', weight: 'bold' },
        ],
      },
      body: {
        type: 'box',
        layout: 'vertical',
        paddingAll: '16px',
        contents: [
          {
            type: 'box',
            layout: 'vertical',
            backgroundColor: '#F0F4FF',
            cornerRadius: '8px',
            paddingAll: '12px',
            contents: [
              { type: 'text', text: userId, size: 'xs', color: '#1A73E8', wrap: true, weight: 'bold' },
            ],
          },
          { type: 'text', text: '按下按鈕可自動將 ID 傳送給管理員', size: 'xs', color: '#999999', wrap: true, margin: 'md' },
        ],
      },
      footer: {
        type: 'box',
        layout: 'vertical',
        paddingAll: '12px',
        contents: [
          {
            type: 'button',
            action: {
              type: 'message',
              label: '📤 發送給管理員',
              text: `【登記申請】\n我的 LINE User ID：\n${userId}`,
            },
            style: 'primary',
            color: '#27AE60',
            height: 'sm',
          },
        ],
      },
    },
  };
}

// ── 回覆訊息（Reply API）────────────────────────────────────────────────────
async function replyMessage(replyToken: string, messages: unknown[]) {
  const token = process.env.LINE_CHANNEL_ACCESS_TOKEN;
  if (!token) return;
  await fetch('https://api.line.me/v2/bot/message/reply', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ replyToken, messages }),
  });
}

// ── 事件處理 ─────────────────────────────────────────────────────────────────
async function handleEvent(event: Record<string, unknown>) {
  // 加入好友 → 傳送歡迎卡片
  if (event.type === 'follow') {
    const userId = (event.source as Record<string, string>)?.userId;
    if (userId) {
      await replyMessage(event.replyToken as string, [buildWelcomeCard(userId)]);
    }
    return;
  }

  // 文字訊息處理
  if (event.type === 'message') {
    const msg = event.message as Record<string, string>;
    if (msg?.type !== 'text') return;

    const userId = (event.source as Record<string, string>)?.userId;
    const text = (msg.text ?? '').trim().toLowerCase();
    const replyToken = event.replyToken as string;

    const idKeywords = ['我的id', '我的 id', 'id', 'myid', 'userid', 'user id', '查詢id'];
    if (idKeywords.some((k) => text.includes(k)) && userId) {
      await replyMessage(replyToken, [buildIdCard(userId)]);
      return;
    }

    // 按下「發送給管理員」按鈕觸發的訊息
    const rawText = (msg.text ?? '').trim();
    if (rawText.startsWith('【登記申請】') && userId) {
      await replyMessage(replyToken, [{
        type: 'text',
        text: `✅ 已收到！\n\n管理員將盡快為您設定工作據點與費用，完成後系統會主動通知您。\n\n您的 ID：\n${userId}`,
      }]);
      return;
    }

    if (text === '我已確認收到工作指派') {
      await replyMessage(replyToken, [{ type: 'text', text: '✅ 感謝確認！如有任何問題請隨時告知。' }]);
      return;
    }

    if (text === '我對工作指派有疑問') {
      await replyMessage(replyToken, [{ type: 'text', text: '請直接輸入您的問題，管理員將儘快回覆。' }]);
      return;
    }
  }
}

// ── GET：LINE Webhook 驗證用 ─────────────────────────────────────────────────
export async function GET() {
  return NextResponse.json({ status: 'LINE webhook ready' });
}

// ── POST：接收 LINE 事件 ──────────────────────────────────────────────────────
export async function POST(request: Request) {
  const signature = request.headers.get('x-line-signature') ?? '';
  const rawBody = await request.text();

  if (!verifySignature(rawBody, signature)) {
    return NextResponse.json({ error: 'Invalid signature' }, { status: 400 });
  }

  let body: { events?: Record<string, unknown>[] };
  try {
    body = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
  }

  if (Array.isArray(body.events)) {
    await Promise.allSettled(body.events.map(handleEvent));
  }

  return NextResponse.json({ ok: true });
}
