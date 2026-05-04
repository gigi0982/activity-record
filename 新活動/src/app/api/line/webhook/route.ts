import { createHmac } from 'crypto';
import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';

export const runtime = 'nodejs';

const OFFICIAL_LINE_URL = process.env.LINE_ADMIN_URL ?? 'https://line.me/ti/p/@079rshsc';

// ── 簽名驗證 ────────────────────────────────────────────────────────────────
function verifySignature(body: string, signature: string): boolean {
  const secret = process.env.LINE_CHANNEL_SECRET;
  if (!secret) return false;
  const digest = createHmac('sha256', secret).update(body).digest('base64');
  return digest === signature;
}

// ── 取得 LINE 用戶顯示名稱 ──────────────────────────────────────────────────
async function getLineDisplayName(userId: string): Promise<string | null> {
  const token = process.env.LINE_CHANNEL_ACCESS_TOKEN;
  if (!token) return null;
  try {
    const res = await fetch(`https://api.line.me/v2/bot/profile/${userId}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) return null;
    const data = await res.json() as { displayName?: string };
    return data.displayName ?? null;
  } catch {
    return null;
  }
}

// ── Flex Message：家屬歡迎卡片 ──────────────────────────────────────────────
function buildFamilyWelcomeCard(userId: string) {
  return {
    type: 'flex',
    altText: '🏥 歡迎加入長者健康通知系統',
    contents: {
      type: 'bubble',
      size: 'mega',
      header: {
        type: 'box',
        layout: 'vertical',
        backgroundColor: '#27AE60',
        paddingAll: '20px',
        contents: [
          { type: 'text', text: '🏥 長者健康通知系統', color: '#FFFFFF', size: 'lg', weight: 'bold' },
          { type: 'text', text: '家屬健康關懷服務', color: '#D5F5E3', size: 'sm', margin: 'xs' },
        ],
      },
      body: {
        type: 'box',
        layout: 'vertical',
        spacing: 'md',
        paddingAll: '20px',
        contents: [
          {
            type: 'box',
            layout: 'horizontal',
            backgroundColor: '#FFF9E6',
            cornerRadius: '8px',
            paddingAll: '12px',
            contents: [
              { type: 'text', text: '⚠️', size: 'lg', flex: 0 },
              {
                type: 'text',
                text: '此帳號為自動發送通知，無法回覆訊息。',
                size: 'sm', color: '#B7770D', wrap: true, margin: 'sm', weight: 'bold',
              },
            ],
          },
          {
            type: 'text',
            text: `如需與我們聯繫，請加入官方 LINE 帳號`,
            size: 'sm', color: '#555555', wrap: true, margin: 'md',
          },
          {
            type: 'button',
            action: { type: 'uri', label: '📞 聯絡官方 LINE 帳號', uri: OFFICIAL_LINE_URL },
            style: 'secondary',
            height: 'sm',
            margin: 'sm',
          },
          { type: 'separator', margin: 'md' },
          {
            type: 'text', text: '📋 此帳號提供服務', size: 'sm', color: '#333333', weight: 'bold', margin: 'md',
          },
          {
            type: 'box',
            layout: 'vertical',
            spacing: 'sm',
            margin: 'sm',
            contents: [
              { type: 'text', text: '🩺 長者血壓異常即時通知', size: 'sm', color: '#555555' },
              { type: 'text', text: '📊 每月定期健康狀態報告', size: 'sm', color: '#555555' },
              { type: 'text', text: '🔔 重要健康指標警示', size: 'sm', color: '#555555' },
            ],
          },
          { type: 'separator', margin: 'md' },
          { type: 'text', text: '您的 LINE User ID', size: 'sm', color: '#333333', weight: 'bold', margin: 'md' },
          {
            type: 'box',
            layout: 'vertical',
            backgroundColor: '#F0FFF4',
            cornerRadius: '8px',
            paddingAll: '14px',
            margin: 'sm',
            contents: [
              { type: 'text', text: userId, size: 'xs', color: '#27AE60', wrap: true, weight: 'bold' },
            ],
          },
          {
            type: 'text',
            text: '請按下方按鈕將 ID 傳送給工作人員，以便為您開通家屬通知服務。',
            size: 'xs', color: '#888888', wrap: true, margin: 'sm',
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
              label: '📤 傳送 ID 給工作人員',
              text: `【家屬登記】我的 LINE User ID：${userId}`,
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

// ── Flex Message：家屬 User ID 查詢小卡 ────────────────────────────────────
function buildFamilyIdCard(userId: string) {
  return {
    type: 'flex',
    altText: '您的 LINE User ID',
    contents: {
      type: 'bubble',
      size: 'kilo',
      header: {
        type: 'box',
        layout: 'vertical',
        backgroundColor: '#27AE60',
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
            backgroundColor: '#F0FFF4',
            cornerRadius: '8px',
            paddingAll: '12px',
            contents: [
              { type: 'text', text: userId, size: 'xs', color: '#27AE60', wrap: true, weight: 'bold' },
            ],
          },
          {
            type: 'text',
            text: '按下按鈕可自動將 ID 傳送給工作人員',
            size: 'xs', color: '#999999', wrap: true, margin: 'md',
          },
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
              label: '📤 傳送給工作人員',
              text: `【家屬登記】我的 LINE User ID：${userId}`,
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
  // 加入好友 → 傳送家屬歡迎卡片 + 儲存待確認登記
  if (event.type === 'follow') {
    const userId = (event.source as Record<string, string>)?.userId;
    if (userId) {
      // 先回覆歡迎卡片（replyToken 有時效）
      await replyMessage(event.replyToken as string, [buildFamilyWelcomeCard(userId)]);
      // 取得顯示名稱後儲存或更新待確認記錄
      const displayName = await getLineDisplayName(userId);
      await prisma.pendingFamilyRegistration.upsert({
        where: { lineUserId: userId },
        create: { lineUserId: userId, displayName, isLinked: false },
        update: { displayName, isLinked: false },
      });
    }
    return;
  }

  // 文字訊息處理
  if (event.type === 'message') {
    const msg = event.message as Record<string, string>;
    if (msg?.type !== 'text') return;

    const userId = (event.source as Record<string, string>)?.userId;
    const text = (msg.text ?? '').trim().toLowerCase();
    const rawText = (msg.text ?? '').trim();
    const replyToken = event.replyToken as string;

    // ★ 先檢查按鈕觸發的登記訊息（含「user id」，必須在 idKeywords 判斷之前）
    if (rawText.startsWith('【家屬登記】') && userId) {
      const displayName = await getLineDisplayName(userId);
      await prisma.pendingFamilyRegistration.upsert({
        where: { lineUserId: userId },
        create: { lineUserId: userId, displayName, isLinked: false, isAwaitingElderName: true },
        update: { displayName, isLinked: false, isAwaitingElderName: true },
      });
      await replyMessage(replyToken, [{
        type: 'text',
        text: `✅ 已收到您的登記申請！\n\n請問您要關注的長輩姓名是？\n（請直接回覆長輩的名字，例如：王小明）`,
      }]);
      return;
    }

    // 家屬回覆長輩姓名（isAwaitingElderName 狀態）
    if (userId) {
      const pending = await prisma.pendingFamilyRegistration.findUnique({
        where: { lineUserId: userId },
      });
      if (pending && !pending.isLinked && pending.isAwaitingElderName) {
        await prisma.pendingFamilyRegistration.update({
          where: { lineUserId: userId },
          data: { elderNameHint: rawText, isAwaitingElderName: false },
        });
        await replyMessage(replyToken, [{
          type: 'text',
          text: `✅ 感謝您！\n\n長輩姓名：${rawText}\n\n工作人員將盡快為您開通家屬健康通知服務。開通後您將收到長者健康狀態通知。`,
        }]);
        return;
      }
    }

    // 查詢 ID
    const idKeywords = ['我的id', '我的 id', 'id', 'myid', 'userid', 'user id', '查詢id'];
    if (idKeywords.some((k) => text.includes(k)) && userId) {
      await replyMessage(replyToken, [buildFamilyIdCard(userId)]);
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
