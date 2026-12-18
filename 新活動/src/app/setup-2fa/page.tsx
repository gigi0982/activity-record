import { cookies, headers } from 'next/headers';
import Image from 'next/image';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ShieldCheck } from 'lucide-react';
import QRCode from 'qrcode';
import {
  SESSION_COOKIE,
  SESSION_MAX_AGE,
  TRUSTED_DEVICE_COOKIE,
  TRUSTED_DEVICE_MAX_AGE,
  TWO_FACTOR_SETUP_COOKIE,
  createTrustedDeviceToken,
  createSessionToken,
  sessionVersion,
  verifyTwoFactorSetupToken,
} from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import {
  buildTotpProvisioningUri,
  generateTotpSecret,
  requiresMandatoryTwoFactor,
  verifyTotpCode,
} from '@/lib/auth-security';

async function getPendingSetupUser() {
  const cookieStore = await cookies();
  const setupToken = cookieStore.get(TWO_FACTOR_SETUP_COOKIE)?.value;
  if (!setupToken) return null;

  const payload = await verifyTwoFactorSetupToken(setupToken);
  if (!payload) return null;

  const user = await prisma.user.findUnique({
    where: { id: payload.userId },
    select: {
      id: true,
      name: true,
      role: true,
      siteId: true,
      twoFactorEnabled: true,
      twoFactorSecret: true,
    },
  });
  if (!user || !requiresMandatoryTwoFactor(user.role)) return null;
  if (user.twoFactorEnabled && user.twoFactorSecret) return null;

  if (!user.twoFactorSecret) {
    const twoFactorSecret = generateTotpSecret();
    const updatedUser = await prisma.user.update({
      where: { id: user.id },
      data: {
        twoFactorSecret,
        twoFactorEnabled: false,
        twoFactorConfirmedAt: null,
      },
      select: {
        id: true,
        name: true,
        role: true,
        siteId: true,
        twoFactorEnabled: true,
        twoFactorSecret: true,
      },
    });
    return updatedUser;
  }

  return user;
}

