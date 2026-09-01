'use client';

import { useState, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Eye, EyeOff, LogIn, Loader2 } from 'lucide-react';

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const from = searchParams.get('from') || '/';

  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [otp, setOtp] = useState('');
  const [needsOtp, setNeedsOtp] = useState(false);
  const [rememberDevice, setRememberDevice] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const loggedOut = searchParams.get('loggedOut') === '1';

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError('');
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, password, otp, rememberDevice }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        if (data.twoFactorSetupRequired) {
          const params = new URLSearchParams({ from });
          if (rememberDevice) params.set('rememberDevice', '1');
          router.replace(`/setup-2fa?${params.toString()}`);
          router.refresh();
          return;
        }
        setNeedsOtp(Boolean(data.twoFactorRequired));
        setError(data.message || '登入失敗');
        setLoading(false);
        return;
      }
      window.sessionStorage.setItem('show-post-login-notices', '1');
      router.replace(from);
      router.refresh();
    } catch {
      setError('網路錯誤，請稍後再試');
      setLoading(false);
    }
  }

  return (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-sky-50 to-indigo-100 p-4">
      <div className="w-full max-w-md rounded-2xl border border-white/70 bg-white/95 p-8 shadow-xl">
        <div className="flex justify-center mb-6">
          <div className="w-16 h-16 rounded-full bg-sky-100 flex items-center justify-center">
            <LogIn aria-hidden="true" className="w-8 h-8 text-sky-700" />
          </div>
        </div>
        <h1 className="mb-2 text-center text-2xl font-bold text-gray-800 text-balance">
          失智據點活動紀錄系統
        </h1>
        <p className="mb-8 text-center text-sm text-gray-600">請輸入帳號密碼登入</p>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="login-name" className="mb-1.5 block text-sm font-medium text-gray-700">
              帳號
            </label>
            <input
              id="login-name"
              name="name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              required
              className="w-full rounded-lg border border-gray-300 px-4 py-3 focus:border-sky-500 focus-visible:ring-2 focus-visible:ring-sky-500/30"
              placeholder="輸入帳號…"
            />
          </div>
          <div>
            <label
              htmlFor="login-password"
              className="mb-1.5 block text-sm font-medium text-gray-700"
            >
              密碼
            </label>
            <div className="relative">
              <input
                id="login-password"
                name="password"
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="current-password"
                required
                className="w-full rounded-lg border border-gray-300 py-3 pl-4 pr-12 focus:border-sky-500 focus-visible:ring-2 focus-visible:ring-sky-500/30"
                placeholder="輸入密碼…"
              />
              <button
                type="button"
                onClick={() => setShowPassword((visible) => !visible)}
                aria-label={showPassword ? '隱藏密碼' : '顯示密碼'}
                aria-pressed={showPassword}
                className="absolute inset-y-0 right-0 flex min-w-11 items-center justify-center rounded-r-lg text-gray-500 transition-colors hover:text-sky-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500/40"
                title={showPassword ? '隱藏密碼' : '顯示密碼'}
              >
                {showPassword ? <EyeOff aria-hidden="true" className="h-5 w-5" /> : <Eye aria-hidden="true" className="h-5 w-5" />}
              </button>
            </div>
          </div>

          {loggedOut ? (
            <p role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-800">
              已安全登出。
            </p>
          ) : null}

          <label className="flex items-start gap-3 rounded-lg border border-sky-100 bg-sky-50/70 px-4 py-3 text-sm text-gray-700">
            <input
              type="checkbox"
              checked={rememberDevice}
              onChange={(e) => setRememberDevice(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-gray-300 text-sky-600 focus:ring-sky-500"
            />
            <span>
              記住這台裝置 30 天
              <span className="mt-1 block text-xs text-gray-500">
                僅建議在個人或固定使用的電腦啟用，之後可略過兩階段驗證碼。
              </span>
            </span>
          </label>

          {needsOtp ? (
            <div>
              <label htmlFor="login-otp" className="mb-1.5 block text-sm font-medium text-gray-700">
                兩階段驗證碼
              </label>
              <input
                id="login-otp"
                name="otp"
                type="text"
                inputMode="numeric"
                pattern="[0-9]{6}"
                value={otp}
                onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                autoComplete="one-time-code"
                required
                className="w-full rounded-lg border border-gray-300 px-4 py-3 focus:border-sky-500 focus-visible:ring-2 focus-visible:ring-sky-500/30"
                placeholder="輸入 6 碼驗證碼"
              />
              <p className="mt-1 text-xs text-gray-500">
                管理員帳號需搭配驗證器 App 的 6 碼動態密碼登入。
              </p>
            </div>
          ) : null}

          {error && (
            <div
              aria-live="polite"
              role="alert"
              className="rounded-lg bg-red-50 px-4 py-2.5 text-sm text-red-700"
            >
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="flex w-full items-center justify-center gap-2 rounded-lg bg-sky-600 py-3 font-semibold text-white hover:bg-sky-700 focus-visible:ring-2 focus-visible:ring-sky-500/40 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {loading ? (
              <Loader2 aria-hidden="true" className="w-5 h-5 animate-spin" />
            ) : (
              <LogIn aria-hidden="true" className="w-5 h-5" />
            )}
            {loading ? '登入中…' : '登入'}
          </button>
        </form>

        <p className="mt-6 text-center text-xs text-gray-500">© 2026 失智據點管理系統</p>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<div className="min-h-screen flex items-center justify-center">載入中…</div>}>
      <LoginForm />
    </Suspense>
  );
}
