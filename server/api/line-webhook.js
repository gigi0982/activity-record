/**
 * LINE Messaging API Webhook
 * 司機載客通知系統
 *
 * 功能：
 * 1. 用戶加入好友 → 自動傳送卡片顯示其 User ID
 * 2. 管理員指派工作 → POST /api/line/assign-driver 傳送工作明細卡片
 */

const express = require('express');
const { middleware, messagingApi, validateSignature } = require('@line/bot-sdk');
const router = express.Router();

const lineConfig = {
  channelAccessToken: process.env.LINE_CHANNEL_ACCESS_TOKEN,
  channelSecret: process.env.LINE_CHANNEL_SECRET,
};

const client = new messagingApi.MessagingApiClient({
  channelAccessToken: process.env.LINE_CHANNEL_ACCESS_TOKEN,
});

// ── Flex Message：歡迎卡片（顯示 User ID）──────────────────────────────────
function buildWelcomeCard(userId) {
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
          {
            type: 'text',
            text: '🚗 司機載客通知系統',
            color: '#FFFFFF',
            size: 'lg',
            weight: 'bold',
          },
          {
            type: 'text',
            text: '歡迎加入！',
            color: '#DDEEFF',
            size: 'sm',
            margin: 'xs',
          },
        ],
      },
      body: {
        type: 'box',
        layout: 'vertical',
        spacing: 'md',
        paddingAll: '20px',
        contents: [
          {
            type: 'text',
            text: '您的 LINE User ID',
            size: 'sm',
            color: '#555555',
            weight: 'bold',
          },
          {
            type: 'box',
            layout: 'vertical',
            backgroundColor: '#F0F4FF',
            cornerRadius: '8px',
            paddingAll: '14px',
            margin: 'sm',
            contents: [
              {
                type: 'text',
                text: userId,
                size: 'xs',
                color: '#1A73E8',
                wrap: true,
                weight: 'bold',
              },
            ],
          },
          {
            type: 'separator',
            margin: 'md',
          },
          {
            type: 'text',
            text: '📋 下一步',
            size: 'sm',
            color: '#333333',
            weight: 'bold',
            margin: 'md',
          },
          {
            type: 'text',
            text: '請將上方 User ID 提供給管理員，管理員將為您指定工作據點、費用及明細。',
            size: 'sm',
            color: '#666666',
            wrap: true,
            margin: 'sm',
          },
          {
            type: 'text',
            text: '指派完成後，系統將主動通知您。',
            size: 'xs',
            color: '#999999',
            wrap: true,
            margin: 'xs',
          },
        ],
      },
      footer: {
        type: 'box',
        layout: 'vertical',
        paddingAll: '16px',
        contents: [
          {
            type: 'button',
            action: {
              type: 'uri',
              label: '📞 聯絡管理員',
              uri: process.env.LINE_ADMIN_URL || 'https://line.me',
            },
            style: 'primary',
            color: '#1A73E8',
            height: 'sm',
          },
        ],
      },
    },
  };
}

// ── Flex Message：工作指派通知卡片 ──────────────────────────────────────────
function buildAssignmentCard({ driverName, location, fee, details, date }) {
  const today = date || new Date().toLocaleDateString('zh-TW', {
    year: 'numeric', month: '2-digit', day: '2-digit',
  });

  const detailLines = (details || '').split('\n').filter(Boolean);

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
          {
            type: 'text',
            text: '🚗 工作指派通知',
            color: '#FFFFFF',
            size: 'lg',
            weight: 'bold',
          },
          {
            type: 'text',
            text: `指派日期：${today}`,
            color: '#D5F5E3',
            size: 'xs',
            margin: 'xs',
          },
        ],
      },
      body: {
        type: 'box',
        layout: 'vertical',
        spacing: 'sm',
        paddingAll: '20px',
        contents: [
          // 司機姓名
          ...(driverName ? [{
            type: 'box',
            layout: 'horizontal',
            contents: [
              { type: 'text', text: '👤 司機', size: 'sm', color: '#555555', flex: 2 },
              { type: 'text', text: driverName, size: 'sm', color: '#333333', weight: 'bold', flex: 5, wrap: true },
            ],
          }] : []),
          // 工作據點
          {
            type: 'box',
            layout: 'horizontal',
            margin: 'sm',
            contents: [
              { type: 'text', text: '📍 據點', size: 'sm', color: '#555555', flex: 2 },
              { type: 'text', text: location || '待確認', size: 'sm', color: '#333333', weight: 'bold', flex: 5, wrap: true },
            ],
          },
          // 費用
          {
            type: 'box',
            layout: 'horizontal',
            margin: 'sm',
            contents: [
              { type: 'text', text: '💰 費用', size: 'sm', color: '#555555', flex: 2 },
              { type: 'text', text: fee ? `NT$ ${fee}` : '待確認', size: 'sm', color: '#E74C3C', weight: 'bold', flex: 5 },
            ],
          },
          { type: 'separator', margin: 'md' },
          // 明細
          {
            type: 'text',
            text: '📝 工作明細',
            size: 'sm',
            color: '#333333',
            weight: 'bold',
            margin: 'md',
          },
          ...(detailLines.length > 0
            ? detailLines.map((line, i) => ({
                type: 'text',
                text: `• ${line}`,
                size: 'sm',
                color: '#555555',
                wrap: true,
                margin: i === 0 ? 'sm' : 'xs',
              }))
            : [{
                type: 'text',
                text: '管理員尚未填寫明細',
                size: 'sm',
                color: '#AAAAAA',
                margin: 'sm',
              }]),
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
              label: '✅ 確認收到',
              text: '我已確認收到工作指派',
            },
            style: 'primary',
            color: '#27AE60',
            height: 'sm',
          },
          {
            type: 'button',
            action: {
              type: 'message',
              label: '❓ 有問題詢問',
              text: '我對工作指派有疑問',
            },
            style: 'secondary',
            height: 'sm',
          },
        ],
      },
    },
  };
}

