'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { Prisma } from '@prisma/client';
import { DEFAULT_FEE_RATES } from '@/config/sites';
import { canAccessSite } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { requireUser } from '@/lib/session';

const AUTO_CREATED_BY = '快速登記';
const AUTO_DRIVER_NOTE = '快速登記自動帶入';
const QUICK_MARKER_PREFIX = 'quick';
const AM_LABEL = '上午';
const PM_LABEL = '下午';

type QuickElder = {
  id: string;
  name: string;
  isSelfFunded: boolean;
  isForeign: boolean;
};

type SiteRates = {
  mealFee?: number;
  transportFee?: number;
  foreignTransportFee?: number;
  selfFundedFee?: number;
  driverFee?: number;
};

function guard(siteId: string, user: Awaited<ReturnType<typeof requireUser>>) {
  // Staff can record attendance; fee-rate edits remain restricted in fee-settings/actions.ts.
  if (!canAccessSite(user, siteId)) throw new Error('FORBIDDEN');
}

function getCheckedSet(formData: FormData, name: string) {
  return new Set(formData.getAll(name).map(String).filter(Boolean));
}

function getRates(raw: unknown) {
  const rates = (raw || {}) as SiteRates;
  return {
    mealFee: Number(rates.mealFee ?? DEFAULT_FEE_RATES.ELDER_MEAL),
    normalTransportFee: Number(rates.transportFee ?? DEFAULT_FEE_RATES.TRANSPORT_NORMAL),
    foreignTransportFee: Number(rates.foreignTransportFee ?? DEFAULT_FEE_RATES.TRANSPORT_FOREIGN),
    selfFundedFee: Number(rates.selfFundedFee ?? DEFAULT_FEE_RATES.SELF_FUNDED_FEE),
    driverFee: Number(rates.driverFee ?? DEFAULT_FEE_RATES.DRIVER_PER_TRIP),
  };
}

function transportFeeFor(elder: QuickElder, rates: ReturnType<typeof getRates>) {
  return elder.isForeign ? rates.foreignTransportFee : rates.normalTransportFee;
}

function quickMarker(elderId: string, kind: 'meal' | 'selfAM' | 'selfPM' | 'pickup' | 'dropoff') {
  return `[${QUICK_MARKER_PREFIX}:${elderId}:${kind}]`;
}

function parseDateInput(dateText: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateText)) throw new Error('日期格式錯誤');
  const [year, month, day] = dateText.split('-').map(Number);
  if (month < 1 || month > 12 || day < 1 || day > 31) throw new Error('日期格式錯誤');
  const candidate = new Date(Date.UTC(year, month - 1, day));
  if (
    candidate.getUTCFullYear() !== year ||
    candidate.getUTCMonth() !== month - 1 ||
    candidate.getUTCDate() !== day
  ) {
    throw new Error('日期格式錯誤');
  }
  return new Date(Date.UTC(year, month - 1, day));
}

async function upsertActivityForSlot(
  tx: Prisma.TransactionClient,
  siteId: string,
  date: Date,
  time: string,
  topic: string,
  elderIds: string[],
  userName: string
) {
  const existingActivities = await tx.activity.findMany({
    where: { siteId, date, time },
    select: { id: true },
    orderBy: { createdAt: 'desc' },
  });
  const existing = existingActivities[0];
  const duplicateIds = existingActivities.slice(1).map((activity) => activity.id);

  if (duplicateIds.length > 0) {
    await tx.activityParticipant.deleteMany({ where: { activityId: { in: duplicateIds } } });
  }

  if (elderIds.length === 0) {
    if (existing) {
      await tx.activityParticipant.deleteMany({ where: { activityId: existing.id } });
    }
    return;
  }

  if (existing) {
    await tx.activity.update({
      where: { id: existing.id },
      data: {
        topic,
        activityName: topic,
        createdBy: userName,
      },
    });
    await Promise.all(
      elderIds.map((elderId) =>
        tx.activityParticipant.upsert({
          where: { activityId_elderId: { activityId: existing.id, elderId } },
          create: { activityId: existing.id, elderId },
          update: {},
        })
      )
    );
    await tx.activityParticipant.deleteMany({
      where: { activityId: existing.id, elderId: { notIn: elderIds } },
    });
    return;
  }

  await tx.activity.create({
    data: {
      siteId,
      date,
      time,
      topic,
      activityName: topic,
      createdBy: userName,
      participants: {
        create: elderIds.map((elderId) => ({ elderId })),
      },
    },
  });
}