export default async function SetupTwoFactorPage({
  searchParams,
}: {
  searchParams: Promise<{ from?: string; error?: string; rememberDevice?: string }>;
}) {
  const user = await getPendingSetupUser();
  if (!user) redirect('/login');

  const sp = await searchParams;
  const from = String(sp.from || '/').trim() || '/';
  const error = String(sp.error || '').trim();
  const rememberDevice = sp.rememberDevice === '1';
  const secret = user.twoFactorSecret || '';
  const provisioningUri = buildTotpProvisioningUri({
    secret,
    accountName: user.name,
    issuer: '失智據點活動紀錄系統',
  });
  const qrCodeDataUrl = await QRCode.toDataURL(provisioningUri, { margin: 1, width: 240 });

  async function completeSetup(formData: FormData) {
    'use server';
    const cookieStore = await cookies();
    const requestHeaders = await headers();
    const setupToken = cookieStore.get(TWO_FACTOR_SETUP_COOKIE)?.value;
    const payload = setupToken ? await verifyTwoFactorSetupToken(setupToken) : null;
    if (!payload) redirect('/login');

    const otp = String(formData.get('otp') || '').trim();
    const nextFrom = String(formData.get('from') || '/').trim() || '/';
    const shouldRememberDevice = String(formData.get('rememberDevice') || '0') === '1';
    const setupUser = await prisma.user.findUnique({
      where: { id: payload.userId },
      select: {
        id: true,
        name: true,
        role: true,
        siteId: true,
        twoFactorSecret: true,
        passwordHash: true,
      },
    });
    if (!setupUser || !requiresMandatoryTwoFactor(setupUser.role) || !setupUser.twoFactorSecret) {
      redirect('/login');
    }

    if (!verifyTotpCode({ secret: setupUser.twoFactorSecret, code: otp })) {
      const retryParams = new URLSearchParams({
        from: nextFrom,
        error: '驗證碼錯誤，請重新輸入',
      });
      if (shouldRememberDevice) retryParams.set('rememberDevice', '1');
      redirect(`/setup-2fa?${retryParams.toString()}`);
    }

    await prisma.user.update({
      where: { id: setupUser.id },
      data: {
        twoFactorEnabled: true,
        twoFactorConfirmedAt: new Date(),
        failedLoginCount: 0,
        lockedUntil: null,
        lastLoginAt: new Date(),
      },
    });

    const sessionToken = await createSessionToken(
      {
        id: setupUser.id,
        name: setupUser.name,
        role: setupUser.role,
        siteId: setupUser.siteId,
      },
      sessionVersion(setupUser.passwordHash)
    );
    cookieStore.set(SESSION_COOKIE, sessionToken, {
      httpOnly: true,
      sameSite: 'strict',
      secure: process.env.NODE_ENV === 'production',
      path: '/',
      maxAge: SESSION_MAX_AGE,
    });
    if (shouldRememberDevice) {
      const trustedDeviceToken = await createTrustedDeviceToken({
        userId: setupUser.id,
        userAgent: requestHeaders.get('user-agent'),
      });
      cookieStore.set(TRUSTED_DEVICE_COOKIE, trustedDeviceToken, {
        httpOnly: true,
        sameSite: 'strict',
        secure: process.env.NODE_ENV === 'production',
        path: '/',
        maxAge: TRUSTED_DEVICE_MAX_AGE,
      });
    } else {
      cookieStore.set(TRUSTED_DEVICE_COOKIE, '', {
        httpOnly: true,
        sameSite: 'strict',
        secure: process.env.NODE_ENV === 'production',
        path: '/',
        maxAge: 0,
      });
    }
    cookieStore.set(TWO_FACTOR_SETUP_COOKIE, '', {
      httpOnly: true,
      sameSite: 'strict',
      secure: process.env.NODE_ENV === 'production',
      path: '/',
      maxAge: 0,
    });
    redirect(nextFrom);
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-sky-50 to-indigo-100 p-4">
      <div className="mx-auto max-w-2xl rounded-2xl border border-white/70 bg-white/95 p-8 shadow-xl">
        <div className="mb-6 flex items-center gap-3">
          <div className="flex h-14 w-14 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
            <ShieldCheck className="h-7 w-7" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-gray-800">啟用兩階段驗證</h1>
            <p className="mt-1 text-sm text-gray-600">
              管理員帳號必須先完成 2FA 設定，之後登入需搭配驗證器 App 的 6 碼動態密碼。
            </p>
          </div>
        </div>

        <div className="space-y-4 rounded-2xl border border-emerald-100 bg-emerald-50/70 p-5 text-sm text-emerald-900">
          <div>
            <div className="font-semibold">步驟 1：用驗證器 App 掃描 QR Code</div>
            <p className="mt-1 text-emerald-800">
              可使用 Google Authenticator、Microsoft Authenticator 或 1Password。若無法掃描，再改用下方金鑰手動新增。
            </p>
          </div>
          <div className="flex justify-center">
            <div className="rounded-2xl bg-white p-4 shadow-sm">
              <Image
                src={qrCodeDataUrl}
                alt="兩階段驗證 QR Code"
                width={240}
                height={240}
                unoptimized
              />
            </div>
          </div>
          <div>
            <div className="mb-1 font-medium">帳號名稱</div>
            <div className="rounded-lg bg-white px-3 py-2 font-mono text-sm text-gray-800">{user.name}</div>
          </div>
          <div>
            <div className="mb-1 font-medium">手動輸入金鑰</div>
            <div className="rounded-lg bg-white px-3 py-2 font-mono text-sm text-gray-800 break-all">{secret}</div>
          </div>
          <div>
            <div className="mb-1 font-medium">如果你的驗證器支援貼上 otpauth 連結</div>
            <div className="rounded-lg bg-white px-3 py-2 font-mono text-xs text-gray-700 break-all">{provisioningUri}</div>
          </div>
        </div>

        <form action={completeSetup} className="mt-6 space-y-4">
          <input type="hidden" name="from" value={from} />
          <input type="hidden" name="rememberDevice" value={rememberDevice ? '1' : '0'} />
          <div>
            <label htmlFor="setup-otp" className="mb-1.5 block text-sm font-medium text-gray-700">
              步驟 2：輸入驗證器顯示的 6 碼驗證碼
            </label>
            <input
              id="setup-otp"
              name="otp"
              type="text"
              inputMode="numeric"
              pattern="[0-9]{6}"
              autoComplete="one-time-code"
              required
              className="w-full rounded-lg border border-gray-300 px-4 py-3 focus:border-sky-500 focus-visible:ring-2 focus-visible:ring-sky-500/30"
              placeholder="例如 123456"
            />
          </div>

          <div className="rounded-lg border border-sky-100 bg-sky-50/70 px-4 py-3 text-sm text-gray-700">
            {rememberDevice
              ? '此裝置會在完成設定後記住 30 天，之後登入可略過驗證碼。'
              : '如需在這台常用電腦 30 天內免輸入驗證碼，請返回登入頁勾選「記住這台裝置」。'}
          </div>

          {error ? (
            <div className="rounded-lg bg-red-50 px-4 py-2.5 text-sm text-red-700">{error}</div>
          ) : null}

          <button
            type="submit"
            className="w-full rounded-lg bg-emerald-600 py-3 font-semibold text-white hover:bg-emerald-700"
          >
            完成設定並登入
          </button>
        </form>

        <p className="mt-4 text-xs text-gray-500">
          若需要重新產生金鑰，請先聯絡系統管理員處理；完成設定前不要關閉此頁面。
        </p>
        <Link href="/login" className="mt-3 inline-block text-xs text-sky-700 hover:underline">
          返回登入頁
        </Link>
      </div>
    </div>
  );
}
