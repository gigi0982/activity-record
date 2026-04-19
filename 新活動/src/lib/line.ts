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

const LINE_API = 'https://api.line.me/v2/bot/message/push';

async function pushLine(userId: string, text: string) {
  const token = process.env.LINE_CHANNEL_ACCESS_TOKEN;
  if (!token) {
    console.warn('LINE_CHANNEL_ACCESS_TOKEN not set; skip push');
    return;
  }
  const res = await fetch(LINE_API, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      to: userId,
      messages: [{ type: 'text', text }],
    }),
  });
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`LINE push failed: ${res.status} ${body}`);
  }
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

  await Promise.allSettled(bindings.map((b) => pushLine(b.lineUserId, text)));
}
