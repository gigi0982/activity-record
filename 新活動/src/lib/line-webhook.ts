import { createHash, createHmac, timingSafeEqual } from 'crypto';
import { NextResponse } from 'next/server';
import { Prisma } from '@prisma/client';
import { writeAuditLog } from '@/lib/audit-log';
import { prisma } from '@/lib/prisma';
import { parseLineReceiptText } from '@/lib/line-receipt-draft';
import { lockLineBinding, parseLineBindingCodeInput } from '@/lib/line-binding-code';
import {
  ELDER_DOCUMENT_BUCKET,
  buildStorageObjectPath,
  isSupabaseStorageConfigured,
  parseDataUrl,
  toStorageRef,
  uploadToSupabaseStorage,
} from '@/lib/supabase-storage';

export type LineWebhookPurpose = 'family' | 'accounting';

export type LineChannelConfig = {
  purpose: LineWebhookPurpose;
  accessToken?: string;
  channelSecret?: string;
};

const OFFICIAL_LINE_URL =
  process.env.LINE_FAMILY_ADMIN_URL ?? process.env.LINE_ADMIN_URL ?? 'https://line.me/ti/p/@079rshsc';
const MAX_LINE_IMAGE_BYTES = 3 * 1024 * 1024;
const ACCOUNTING_TEXT_KEYWORDS = ['記帳', '發票', '收據', '支出', '收入', '補助', '自付'];

export function getFamilyLineChannelConfig(): LineChannelConfig {
  return {
    purpose: 'family',
    accessToken: process.env.LINE_FAMILY_CHANNEL_ACCESS_TOKEN,
    channelSecret: process.env.LINE_FAMILY_CHANNEL_SECRET,
  };
}

export function getAccountingLineChannelConfig(): LineChannelConfig {
  return {
    purpose: 'accounting',
    accessToken: process.env.LINE_ACCOUNTING_CHANNEL_ACCESS_TOKEN,
    channelSecret: process.env.LINE_ACCOUNTING_CHANNEL_SECRET,
  };
}

