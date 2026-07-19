interface HealthNotifyPayload {
  siteId: string;
  elderId: string;
  elderName: string;
  bpStatus: string | null;
  tempStatus: string | null;
  systolic: number | null;
  diastolic: number | null;
  temperature: number | null;
  date: string;
}

export type LinePushChannel = 'family' | 'driver';

const LINE_API = 'https://api.line.me/v2/bot/message/push';

function getFamilyLineAccessToken() {
  return process.env.LINE_FAMILY_CHANNEL_ACCESS_TOKEN ?? process.env.LINE_CHANNEL_ACCESS_TOKEN;
}

function getDriverLineAccessToken() {
  return process.env.LINE_DRIVER_CHANNEL_ACCESS_TOKEN ?? getFamilyLineAccessToken();
}

function getLineAccessToken(channel: LinePushChannel) {
  return channel === 'driver' ? getDriverLineAccessToken() : getFamilyLineAccessToken();
}

export class LineConfigurationError extends Error {
  constructor(channel: LinePushChannel = 'family') {
    const envNames = channel === 'driver'
      ? 'LINE_DRIVER_CHANNEL_ACCESS_TOKEN, LINE_FAMILY_CHANNEL_ACCESS_TOKEN or LINE_CHANNEL_ACCESS_TOKEN'
      : 'LINE_FAMILY_CHANNEL_ACCESS_TOKEN or LINE_CHANNEL_ACCESS_TOKEN';
    super(`${envNames} is not set`);
    this.name = 'LineConfigurationError';
  }
}

export class LinePushError extends Error {
  constructor(
    public readonly status: number,
    body: string
  ) {
    super(`LINE push failed: ${status} ${body}`);
    this.name = 'LinePushError';
  }
}

export async function pushLineMessages(userId: string, messages: unknown[], channel: LinePushChannel = 'family') {
  const token = getLineAccessToken(channel);
  if (!token) {
    throw new LineConfigurationError(channel);
  }
  const res = await fetch(LINE_API, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      to: userId,
      messages,
    }),
  });
  if (!res.ok) {
    const body = await res.text();
    throw new LinePushError(res.status, body);
  }
}

export async function pushLine(userId: string, text: string, channel: LinePushChannel = 'family') {
  await pushLineMessages(userId, [{ type: 'text', text }], channel);
}

export async function sendLineTestMessage(payload: {
  lineUserId: string;
  elderName: string;
  siteName?: string;
}) {
  const lines = [
    '【LINE通知測試】',
    `長者：${payload.elderName}`,
    payload.siteName ? `據點：${payload.siteName}` : null,
    '這是一則測試訊息，代表家屬 LINE 通知已可正常接收。',
  ].filter(Boolean);
  await pushLine(payload.lineUserId, lines.join('\n'), 'family');
}

export async function notifyHealthAbnormal(payload: HealthNotifyPayload) {
  const { prisma } = await import('@/lib/prisma');
  const bindings = await prisma.lineBinding.findMany({
    where: {
      elderId: payload.elderId,
      isActive: true,
      notifyHealth: true,
    },
  });
  if (bindings.length === 0) return;

  const lines: string[] = [
    `【健康異常提醒】`,
    `長者：${payload.elderName}`,
    `日期：${payload.date}`,
  ];
  if (payload.bpStatus && payload.bpStatus !== '正常') {
    lines.push(`血壓：${payload.systolic}/${payload.diastolic} (${payload.bpStatus})`);
  }
  if (payload.tempStatus && payload.tempStatus !== '正常') {
    lines.push(`體溫：${payload.temperature}°C (${payload.tempStatus})`);
  }
  const text = lines.join('\n');

  const results = await Promise.allSettled(bindings.map((b) => pushLine(b.lineUserId, text, 'family')));
  const failures = results.filter((result) => result.status === 'rejected');
  if (failures.length === results.length) {
    throw failures[0].reason;
  }
  if (failures.length > 0) {
    console.error(`LINE notify partially failed: ${failures.length}/${results.length}`);
  }
}
