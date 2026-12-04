import { Clock, KeyRound, MessageSquare, RefreshCw, Send, Trash2, UserCheck, X } from 'lucide-react';
import { prisma } from '@/lib/prisma';
import { buildElderLabelMap } from '@/lib/elder-display';
import { canHandlePendingRegistration } from '@/lib/line-pending';
import { BackLink } from '@/components/BackLink';
import { ActionForm } from '@/components/ActionForm';
import { returnFormError } from '@/lib/form-error';
import {
  createLineBinding,
  deleteLineBinding,
  dismissPendingRegistration,
  linkPendingRegistration,
  regenerateElderBindingCode,
  testLineBinding,
} from './actions';
import { requirePageUser } from '@/lib/session';

export default async function LineSettingsPage({
  params,
  searchParams,
}: {
  params: Promise<{ site: string }>;
  searchParams: Promise<{ test?: string; reason?: string }>;
}) {
  const user = await requirePageUser();
  const { site: siteId } = await params;
  const sp = await searchParams;
  const [elders, bindings, allPending] = await Promise.all([
    prisma.elder.findMany({
      where: { siteId, isActive: true },
      select: { id: true, name: true, lineBindingCode: true, caseNumber: true, birthDate: true },
      orderBy: { name: 'asc' },
    }),
    prisma.lineBinding.findMany({
      where: { siteId, isActive: true },
      include: { elder: { select: { name: true } } },
      orderBy: { createdAt: 'desc' },
    }),
    prisma.pendingFamilyRegistration.findMany({
      where: { isLinked: false },
      orderBy: { receivedAt: 'desc' },
    }),
  ]);

  const elderNames = elders.map((elder) => elder.name);
  const pendingList = allPending.filter((p) => canHandlePendingRegistration(user.role, p.elderNameHint, elderNames));

  // 同名長者在下拉選單中選錯，會把健康通知綁到別人的家屬，因此重複姓名要加上可辨識資訊。
  const elderLabels = buildElderLabelMap(elders);
  const boundCountByElderId = new Map<string, number>();
  for (const binding of bindings) {
    boundCountByElderId.set(binding.elderId, (boundCountByElderId.get(binding.elderId) ?? 0) + 1);
  }

  async function addAction(formData: FormData) {
    'use server';
    await createLineBinding(siteId, formData);
  }

  async function generateCodeAction(formData: FormData) {
    'use server';
    await regenerateElderBindingCode(siteId, formData);
  }

  return (
    <div className="max-w-2xl mx-auto p-4">
      <BackLink href={`/${siteId}`} className="mb-4">返回</BackLink>

      <h1 className="text-xl font-bold text-gray-800 mb-4 flex items-center gap-2">
        <MessageSquare className="w-5 h-5 text-green-500" />
        家屬 LINE 綁定
      </h1>

      {sp.test === 'success' && (
        <div className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-700">
          測試訊息已送出，請家屬確認 LINE 是否收到。
        </div>
      )}
      {sp.test === 'failed' && (
        <div className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700">
          {getLineTestErrorMessage(sp.reason)}
        </div>
      )}

      {/* ── 長者綁定碼與通知狀態 ───────────────────────────────────── */}
      <section className="mb-6">
        <h2 className="text-sm font-semibold text-gray-700 mb-2 flex items-center gap-1">
          <KeyRound className="w-4 h-4 text-green-600" />
          長者綁定碼與通知狀態
        </h2>
        <p className="text-xs text-gray-500 mb-2">
          產生綁定碼後告知家屬，請家屬在官方 LINE 帳號的對話框直接輸入 6 碼數字即可自動完成綁定，不需再由工作人員手動連結。
        </p>
        <div className="bg-white rounded-xl shadow-sm divide-y">
          {elders.length === 0 ? (
            <p className="p-8 text-center text-sm text-gray-500">尚無長者</p>
          ) : (
            elders.map((elder) => {
              const boundCount = boundCountByElderId.get(elder.id) ?? 0;
              return (
                <div key={elder.id} className="flex items-center justify-between gap-3 p-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-medium text-gray-800">
                        {elderLabels.get(elder.id) ?? elder.name}
                      </span>
                      {boundCount > 0 ? (
                        <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700">
                          已綁定 {boundCount} 位家屬
                        </span>
                      ) : (
                        <span className="rounded-full bg-gray-100 px-2 py-0.5 text-xs font-medium text-gray-500">
                          尚未綁定
                        </span>
                      )}
                    </div>
                    <div className="mt-1 text-sm">
                      {elder.lineBindingCode ? (
                        <span className="font-mono text-base font-bold tracking-widest text-green-700">
                          {elder.lineBindingCode}
                        </span>
                      ) : (
                        <span className="text-xs text-gray-400">尚未產生綁定碼</span>
                      )}
                    </div>
                  </div>
                  <form action={generateCodeAction} className="shrink-0">
                    <input type="hidden" name="elderId" value={elder.id} />
                    <button
                      type="submit"
                      className="inline-flex items-center gap-1 rounded-lg border border-green-200 px-2 py-1.5 text-xs font-medium text-green-700 hover:bg-green-50"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      {elder.lineBindingCode ? '重新產生' : '產生綁定碼'}
                    </button>
                  </form>
                </div>
              );
            })
          )}
        </div>
      </section>

      {/* ── 待確認家屬登記 ─────────────────────────────────────────── */}
      {user.role !== 'superAdmin' && (
        <p className="mb-2 text-xs text-gray-500">
          待處理的家屬登記只列出長輩姓名對得上本據點的申請；找不到的請總管理員受理。
        </p>
      )}
      {pendingList.length > 0 && (
        <section className="mb-6">
          <h2 className="text-sm font-semibold text-amber-700 mb-2 flex items-center gap-1">
            <Clock className="w-4 h-4" />
            待處理的家屬登記申請（{pendingList.length}）
          </h2>
          <div className="bg-white rounded-xl shadow-sm divide-y border border-amber-200">
            {pendingList.map((p) => (
              <details key={p.id} className="group">
                <summary className="flex items-center justify-between p-3 cursor-pointer list-none">
                  <div>
                    <div className="text-sm font-medium text-gray-800">
                      {p.displayName ?? '未知姓名'}
                      <span className="ml-2 text-xs font-normal text-amber-600 bg-amber-50 rounded px-1 py-0.5">
                        待連結
                      </span>
                    </div>
                    <div className="text-xs text-gray-500 font-mono">{p.lineUserId}</div>
                    {p.elderNameHint && (
                      <div className="text-xs text-green-700 font-medium mt-0.5">
                        📋 家屬填寫長輩名：{p.elderNameHint}
                      </div>
                    )}
                    {p.isAwaitingElderName && !p.elderNameHint && (
                      <div className="text-xs text-amber-500 mt-0.5">⏳ 等待家屬回覆長輩姓名…</div>
                    )}
                    <div className="text-xs text-gray-400">
                      {new Date(p.receivedAt).toLocaleString('zh-TW', { timeZone: 'Asia/Taipei' })}
                    </div>
                  </div>
                  <div className="flex gap-1 shrink-0">
                    <span className="text-xs text-sky-600 group-open:hidden">▼ 連結</span>
                    <span className="text-xs text-sky-600 hidden group-open:inline">▲ 收起</span>
                  </div>
                </summary>

                {/* 展開後：連結至長者的表單 */}
                <ActionForm
                  action={async (fd: FormData) => {
                    'use server';
                    return returnFormError(() =>
                      linkPendingRegistration(siteId, fd, { elderNameHint: p.elderNameHint, receivedAt: p.receivedAt })
                    );
                  }}
                  className="border-t border-amber-100 bg-amber-50 p-3 space-y-2"
                >
                  <input type="hidden" name="pendingId" value={p.id} />
                  <select
                    name="elderId"
                    required
                    defaultValue=""
                    className="w-full bg-white px-3 py-2 border border-gray-300 rounded-lg text-sm"
                  >
                    <option value="" disabled>選擇對應長者…</option>
                    {elders.map((e) => (
                      <option key={e.id} value={e.id}>{elderLabels.get(e.id) ?? e.name}</option>
                    ))}
                  </select>
                  {p.elderNameHint && (
                    <p className="text-xs text-green-700 bg-green-50 border border-green-200 rounded px-2 py-1">
                      💡 家屬表示長輩為「<strong>{p.elderNameHint}</strong>」，請從上方選單確認對應長者
                    </p>
                  )}
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      name="displayName"
                      defaultValue={p.displayName ?? ''}
                      placeholder="家屬姓名（選填）"
                      className="px-3 py-2 border border-gray-300 rounded-lg text-sm bg-white"
                    />
                    <input
                      name="relationship"
                      placeholder="關係（子女／配偶…）"
                      className="px-3 py-2 border border-gray-300 rounded-lg text-sm bg-white"
                    />
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="submit"
                      className="flex-1 flex items-center justify-center gap-1 rounded-lg bg-green-500 py-2 text-sm font-medium text-white hover:bg-green-600"
                    >
                      <UserCheck className="w-4 h-4" />
                      確認連結
                    </button>
                  </div>
                </ActionForm>
                <ActionForm
                  action={async () => {
                    'use server';
                    return returnFormError(() =>
                      dismissPendingRegistration(siteId, p.id, { elderNameHint: p.elderNameHint, receivedAt: p.receivedAt })
                    );
                  }}
                  className="px-3 pb-3 bg-amber-50"
                >
                  <button
                    type="submit"
                    className="w-full flex items-center justify-center gap-1 rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-600 hover:bg-gray-50"
                  >
                    <X className="w-4 h-4" />
                    略過（不連結）
                  </button>
                </ActionForm>
              </details>
            ))}
          </div>
        </section>
      )}

      {/* ── 新增綁定表單 ───────────────────────────────────────────── */}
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
              {elderLabels.get(e.id) ?? e.name}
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

      {/* ── 已綁定清單 ─────────────────────────────────────────────── */}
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
    return '測試失敗：尚未設定 LINE_FAMILY_CHANNEL_ACCESS_TOKEN，請先在部署環境加入 LINE Messaging API token。';
  }
  if (reason === 'send-failed') {
    return '測試失敗：LINE API 回應失敗，請確認 LINE User ID 是否正確、家屬是否已加入官方帳號好友、token 是否有效。';
  }
  return '測試失敗：請稍後再試，或確認 LINE 設定與網路狀態。';
}