function verifySignature(body: string, signature: string, channelSecret: string | undefined): boolean {
  if (!channelSecret || !signature) return false;
  const digest = createHmac('sha256', channelSecret).update(body).digest('base64');
  const expected = Buffer.from(digest);
  const actual = Buffer.from(signature);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

async function getLineDisplayName(userId: string, accessToken: string | undefined): Promise<string | null> {
  if (!accessToken) return null;
  try {
    const res = await fetch(`https://api.line.me/v2/bot/profile/${userId}`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!res.ok) return null;
    const data = await res.json() as { displayName?: string };
    return data.displayName ?? null;
  } catch {
    return null;
  }
}

function getAccountingAllowlist() {
  return (process.env.LINE_ACCOUNTING_USER_IDS ?? '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
}

function canCreateAccountingDraft(userId: string | undefined) {
  if (!userId) return false;
  const allowlist = getAccountingAllowlist();
  return allowlist.includes(userId);
}

function buildUnauthorizedAccountingText(userId: string) {
  return `⚠️ 此 LINE 尚未開通發票暫存功能。\n\n請將以下 LINE User ID 加入後台環境變數 LINE_ACCOUNTING_USER_IDS 後再使用：\n${userId}\n\n為了避免家屬或陌生人誤寫財務資料，目前只接受白名單 LINE 建立待確認草稿。`;
}

function shouldCreateTextReceiptDraft(rawText: string) {
  const parsed = parseLineReceiptText(rawText);
  const normalizedText = rawText.trim().toLowerCase();
  const hasKeyword = ACCOUNTING_TEXT_KEYWORDS.some((keyword) => normalizedText.includes(keyword));
  return {
    parsed,
    shouldCreate: hasKeyword || Boolean(parsed.suggestedAmount && (parsed.suggestedCategory || parsed.suggestedSiteId)),
  };
}

async function fetchLineImageDataUrl(messageId: string, accessToken: string | undefined) {
  if (!accessToken) return null;

  const res = await fetch(`https://api-data.line.me/v2/bot/message/${messageId}/content`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) return null;

  const contentType = res.headers.get('content-type') ?? 'image/jpeg';
  if (!contentType.startsWith('image/')) return null;

  const buffer = Buffer.from(await res.arrayBuffer());
  if (buffer.byteLength === 0 || buffer.byteLength > MAX_LINE_IMAGE_BYTES) return null;

  return `data:${contentType};base64,${buffer.toString('base64')}`;
}

/** 由 LINE messageId 推導草稿主鍵：同一則訊息重送時由資料庫主鍵擋掉重複草稿（不需新增索引）。 */
export function buildLineDraftId(messageId: string) {
  const hex = createHash('sha256').update(`line-message:${messageId}`).digest('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-5${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

async function createDraftOnce(
  messageId: string | undefined,
  buildData: () => Promise<Prisma.LineReceiptDraftUncheckedCreateInput>
) {
  if (messageId) {
    const existing = await prisma.lineReceiptDraft.findFirst({ where: { messageId }, select: { id: true } });
    if (existing) return existing;
  }
  const id = messageId ? buildLineDraftId(messageId) : undefined;
  const data = await buildData();
  try {
    return await prisma.lineReceiptDraft.create({ data: { ...data, id }, select: { id: true } });
  } catch (error) {
    if (id && error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') return { id };
    throw error;
  }
}

async function createTextReceiptDraft({
  userId,
  displayName,
  messageId,
  rawText,
}: {
  userId: string;
  displayName: string | null;
  messageId?: string;
  rawText: string;
}) {
  const parsed = parseLineReceiptText(rawText);
  return createDraftOnce(messageId, async () => ({
    lineUserId: userId,
    displayName,
    messageType: 'text',
    messageId,
    rawText: rawText.slice(0, 1000),
    suggestedType: parsed.suggestedType ?? undefined,
    suggestedSiteId: parsed.suggestedSiteId ?? undefined,
    suggestedCategory: parsed.suggestedCategory ?? undefined,
    suggestedAmount: parsed.suggestedAmount ?? undefined,
  }));
}

async function storeReceiptImage(imageDataUrl: string | null) {
  if (!imageDataUrl || !isSupabaseStorageConfigured()) return imageDataUrl;
  const parsed = parseDataUrl(imageDataUrl);
  if (!parsed) return imageDataUrl;
  try {
    const objectPath = buildStorageObjectPath('line-receipts', parsed.contentType);
    await uploadToSupabaseStorage({
      bucket: ELDER_DOCUMENT_BUCKET,
      objectPath,
      bytes: parsed.bytes,
      contentType: parsed.contentType,
    });
    return toStorageRef(ELDER_DOCUMENT_BUCKET, objectPath);
  } catch {
    return imageDataUrl;
  }
}

async function createImageReceiptDraft({
  userId,
  displayName,
  messageId,
  accessToken,
}: {
  userId: string;
  displayName: string | null;
  messageId: string;
  accessToken: string | undefined;
}) {
  const unavailable = new Error('LINE_IMAGE_UNAVAILABLE');
  return createDraftOnce(messageId, async () => {
    const image = await fetchLineImageDataUrl(messageId, accessToken);
    // 沒拿到照片就不建草稿：空草稿會回覆「已收到」，同一訊息重送也補不回來。
    if (!image) throw unavailable;
    return {
      lineUserId: userId,
      displayName,
      messageType: 'image',
      messageId,
      // 發票/收據屬財務憑證，存進私有 bucket，欄位只保留參照；
      // Storage 不可用時退回內嵌 base64，避免收不到家屬傳來的憑證。
      imageDataUrl: await storeReceiptImage(image),
      suggestedType: 'expense' as const,
    };
  }).catch((error) => {
    if (error === unavailable) return null;
    throw error;
  });
}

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
            text: '如需與我們聯繫，請加入官方 LINE 帳號',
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

function buildAccountingIdText(userId: string) {
  return `您的記帳 LINE User ID：\n${userId}\n\n請確認此 ID 已加入環境變數 LINE_ACCOUNTING_USER_IDS，才能建立待確認記帳草稿。`;
}

function buildAccountingExpensePromptCard(rawText: string) {
  const trimmedText = rawText.trim();
  const examples = [
    { label: '🍱 便當', text: '支出 便當 100' },
    { label: '🚕 交通', text: '支出 交通 100' },
    { label: '🧻 材料/雜支', text: '支出 雜支 100' },
  ];

  return {
    type: 'flex',
    altText: '請補上要登記的支出內容',
    contents: {
      type: 'bubble',
      size: 'mega',
      header: {
        type: 'box',
        layout: 'vertical',
        backgroundColor: '#FFF7ED',
        paddingAll: '16px',
        contents: [
          { type: 'text', text: '記帳小幫手', size: 'sm', color: '#C2410C', weight: 'bold' },
          { type: 'text', text: '要登記什麼支出？', size: 'xl', color: '#7C2D12', weight: 'bold', margin: 'sm' },
        ],
      },
      body: {
        type: 'box',
        layout: 'vertical',
        spacing: 'md',
        contents: [
          {
            type: 'text',
            text: trimmedText ? `你剛剛輸入：「${trimmedText.slice(0, 60)}」` : '請直接回覆支出內容。',
            size: 'sm',
            color: '#6B7280',
            wrap: true,
          },
          {
            type: 'box',
            layout: 'vertical',
            backgroundColor: '#F9FAFB',
            cornerRadius: '10px',
            paddingAll: '12px',
            contents: [
              { type: 'text', text: '建議格式', size: 'sm', color: '#111827', weight: 'bold' },
              { type: 'text', text: '支出 分類 金額 據點', size: 'md', color: '#EA580C', weight: 'bold', margin: 'xs' },
              { type: 'text', text: '例如：三星 便當 120', size: 'xs', color: '#6B7280', margin: 'xs', wrap: true },
            ],
          },
          {
            type: 'text',
            text: '只打「支出」時，我會先問你要登記哪一筆；補上分類與金額後才建立待確認草稿。',
            size: 'xs',
            color: '#9CA3AF',
            wrap: true,
          },
        ],
      },
      footer: {
        type: 'box',
        layout: 'vertical',
        spacing: 'sm',
        paddingAll: '12px',
        contents: examples.map((example) => ({
          type: 'button',
          action: { type: 'message', label: example.label, text: example.text },
          style: 'secondary',
          height: 'sm',
        })),
      },
    },
  };
}

function shouldAskForExpenseDetails(rawText: string, parsed: ReturnType<typeof parseLineReceiptText>) {
  const normalizedText = rawText.trim().toLowerCase();
  const mentionsExpense = normalizedText.includes('支出') || normalizedText.includes('發票') || normalizedText.includes('收據');
  const isExpenseDraft = parsed.suggestedType === 'expense' || mentionsExpense;
  if (!isExpenseDraft) return false;
  return !parsed.suggestedAmount || !parsed.suggestedCategory;
}

function buildAccountingDraftCreatedCard(draftId: string, summaryLines: string[]) {
  const summaryContents = summaryLines.length > 0
    ? summaryLines.map((line) => ({ type: 'text', text: line, size: 'sm', color: '#374151', wrap: true }))
    : [{ type: 'text', text: '尚有欄位需要到後台補齊', size: 'sm', color: '#6B7280', wrap: true }];

  return {
    type: 'flex',
    altText: '已建立待確認記帳草稿',
    contents: {
      type: 'bubble',
      size: 'mega',
      header: {
        type: 'box',
        layout: 'vertical',
        backgroundColor: '#ECFDF5',
        paddingAll: '16px',
        contents: [
          { type: 'text', text: '✅ 已建立記帳草稿', size: 'lg', color: '#065F46', weight: 'bold' },
          { type: 'text', text: `草稿編號：${draftId.slice(0, 8)}`, size: 'sm', color: '#047857', margin: 'sm' },
        ],
      },
      body: {
        type: 'box',
        layout: 'vertical',
        spacing: 'sm',
        contents: [
          ...summaryContents,
          {
            type: 'separator',
            margin: 'md',
          },
          {
            type: 'text',
            text: '請稍後到電腦後台「LINE 發票草稿」確認後再入帳。',
            size: 'xs',
            color: '#6B7280',
            wrap: true,
            margin: 'md',
          },
        ],
      },
    },
  };
}

async function replyMessage(replyToken: string, messages: unknown[], accessToken: string | undefined) {
  if (!accessToken || !replyToken) return;
  // 回覆只是通知：失敗不可讓已寫入的資料被視為處理失敗。
  try {
    await fetch('https://api.line.me/v2/bot/message/reply', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${accessToken}` },
      body: JSON.stringify({ replyToken, messages }),
    });
  } catch (error) {
    console.error('LINE reply failed:', error);
  }
}

async function handleElderBindingCode(
  code: string,
  userId: string,
  replyToken: string,
  config: LineChannelConfig
) {
  const elder = await prisma.elder.findUnique({
    where: { lineBindingCode: code },
    select: { id: true, siteId: true, name: true, isActive: true },
  });

  if (!elder || !elder.isActive) {
    await replyMessage(replyToken, [{
      type: 'text',
      text: `❌ 綁定碼「${code}」不正確，請確認後重新輸入，或聯繫工作人員取得正確的綁定碼。`,
    }], config.accessToken);
    return;
  }

  // 先記下要結掉的是哪一份申請：查暱稱期間家屬重新登記時，新申請不能被這則舊訊息一起結掉。
  const seen = await prisma.pendingFamilyRegistration.findUnique({ where: { lineUserId: userId }, select: { receivedAt: true } });
  const displayName = await getLineDisplayName(userId, config.accessToken);
  const alreadyBound = await prisma.$transaction(async (tx) => {
    // 先鎖住這位家屬的申請列：工作人員同時按「確認連結」時，兩邊排隊，不會各綁一位。
    await tx.$queryRaw`SELECT id FROM pending_family_registrations WHERE line_user_id = ${userId} FOR UPDATE`;
    await lockLineBinding(tx, userId);
    const existing = await tx.lineBinding.findFirst({
      where: { elderId: elder.id, lineUserId: userId },
      orderBy: { isActive: 'desc' },
    });
    if (existing?.isActive) return true;
    if (existing) {
      await tx.lineBinding.update({ where: { id: existing.id }, data: { isActive: true, displayName } });
    } else {
      await tx.lineBinding.create({
        data: { siteId: elder.siteId, elderId: elder.id, lineUserId: userId, displayName, notifyHealth: true, notifyActivity: false },
      });
    }
    if (seen) {
      await tx.pendingFamilyRegistration.updateMany({
        where: { lineUserId: userId, isLinked: false, receivedAt: seen.receivedAt },
        data: { isLinked: true },
      });
    }
    return false;
  });

  if (alreadyBound) {
    await replyMessage(replyToken, [{
      type: 'text',
      text: `您已經綁定過「${elder.name}」的健康通知服務囉！如需調整通知項目，請聯繫工作人員。`,
    }], config.accessToken);
    return;
  }

  await replyMessage(replyToken, [{
    type: 'text',
    text: `✅ 綁定成功！\n\n您已可收到「${elder.name}」的健康異常通知。\n\n如需調整通知項目，請聯繫工作人員。`,
  }], config.accessToken);
}

async function handleFamilyEvent(event: Record<string, unknown>, config: LineChannelConfig) {
  if (event.type === 'follow') {
    const userId = (event.source as Record<string, string>)?.userId;
    if (userId) {
      await replyMessage(event.replyToken as string, [buildFamilyWelcomeCard(userId)], config.accessToken);
      const displayName = await getLineDisplayName(userId, config.accessToken);
      // 已處理過的舊申請重開時清掉上次填的長輩姓名；還沒處理的保留。
      await prisma.pendingFamilyRegistration.updateMany({
        where: { lineUserId: userId, isLinked: true },
        data: { isLinked: false, elderNameHint: null, isAwaitingElderName: false, receivedAt: new Date() },
      });
      await prisma.pendingFamilyRegistration.upsert({
        where: { lineUserId: userId },
        create: { lineUserId: userId, displayName, isLinked: false },
        update: { displayName },
      });
    }
    return;
  }

  if (event.type !== 'message') return;

  const msg = event.message as Record<string, string>;
  const userId = (event.source as Record<string, string>)?.userId;
  const replyToken = event.replyToken as string;

  if (msg?.type !== 'text') return;

  const text = (msg.text ?? '').trim().toLowerCase();
  const rawText = (msg.text ?? '').trim();

  const bindingCode = parseLineBindingCodeInput(rawText);
  if (bindingCode && userId) {
    await handleElderBindingCode(bindingCode, userId, replyToken, config);
    return;
  }

  if (rawText.startsWith('【家屬登記】') && userId) {
    const displayName = await getLineDisplayName(userId, config.accessToken);
    await prisma.pendingFamilyRegistration.upsert({
      where: { lineUserId: userId },
      create: { lineUserId: userId, displayName, isLinked: false, isAwaitingElderName: true },
      update: { displayName, isLinked: false, isAwaitingElderName: true, elderNameHint: null, receivedAt: new Date() },
    });
    await replyMessage(replyToken, [{
      type: 'text',
      text: `✅ 已收到您的登記申請！\n\n請問您要關注的長輩姓名是？\n（請直接回覆長輩的名字，例如：王小明）`,
    }], config.accessToken);
    return;
  }

  if (userId) {
    const pending = await prisma.pendingFamilyRegistration.findUnique({
      where: { lineUserId: userId },
    });
    if (pending && !pending.isLinked && pending.isAwaitingElderName) {
      // 讀到寫之間家屬又重新登記：這則舊回覆不能填進新申請。
      const saved = await prisma.pendingFamilyRegistration.updateMany({
        where: { lineUserId: userId, isLinked: false, isAwaitingElderName: true, receivedAt: pending.receivedAt },
        data: { elderNameHint: rawText, isAwaitingElderName: false },
      });
      if (saved.count === 0) return;
      await replyMessage(replyToken, [{
        type: 'text',
        text: `✅ 感謝您！\n\n長輩姓名：${rawText}\n\n工作人員將盡快為您開通家屬健康通知服務。開通後您將收到長者健康狀態通知。`,
      }], config.accessToken);
      return;
    }
  }

  const idKeywords = ['我的id', '我的 id', 'id', 'myid', 'userid', 'user id', '查詢id'];
  if (idKeywords.some((k) => text.includes(k)) && userId) {
    await replyMessage(replyToken, [buildFamilyIdCard(userId)], config.accessToken);
  }
}

async function handleAccountingEvent(event: Record<string, unknown>, config: LineChannelConfig) {
  if (event.type !== 'message') return;

  const msg = event.message as Record<string, string>;
  const userId = (event.source as Record<string, string>)?.userId;
  const replyToken = event.replyToken as string;

  if (msg?.type === 'image' && userId && msg.id) {
    if (!canCreateAccountingDraft(userId)) {
      await replyMessage(replyToken, [{ type: 'text', text: buildUnauthorizedAccountingText(userId) }], config.accessToken);
      return;
    }

    const displayName = await getLineDisplayName(userId, config.accessToken);
    const draft = await createImageReceiptDraft({ userId, displayName, messageId: msg.id, accessToken: config.accessToken });
    await replyMessage(replyToken, [{
      type: 'text',
      text: draft
        ? `✅ 已收到發票/收據照片，已建立待確認草稿。\n\n草稿編號：${draft.id.slice(0, 8)}\n請稍後到電腦後台「LINE 發票草稿」確認入帳。`
        : '⚠️ 照片沒有存到，沒有建立草稿。\n\n請重新傳送一次；如果照片很大（超過 3MB），請先縮小或截圖後再傳。',
    }], config.accessToken);
    return;
  }

  if (msg?.type !== 'text') return;

  const text = (msg.text ?? '').trim().toLowerCase();
  const rawText = (msg.text ?? '').trim();
  const idKeywords = ['我的id', '我的 id', 'id', 'myid', 'userid', 'user id', '查詢id'];

  if (idKeywords.some((k) => text.includes(k)) && userId) {
    await replyMessage(replyToken, [{ type: 'text', text: buildAccountingIdText(userId) }], config.accessToken);
    return;
  }

  if (!userId) return;

  const { parsed, shouldCreate } = shouldCreateTextReceiptDraft(rawText);
  if (!shouldCreate || shouldAskForExpenseDetails(rawText, parsed)) {
    await replyMessage(replyToken, [buildAccountingExpensePromptCard(rawText)], config.accessToken);
    return;
  }

  if (!canCreateAccountingDraft(userId)) {
    await replyMessage(replyToken, [{ type: 'text', text: buildUnauthorizedAccountingText(userId) }], config.accessToken);
    return;
  }

  const displayName = await getLineDisplayName(userId, config.accessToken);
  const draft = await createTextReceiptDraft({ userId, displayName, messageId: msg.id, rawText });
  const summary = [
    parsed.suggestedSiteId ? `據點：${parsed.suggestedSiteId}` : null,
    parsed.suggestedType ? `類型：${parsed.suggestedType === 'income' ? '收入' : '支出'}` : null,
    parsed.suggestedCategory ? `分類：${parsed.suggestedCategory}` : null,
    parsed.suggestedAmount ? `金額：${parsed.suggestedAmount}` : null,
  ].filter((line): line is string => Boolean(line));
  await replyMessage(replyToken, [buildAccountingDraftCreatedCard(draft.id, summary)], config.accessToken);
}

async function handleEvent(event: Record<string, unknown>, config: LineChannelConfig) {
  if (config.purpose === 'accounting') {
    await handleAccountingEvent(event, config);
    return;
  }

  await handleFamilyEvent(event, config);
}

/** 失敗事件寫入稽核紀錄供追查（/admin/audit）。 */
async function recordFailedEvent(event: Record<string, unknown>, purpose: LineWebhookPurpose, reason: unknown) {
  console.error(`LINE ${purpose} event failed:`, reason);
  const message = event.message as Record<string, unknown> | undefined;
  await writeAuditLog({
    action: 'lineWebhook.event_failed',
    targetType: 'lineWebhook',
    targetId: String(event.webhookEventId ?? message?.id ?? ''),
    metadata: {
      purpose,
      eventType: event.type,
      messageId: message?.id,
      messageType: message?.type,
      error: reason instanceof Error ? reason.message.slice(0, 300) : String(reason).slice(0, 300),
    },
    severity: 'warning',
  });
}

export function createLineWebhookHandlers(configFactory: () => LineChannelConfig) {
  return {
    GET() {
      const config = configFactory();
      return NextResponse.json({ status: `LINE ${config.purpose} webhook ready` });
    },

    async POST(request: Request) {
      const config = configFactory();
      const signature = request.headers.get('x-line-signature') ?? '';
      const rawBody = await request.text();

      if (!verifySignature(rawBody, signature, config.channelSecret)) {
        return NextResponse.json({ error: 'Invalid signature' }, { status: 400 });
      }

      let body: { events?: Record<string, unknown>[] };
      try {
        body = JSON.parse(rawBody);
      } catch {
        return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
      }

      const events = Array.isArray(body.events) ? body.events : [];
      const results = await Promise.allSettled(events.map((event) => handleEvent(event, config)));
      let failed = 0;
      for (const [index, result] of results.entries()) {
        if (result.status !== 'rejected') continue;
        failed += 1;
        await recordFailedEvent(events[index], config.purpose, result.reason);
      }

      // 有事件沒處理完就回非 2xx，LINE 開啟「重送」後會補送；已建立的草稿不會重複。
      if (failed > 0) return NextResponse.json({ ok: false, failed }, { status: 500 });
      return NextResponse.json({ ok: true });
    },
  };
}
