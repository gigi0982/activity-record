'use server';

import { revalidatePath } from 'next/cache';
import { prisma } from '@/lib/prisma';
import { requireUser } from '@/lib/session';
import { writeAuditLog } from '@/lib/audit-log';
import { initialBd03QuotaActionState, type Bd03QuotaActionState } from './state';

function parseQuota(rawValue: FormDataEntryValue | null) {
  const raw = String(rawValue || '').trim();
  if (!raw) return null;
  const value = Number(raw);
  if (!Number.isFinite(value) || value < 0) throw new Error('BD03 額度格式錯誤');
  return value;
}

export async function updateBd03Quota(
  _prevState: Bd03QuotaActionState,
  formData: FormData
): Promise<Bd03QuotaActionState> {
  const submittedQuotaText = String(formData.get('bd03Quota') || '').trim();
  try {
    const user = await requireUser();
    if (user.role !== 'superAdmin') throw new Error('只有超級管理員可以修改 BD03 額度');

    const elderId = String(formData.get('elderId') || '').trim();
    if (!elderId) throw new Error('找不到要更新的長者');

    const quota = parseQuota(submittedQuotaText);
    const elder = await prisma.elder.findUnique({
      where: { id: elderId },
      select: {
        id: true,
        name: true,
        siteId: true,
        bd03Quota: true,
      },
    });
    if (!elder) throw new Error('長者不存在或已被刪除');

    const previousQuota = elder.bd03Quota === null ? null : Number(elder.bd03Quota);
    if (previousQuota === quota) {
      return {
        status: 'success',
        message: '額度未變更',
        savedQuota: quota,
        formQuotaText: quota === null ? '' : String(quota),
      };
    }

    await prisma.elder.update({
      where: { id: elder.id },
      data: { bd03Quota: quota },
    });

    await writeAuditLog({
      action: 'admin.bd03_quota.updated',
      siteId: elder.siteId,
      targetType: 'elder.bd03_quota',
      targetId: elder.id,
      user,
      metadata: {
        elderName: elder.name,
        previousQuota,
        nextQuota: quota,
      },
    });

    revalidatePath('/admin/bd03');
    revalidatePath(`/${elder.siteId}`);
    revalidatePath(`/${elder.siteId}/elders`);
    revalidatePath(`/${elder.siteId}/elders/${elder.id}`);
    revalidatePath(`/${elder.siteId}/quick`);
    revalidatePath(`/${elder.siteId}/fees`);

    return {
      status: 'success',
      message: `${elder.name} 的 BD03 額度已更新`,
      savedQuota: quota,
      formQuotaText: quota === null ? '' : String(quota),
    };
  } catch (error) {
    return {
      ...initialBd03QuotaActionState,
      status: 'error',
      message: error instanceof Error ? error.message : '更新失敗，請稍後再試',
      formQuotaText: submittedQuotaText,
    };
  }
}