export async function saveQuickAttendance(siteId: string, formData: FormData) {
  const user = await requireUser();
  guard(siteId, user);

  const dateText = String(formData.get('date') || '');
  if (!dateText) throw new Error('日期為必填');

  const date = parseDateInput(dateText);
  const topicAM = String(formData.get('topicAM') || '快速活動').trim() || '快速活動';
  const topicPM = String(formData.get('topicPM') || '快速活動').trim() || '快速活動';

  const attendAM = getCheckedSet(formData, 'attendAM');
  const attendPM = getCheckedSet(formData, 'attendPM');
  const pickupAM = getCheckedSet(formData, 'pickupAM');
  const pickupPM = getCheckedSet(formData, 'pickupPM');
  const meal = getCheckedSet(formData, 'meal');
  const selfAM = getCheckedSet(formData, 'selfAM');
  const selfPM = getCheckedSet(formData, 'selfPM');
  const selectedIds = new Set([
    ...attendAM,
    ...attendPM,
    ...pickupAM,
    ...pickupPM,
    ...meal,
    ...selfAM,
    ...selfPM,
  ]);

  const [site, elders] = await Promise.all([
    prisma.site.findUnique({ where: { id: siteId }, select: { feeRates: true } }),
    prisma.elder.findMany({
      where: { siteId, isActive: true, id: { in: [...selectedIds] } },
      select: { id: true, name: true, isSelfFunded: true, isForeign: true },
    }),
  ]);

  if (!site) throw new Error('據點不存在');

  const elderMap = new Map(elders.map((elder) => [elder.id, elder]));
  const amIds = [...attendAM].filter((id) => elderMap.has(id));
  const pmIds = [...attendPM].filter((id) => elderMap.has(id));
  const rates = getRates(site.feeRates);

  let driverExpense = 0;
  const driverTrips: Prisma.DriverTripCreateManyInput[] = [];
  const financeRecords: Prisma.FinanceRecordCreateManyInput[] = [];

  for (const elder of elders) {
    const hasAM = attendAM.has(elder.id);
    const hasPM = attendPM.has(elder.id);
    if (!hasAM && !hasPM) continue;

    if (meal.has(elder.id)) {
      financeRecords.push({
        siteId,
        type: 'income',
        category: '餐費收入',
        amount: rates.mealFee,
        date,
        description: `${dateText} ${elder.name} 用餐 × $${rates.mealFee} ${quickMarker(elder.id, 'meal')}`,
        createdBy: AUTO_CREATED_BY,
      });
    }

    if (hasAM && selfAM.has(elder.id)) {
      financeRecords.push({
        siteId,
        type: 'income',
        category: '自費活動費',
        amount: rates.selfFundedFee,
        date,
        description: `${dateText} ${elder.name} 上午自費 × $${rates.selfFundedFee} ${quickMarker(elder.id, 'selfAM')}`,
        createdBy: AUTO_CREATED_BY,
      });
    }
    if (hasPM && selfPM.has(elder.id)) {
      financeRecords.push({
        siteId,
        type: 'income',
        category: '自費活動費',
        amount: rates.selfFundedFee,
        date,
        description: `${dateText} ${elder.name} 下午自費 × $${rates.selfFundedFee} ${quickMarker(elder.id, 'selfPM')}`,
        createdBy: AUTO_CREATED_BY,
      });
    }

    const elderTransportFee = transportFeeFor(elder, rates);
    if (hasAM && pickupAM.has(elder.id)) {
      driverExpense += rates.driverFee;
      financeRecords.push({
        siteId,
        type: 'income',
        category: '交通自付額',
        amount: elderTransportFee,
        date,
        description: `${dateText} ${elder.name} 去程交通自付額 × $${elderTransportFee} ${quickMarker(elder.id, 'pickup')}`,
        createdBy: AUTO_CREATED_BY,
      });
      driverTrips.push({
        siteId,
        date,
        elderId: elder.id,
        direction: 'pickup',
        fee: rates.driverFee,
        notes: `${AUTO_DRIVER_NOTE}：${elder.name} 去程`,
      });
    }
    if (hasPM && pickupPM.has(elder.id)) {
      driverExpense += rates.driverFee;
      financeRecords.push({
        siteId,
        type: 'income',
        category: '交通自付額',
        amount: elderTransportFee,
        date,
        description: `${dateText} ${elder.name} 回程交通自付額 × $${elderTransportFee} ${quickMarker(elder.id, 'dropoff')}`,
        createdBy: AUTO_CREATED_BY,
      });
      driverTrips.push({
        siteId,
        date,
        elderId: elder.id,
        direction: 'dropoff',
        fee: rates.driverFee,
        notes: `${AUTO_DRIVER_NOTE}：${elder.name} 回程`,
      });
    }
  }

  await prisma.$transaction(
    async (tx) => {
      await upsertActivityForSlot(tx, siteId, date, AM_LABEL, topicAM, amIds, user.name);
      await upsertActivityForSlot(tx, siteId, date, PM_LABEL, topicPM, pmIds, user.name);

      await tx.financeRecord.deleteMany({
        where: {
          siteId,
          date,
          createdBy: AUTO_CREATED_BY,
          category: { in: ['餐費收入', '交通自付額', '自費活動費', '駕駛薪資'] },
        },
      });
      await tx.driverTrip.deleteMany({
        where: {
          siteId,
          date,
          notes: { startsWith: AUTO_DRIVER_NOTE },
        },
      });

      if (driverExpense > 0) {
        financeRecords.push({
          siteId,
          type: 'expense',
          category: '駕駛薪資',
          amount: driverExpense,
          date,
          description: `${dateText} 接送 ${driverTrips.length} 趟 × $${rates.driverFee}`,
          createdBy: AUTO_CREATED_BY,
        });
      }

      if (financeRecords.length > 0) {
        await tx.financeRecord.createMany({ data: financeRecords });
      }
      if (driverTrips.length > 0) {
        await tx.driverTrip.createMany({ data: driverTrips });
      }
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.Serializable }
  );

  revalidatePath(`/${siteId}/activities`);
  revalidatePath(`/${siteId}/fees`);
  revalidatePath(`/${siteId}/driver-report`);
  revalidatePath(`/${siteId}/quick`);
  redirect(`/${siteId}/quick?saved=1&date=${encodeURIComponent(dateText)}`);
}
