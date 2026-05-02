import Link from 'next/link';
import { ArrowLeft, MessageSquare, Send, Trash2 } from 'lucide-react';
import { prisma } from '@/lib/prisma';
import { createLineBinding, deleteLineBinding, testLineBinding } from './actions';

export default async function LineSettingsPage({
  params,
  searchParams,
}: {
  params: Promise<{ site: string }>;
  searchParams: Promise<{ test?: string; reason?: string }>;
}) {
  const { site: siteId } = await params;
  const sp = await searchParams;
  const [elders, bindings] = await Promise.all([
    prisma.elder.findMany({
      where: { siteId, isActive: true },
      select: { id: true, name: true },
      orderBy: { name: 'asc' },
    }),
    prisma.lineBinding.findMany({
      where: { siteId, isActive: true },
      include: { elder: { select: { name: true } } },
      orderBy: { createdAt: 'desc' },
    }),
  ]);

  async function addAction(formData: FormData) {
    'use server';
    await createLineBinding(siteId, formData);
  }

  return (
    <div className="max-w-2xl mx-auto p-4">
      <Link
        href={`/${siteId}`}
        className="mb-4 inline-flex items-center gap-1 text-sm text-gray-700 hover:text-gray-900 focus-visible:ring-2 focus-visible:ring-sky-500/30"
      >
        <ArrowLeft className="w-4 h-4" />
        返回
      </Link>

      <h1 className="text-xl font-bold text-gray-800 mb-4 flex items-center gap-2">
        <MessageSquare className="w-5 h-5 text-green-500" />
        家屬 LINE 綁定
      </h1>

      {sp.test === 'success' && (
        <div className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-700">
          測試訊息已送出，請請家屬確認 LINE 是否收到。
        </div>
      )}
      {sp.test === 'failed' && (
        <div className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700">
          {getLineTestErrorMessage(sp.reason)}
        </div>
      )}

      <form action={addAction} className="bg-white rounded-xl shadow-sm p-4 mb-4 space-y-3">
        <label htmlFor="line-elder-id" className="sr-only">
          選擇長者
        </label>
        <select
          id="line-elder-id"
          name="elderId"
          aria-label="選擇長者"
          required
          defaultValue=""
          className="w-full bg-white px-3 py-2 border border-gray-300 rounded-lg text-sm"
        >
          <option value="" disabled>
            選擇長者…
          </option>
          {elders.map((e) => (
            <option key={e.id} value={e.id}>
              {e.name}
            </option>
          ))}
        </select>
        <label htmlFor="line-user-id" className="sr-only">
          LINE User ID
        </label>
        <input
          id="line-user-id"
          name="lineUserId"
          aria-label="LINE User ID"
          autoCapitalize="none"
          autoComplete="off"
          spellCheck={false}
          placeholder="LINE User ID（U…）"
          required
          className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
        />
        <div className="grid grid-cols-2 gap-3">
          <label htmlFor="line-display-name" className="sr-only">
            家屬姓名
          </label>
          <input
            id="line-display-name"
            name="displayName"
            aria-label="家屬姓名"
            autoComplete="name"
            placeholder="家屬姓名…"
            className="px-3 py-2 border border-gray-300 rounded-lg text-sm"
          />
          <label htmlFor="line-relationship" className="sr-only">
            關係
          </label>
          <input
            id="line-relationship"
            name="relationship"
            aria-label="關係"
            autoComplete="off"
            placeholder="關係（子女／配偶…）"
            className="px-3 py-2 border border-gray-300 rounded-lg text-sm"
          />
        </div>
        <div className="flex gap-4 text-sm">
          <label className="flex items-center gap-1">
            <input type="checkbox" name="notifyHealth" defaultChecked />
            健康異常通知
          </label>
          <label className="flex items-center gap-1">
            <input type="checkbox" name="notifyActivity" />
            活動通知
          </label>
        </div>
        <button
          type="submit"
          className="w-full rounded-lg bg-green-500 py-2 text-sm font-medium text-white hover:bg-green-600 focus-visible:ring-2 focus-visible:ring-green-500/40"
        >
          新增綁定
        </button>
      </form>

      <div className="bg-white rounded-xl shadow-sm divide-y">
        {bindings.length === 0 ? (
          <p className="p-8 text-center text-sm text-gray-500">尚無綁定</p>
        ) : (
          bindings.map((b) => (
            <div key={b.id} className="flex items-center justify-between p-3">
              <div className="text-sm">
                <div className="font-medium">
                  {b.elder.name}
                  {b.relationship && (
                    <span className="text-xs text-gray-500 ml-2">({b.relationship})</span>
                  )}
                </div>
                <div className="text-xs text-gray-500 font-mono">{b.lineUserId}</div>
                {b.displayName && (
                  <div className="text-xs text-gray-500">{b.displayName}</div>
                )}
                <div className="mt-0.5 text-xs text-gray-500">
                  {b.notifyHealth && '✓ 健康'} {b.notifyActivity && '✓ 活動'}
                </div>
              </div>
              <form
                action={async () => {
                  'use server';
                  await deleteLineBinding(siteId, b.id);
                }}
                className="inline"
              >
                <button
                  type="submit"
                  aria-label={`刪除 ${b.elder.name} 的 LINE 綁定`}
                  className="rounded p-1 text-red-500 hover:bg-red-50 hover:text-red-700 focus-visible:ring-2 focus-visible:ring-red-500/30"
                >
                  <Trash2 aria-hidden="true" className="w-4 h-4" />
                </button>
              </form>
              <form
                action={async () => {
                  'use server';
                  await testLineBinding(siteId, b.id);
                }}
                className="inline"
              >
                <button
                  type="submit"
                  aria-label={`發送 ${b.elder.name} 的 LINE 測試訊息`}
                  className="ml-2 rounded p-1 text-green-600 hover:bg-green-50 hover:text-green-700 focus-visible:ring-2 focus-visible:ring-green-500/30"
                >
                  <Send aria-hidden="true" className="w-4 h-4" />
                </button>
              </form>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

function getLineTestErrorMessage(reason?: string) {
  if (reason === 'missing-token') {
    return '測試失敗：尚未設定 LINE_CHANNEL_ACCESS_TOKEN，請先在部署環境加入 LINE Messaging API token。';
  }
  if (reason === 'send-failed') {
    return '測試失敗：LINE API 回應失敗，請確認 LINE User ID 是否正確、家屬是否已加入官方帳號好友、token 是否有效。';
  }
  return '測試失敗：請稍後再試，或確認 LINE 設定與網路狀態。';
}