// ── Webhook 處理 ─────────────────────────────────────────────────────────────
async function handleEvent(event) {
  // 用戶加入好友
  if (event.type === 'follow') {
    const userId = event.source.userId;
    const card = buildWelcomeCard(userId);
    return client.replyMessage(event.replyToken, card);
  }

  // 收到文字訊息（簡單回應）
  if (event.type === 'message' && event.message.type === 'text') {
    const text = event.message.text;
    if (text === '我已確認收到工作指派') {
      return client.replyMessage(event.replyToken, {
        type: 'text',
        text: '✅ 感謝確認！如有任何問題請隨時告知。',
      });
    }
    if (text === '我對工作指派有疑問') {
      return client.replyMessage(event.replyToken, {
        type: 'text',
        text: '請直接在此輸入您的問題，管理員將儘快回覆您。',
      });
    }
    if (text.toLowerCase() === 'myid' || text === '我的id') {
      const userId = event.source.userId;
      return client.replyMessage(event.replyToken, buildWelcomeCard(userId));
    }
  }

  return null;
}

// ── 路由定義 ─────────────────────────────────────────────────────────────────

/**
 * LINE Webhook 接收端點
 * 在 LINE Developers Console 設定 Webhook URL 為：
 *   https://你的網域/api/line/webhook
 */
router.post(
  '/webhook',
  (req, res, next) => {
    middleware(lineConfig)(req, res, (err) => {
      if (err) {
        console.error('[LINE Signature Error]', err.message);
        return res.status(400).json({ error: 'Invalid signature' });
      }
      next();
    });
  },
  async (req, res) => {
    try {
      const results = await Promise.all(req.body.events.map(handleEvent));
      res.json({ ok: true, results });
    } catch (err) {
      console.error('[LINE Webhook Error]', err);
      res.status(500).json({ error: err.message });
    }
  }
);

/**
 * 管理員指派工作 API
 * POST /api/line/assign-driver
 * Body: { userId, driverName, location, fee, details, date }
 *
 * 範例：
 * {
 *   "userId": "Uxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx",
 *   "driverName": "王大明",
 *   "location": "台北車站",
 *   "fee": "1200",
 *   "details": "早班 08:00-12:00\n接送機場旅客\n請準時到場",
 *   "date": "2026/05/03"
 * }
 */
router.post('/assign-driver', async (req, res) => {
  const { userId, driverName, location, fee, details, date } = req.body;

  if (!userId) {
    return res.status(400).json({ error: '缺少 userId' });
  }
  if (!location) {
    return res.status(400).json({ error: '缺少工作據點 (location)' });
  }

  try {
    const card = buildAssignmentCard({ driverName, location, fee, details, date });
    await client.pushMessage(userId, card);
    console.log(`[LINE] 工作指派已傳送給 ${userId}，據點：${location}`);
    res.json({ ok: true, message: `已成功傳送工作指派給 ${userId}` });
  } catch (err) {
    console.error('[LINE assign-driver Error]', err);
    res.status(500).json({ error: err.message });
  }
});

/**
 * 批次指派（同時傳給多位司機）
 * POST /api/line/assign-drivers-batch
 * Body: { drivers: [{ userId, driverName, location, fee, details }], date }
 */
router.post('/assign-drivers-batch', async (req, res) => {
  const { drivers, date } = req.body;

  if (!Array.isArray(drivers) || drivers.length === 0) {
    return res.status(400).json({ error: 'drivers 陣列不可為空' });
  }

  const results = await Promise.allSettled(
    drivers.map(async (d) => {
      const card = buildAssignmentCard({ ...d, date });
      await client.pushMessage(d.userId, card);
      return d.userId;
    })
  );

  const success = results.filter(r => r.status === 'fulfilled').map(r => r.value);
  const failed  = results.filter(r => r.status === 'rejected').map((r, i) => ({
    userId: drivers[i].userId,
    error: r.reason?.message,
  }));

  res.json({ ok: true, success, failed });
});

module.exports = router;
