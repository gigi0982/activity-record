import { prisma } from '@/lib/prisma';
import { verifyPassword, type SessionUser } from '@/lib/auth';

export interface LoginResult {
  success: boolean;
  user?: SessionUser;
  message?: string;
}

type AuthProvider = 'local' | 'supabase';

interface SupabaseUserRow {
  id: string;
  name: string;
  role: string;
  site_id: string;
  password_hash: string;
  is_active?: boolean;
}

function getAuthProvider(): AuthProvider {
  return process.env.AUTH_PROVIDER === 'supabase' ? 'supabase' : 'local';
}

function toSessionUser(row: {
  id: string;
  name: string;
  role: string;
  siteId?: string;
  site_id?: string;
}): SessionUser | null {
  if (
    row.role !== 'superAdmin' &&
    row.role !== 'financeAdmin' &&
    row.role !== 'siteAdmin' &&
    row.role !== 'staff'
  ) {
    return null;
  }

  const rawSiteId = typeof row.siteId === 'string' ? row.siteId : row.site_id;
  const siteId = rawSiteId === 'all' ? 'sanxing' : rawSiteId;
  if (!siteId) return null;

  return {
    id: row.id,
    name: row.name,
    role: row.role,
    siteId,
  };
}

async function loginWithLocal(name: string, password: string): Promise<LoginResult> {
  const user = await prisma.user.findUnique({ where: { name } });
  if (!user || !user.isActive) {
    return { success: false, message: '帳號或密碼錯誤' };
  }

  const ok = await verifyPassword(password, user.passwordHash);
  if (!ok) {
    return { success: false, message: '帳號或密碼錯誤' };
  }

  const sessionUser = toSessionUser(user);
  if (!sessionUser) {
    return { success: false, message: '帳號角色設定錯誤，請聯絡管理員' };
  }

  return { success: true, user: sessionUser };
}

async function loginWithSupabase(name: string, password: string): Promise<LoginResult> {
  const supabaseUrl = process.env.SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl || !serviceRoleKey) {
    return { success: false, message: 'Supabase 設定不完整（缺少 SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY）' };
  }

  const queryName = encodeURIComponent(name);
  const response = await fetch(
    `${supabaseUrl}/rest/v1/users?name=eq.${queryName}&select=id,name,role,site_id,password_hash,is_active&limit=1`,
    {
      headers: {
        apikey: serviceRoleKey,
        Authorization: `Bearer ${serviceRoleKey}`,
      },
      cache: 'no-store',
    }
  );

  if (!response.ok) {
    return { success: false, message: 'Supabase 登入服務暫時無法使用' };
  }

  const rows = (await response.json()) as SupabaseUserRow[];
  const row = Array.isArray(rows) && rows.length > 0 ? rows[0] : null;
  if (!row || row.is_active === false) {
    return { success: false, message: '帳號或密碼錯誤' };
  }

  const ok = await verifyPassword(password, row.password_hash || '');
  if (!ok) {
    return { success: false, message: '帳號或密碼錯誤' };
  }

  const sessionUser = toSessionUser(row);
  if (!sessionUser) {
    return { success: false, message: '帳號角色設定錯誤，請聯絡管理員' };
  }

  return { success: true, user: sessionUser };
}

export async function authenticateUser(name: string, password: string): Promise<LoginResult> {
  const provider = getAuthProvider();

  if (provider === 'supabase') {
    return loginWithSupabase(name, password);
  }

  return loginWithLocal(name, password);
}
