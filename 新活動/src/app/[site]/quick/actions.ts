'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { Prisma } from '@prisma/client';
import { DEFAULT_FEE_RATES } from '@/config/sites';
import { canAccessSite } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import {
  AM_LABEL,
  PM_LABEL,
  QUICK_AUTO_CREATED_BY,
  QUICK_AUTO_DRIVER_NOTE,
  type QuickSlotStatus,
  isQuickElderTransportTrip,
  quickMarker,
  withQuickParticipantStatus,
} from '@/lib/quick-registration';
import { requireUser } from '@/lib/session';
import {
  BD03_TRANSPORT_UNIT_FEE,
  calculateBd03Usage,
  calculateTransportCopay,
  formatCurrency,
  getWelfareCopayRate,
  getWelfareStatusLabel,
} from '@/lib/transport-billing';
import { formatDate, getMonthRange } from '@/lib/utils';

type QuickElder = {
  id: string;
  name: string;
  isSelfFunded: boolean;
  isForeign: boolean;
  feeOverrides: Prisma.JsonValue | null;
  bd03Quota: Prisma.Decimal | null;
  welfareStatus: string | null;
};

type SiteRates = {
  mealFee?: number;
  transportFee?: number;
  foreignTransportFee?: number;
  selfFundedFee?: number;
  driverFee?: number;
  caregiverMealFee?: number;
  caregiverTransportFee?: number;
  caregiverDriverFee?: number;
};

function guard(siteId: string, user: Awaited<ReturnType<typeof requireUser>>) {
  // Staff can record attendance; fee-rate edits remain restricted in fee-settings/actions.ts.
  if (!canAccessSite(user, siteId)) throw new Error('FORBIDDEN');
}

function getCheckedSet(formData: FormData, name: string) {
  return new Set(formData.getAll(name).map(String).filter(Boolean));
}

function getSlotStatuses(formData: FormData, name: string) {
  const statuses = new Map<string, QuickSlotStatus>();
  for (const rawValue of formData.getAll(name)) {
    const [elderId, rawStatus] = String(rawValue).split('|');
    if (
      elderId &&
      (rawStatus === 'regular' || rawStatus === 'unpaid' || rawStatus === 'pending')
    ) {
      statuses.set(elderId, rawStatus);
    }
  }
  return statuses;
}

function getRates(raw: unknown) {
  const rates = (raw || {}) as SiteRates;
  return {
    mealFee: Number(rates.mealFee ?? DEFAULT_FEE_RATES.ELDER_MEAL),
    normalTransportFee: Number(rates.transportFee ?? DEFAULT_FEE_RATES.TRANSPORT_NORMAL),
    foreignTransportFee: Number(rates.foreignTransportFee ?? DEFAULT_FEE_RATES.TRANSPORT_FOREIGN),
    selfFundedFee: Number(rates.selfFundedFee ?? DEFAULT_FEE_RATES.SELF_FUNDED_FEE),
    driverFee: Number(rates.driverFee ?? DEFAULT_FEE_RATES.DRIVER_PER_TRIP),
    caregiverMealFee: Number(rates.caregiverMealFee ?? DEFAULT_FEE_RATES.CAREGIVER_MEAL),
    caregiverTransportFee: Number(
      rates.caregiverTransportFee ?? DEFAULT_FEE_RATES.CAREGIVER_TRANSPORT
    ),
    caregiverDriverFee: Number(rates.caregiverDriverFee ?? DEFAULT_FEE_RATES.CAREGIVER_DRIVER),
  };
}

type EffectiveRates = ReturnType<typeof getRates>;

function getOverrideNumber(raw: unknown, key: keyof SiteRates) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const value = (raw as Record<string, unknown>)[key];
  if (value === undefined || value === null || value === '') return undefined;
  const numberValue = Number(value);
  return Number.isFinite(numberValue) && numberValue >= 0 ? numberValue : undefined;
}

function getElderRates(elder: QuickElder, siteRates: EffectiveRates): EffectiveRates {
  return {
    mealFee: getOverrideNumber(elder.feeOverrides, 'mealFee') ?? siteRates.mealFee,
    normalTransportFee:
      getOverrideNumber(elder.feeOverrides, 'transportFee') ?? siteRates.normalTransportFee,
    foreignTransportFee:
      getOverrideNumber(elder.feeOverrides, 'foreignTransportFee') ?? siteRates.foreignTransportFee,
    selfFundedFee:
      getOverrideNumber(elder.feeOverrides, 'selfFundedFee') ?? siteRates.selfFundedFee,
    driverFee: getOverrideNumber(elder.feeOverrides, 'driverFee') ?? siteRates.driverFee,
    caregiverMealFee:
      getOverrideNumber(elder.feeOverrides, 'caregiverMealFee') ?? siteRates.caregiverMealFee,
    caregiverTransportFee:
      getOverrideNumber(elder.feeOverrides, 'caregiverTransportFee') ??
      siteRates.caregiverTransportFee,
    caregiverDriverFee:
      getOverrideNumber(elder.feeOverrides, 'caregiverDriverFee') ?? siteRates.caregiverDriverFee,
  };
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

function countMonthlyBd03Trips(
  trips: {
    elderId: string | null;
    direction: string;
    notes: string | null;
    date: Date;
  }[],
  selectedDate: string
) {
  const tripCounts = new Map<string, number>();
  for (const trip of trips) {
    if (!trip.elderId || formatDate(trip.date) === selectedDate) continue;
    if (
      (trip.direction === 'pickup' || trip.direction === 'dropoff') &&
      isQuickElderTransportTrip(trip.notes, trip.elderId, trip.direction)
    ) {
      tripCounts.set(trip.elderId, (tripCounts.get(trip.elderId) ?? 0) + 1);
    }
  }
  return tripCounts;
}

async function upsertActivityForSlot(
  tx: Prisma.TransactionClient,
  siteId: string,
  date: Date,
  time: string,
  topic: string,
  participants: Map<string, QuickSlotStatus>,
  userName: string
) {
  const elderIds = [...participants.keys()];
  const existingActivities = await tx.activity.findMany({
    where: { siteId, date, time },
    select: {
      id: true,
      leader: true,
      coLeader: true,
      recorder: true,
      materials: true,
      notes: true,
      photos: true,
      purposes: true,
    },
    orderBy: { createdAt: 'desc' },
  });
  const existing = existingActivities[0];
  const duplicateIds = existingActivities.slice(1).map((activity) => activity.id);
  const safeDuplicateIds = existingActivities
    .slice(1)
    .filter(
      (activity) =>
        !activity.leader &&
        !activity.coLeader &&
        !activity.recorder &&
        !activity.materials &&
        !activity.notes &&
        activity.photos.length === 0 &&
        activity.purposes.length === 0
    )
    .map((activity) => activity.id);

  if (duplicateIds.length > 0) {
    await tx.activityParticipant.deleteMany({ where: { activityId: { in: duplicateIds } } });
    if (safeDuplicateIds.length > 0) {
      await tx.activity.deleteMany({ where: { id: { in: safeDuplicateIds } } });
    }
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
    const existingParticipants = await tx.activityParticipant.findMany({
      where: { activityId: existing.id },
      select: { elderId: true, notes: true },
    });
    const notesByElderId = new Map(
      existingParticipants.map((participant) => [participant.elderId, participant.notes])
    );
    await Promise.all(
      elderIds.map((elderId) => {
        const status = participants.get(elderId) ?? 'regular';
        return tx.activityParticipant.upsert({
          where: { activityId_elderId: { activityId: existing.id, elderId } },
          create: {
            activityId: existing.id,
            elderId,
            notes: withQuickParticipantStatus(null, status),
          },
          update: {
            notes: withQuickParticipantStatus(notesByElderId.get(elderId), status),
          },
        });
      })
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
        create: elderIds.map((elderId) => ({
          elderId,
          notes: withQuickParticipantStatus(null, participants.get(elderId) ?? 'regular'),
        })),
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
  const monthRange = getMonthRange(dateText.slice(0, 7));
  const topicAM = String(formData.get('topicAM') || '快速活動').trim() || '快速活動';
  const topicPM = String(formData.get('topicPM') || '快速活動').trim() || '快速活動';

  const slotAM = getSlotStatuses(formData, 'slotAM');
  const slotPM = getSlotStatuses(formData, 'slotPM');
  const pickupAM = getCheckedSet(formData, 'pickupAM');
  const dropoffPM = getCheckedSet(formData, 'dropoffPM');
  const caregiverPickupAM = getCheckedSet(formData, 'caregiverPickupAM');
  const caregiverDropoffPM = getCheckedSet(formData, 'caregiverDropoffPM');
  const meal = getCheckedSet(formData, 'meal');
  const caregiverMeal = getCheckedSet(formData, 'caregiverMeal');
  const selfAM = getCheckedSet(formData, 'selfAM');
  const selfPM = getCheckedSet(formData, 'selfPM');
  const selectedIds = new Set([
    ...slotAM.keys(),
    ...slotPM.keys(),
    ...pickupAM,
    ...dropoffPM,
    ...caregiverPickupAM,
    ...caregiverDropoffPM,
    ...meal,
    ...caregiverMeal,
    ...selfAM,
    ...selfPM,
  ]);

  const [site, elders, monthlyDriverTrips] = await Promise.all([
    prisma.site.findUnique({ where: { id: siteId }, select: { feeRates: true } }),
    prisma.elder.findMany({
      where: { siteId, isActive: true, id: { in: [...selectedIds] } },
      select: {
        id: true,
        name: true,
        isSelfFunded: true,
        isForeign: true,
        feeOverrides: true,
        bd03Quota: true,
        welfareStatus: true,
      },
    }),
    prisma.driverTrip.findMany({
      where: {
        siteId,
        date: { gte: monthRange.start, lt: monthRange.end },
        notes: { startsWith: QUICK_AUTO_DRIVER_NOTE },
      },
      select: { elderId: true, direction: true, notes: true, date: true },
    }),
  ]);

  if (!site) throw new Error('據點不存在');

  const elderMap = new Map(elders.map((elder) => [elder.id, elder]));
  const validSlotAM = new Map(
    [...slotAM].filter(([elderId]) => elderMap.has(elderId))
  );
  const validSlotPM = new Map(
    [...slotPM].filter(([elderId]) => elderMap.has(elderId))
  );
  const siteRates = getRates(site.feeRates);
  const monthlyBd03TripCounts = countMonthlyBd03Trips(monthlyDriverTrips, dateText);

  let driverExpense = 0;
  const driverTrips: Prisma.DriverTripCreateManyInput[] = [];
  const financeRecords: Prisma.FinanceRecordCreateManyInput[] = [];

  for (const elder of elders) {
    const amStatus = validSlotAM.get(elder.id);
    const pmStatus = validSlotPM.get(elder.id);
    const hasAM = !!amStatus;
    const hasPM = !!pmStatus;
    const billableAM = amStatus === 'regular';
    const billablePM = pmStatus === 'regular';
    if (!hasAM && !hasPM) continue;
    const billableAttendance = billableAM || billablePM;
    const rates = getElderRates(elder, siteRates);

    if (billableAttendance && meal.has(elder.id)) {
      financeRecords.push({
        siteId,
        type: 'income',
        category: '餐費收入',
        amount: rates.mealFee,
        date,
        description: `${dateText} ${elder.name} 用餐 × $${rates.mealFee} ${quickMarker(elder.id, 'meal')}`,
        createdBy: QUICK_AUTO_CREATED_BY,
      });
    }

    if (billableAttendance && caregiverMeal.has(elder.id)) {
      financeRecords.push({
        siteId,
        type: 'income',
        category: '外傭餐費收入',
        amount: rates.caregiverMealFee,
        date,
        description: `${dateText} ${elder.name} 外傭用餐 × $${rates.caregiverMealFee} ${quickMarker(elder.id, 'caregiverMeal')}`,
        createdBy: QUICK_AUTO_CREATED_BY,
      });
    }

    if (billableAM && selfAM.has(elder.id)) {
      financeRecords.push({
        siteId,
        type: 'income',
        category: '自費活動費',
        amount: rates.selfFundedFee,
        date,
        description: `${dateText} ${elder.name} 上午自費 × $${rates.selfFundedFee} ${quickMarker(elder.id, 'selfAM')}`,
        createdBy: QUICK_AUTO_CREATED_BY,
      });
    }
    if (billablePM && selfPM.has(elder.id)) {
      financeRecords.push({
        siteId,
        type: 'income',
        category: '自費活動費',
        amount: rates.selfFundedFee,
        date,
        description: `${dateText} ${elder.name} 下午自費 × $${rates.selfFundedFee} ${quickMarker(elder.id, 'selfPM')}`,
        createdBy: QUICK_AUTO_CREATED_BY,
      });
    }

    const elderTransportFee = calculateTransportCopay(elder.welfareStatus, BD03_TRANSPORT_UNIT_FEE);
    const welfareLabel = getWelfareStatusLabel(elder.welfareStatus);
    const welfareRate = Math.round(getWelfareCopayRate(elder.welfareStatus) * 100);
    const bd03Quota = elder.bd03Quota === null ? null : Number(elder.bd03Quota);
    const baseBd03Used = calculateBd03Usage(
      monthlyBd03TripCounts.get(elder.id) ?? 0,
      BD03_TRANSPORT_UNIT_FEE
    );
    let plannedBd03Usage = 0;
    const getTransportDescription = (label: string, marker: string) => {
      plannedBd03Usage += BD03_TRANSPORT_UNIT_FEE;
      const usedAfter = baseBd03Used + plannedBd03Usage;
      const remaining = bd03Quota === null ? null : bd03Quota - usedAfter;
      const quotaText =
        remaining === null
          ? 'BD03額度未設定'
          : `BD03剩餘 ${formatCurrency(remaining)}${remaining < 0 ? '（BD03額度不足）' : ''}`;
      return `${dateText} ${elder.name} ${label}交通自付額：BD03 ${formatCurrency(
        BD03_TRANSPORT_UNIT_FEE
      )} × ${welfareLabel} ${welfareRate}% = ${formatCurrency(
        elderTransportFee
      )}；本月已扣 ${formatCurrency(usedAfter)}，${quotaText} ${marker}`;
    };
    if (billableAM && pickupAM.has(elder.id)) {
      driverExpense += rates.driverFee;
      financeRecords.push({
        siteId,
        type: 'income',
        category: '交通自付額',
        amount: elderTransportFee,
        date,
        description: getTransportDescription('去程', quickMarker(elder.id, 'pickup')),
        createdBy: QUICK_AUTO_CREATED_BY,
      });
      driverTrips.push({
        siteId,
        date,
        elderId: elder.id,
        direction: 'pickup',
        fee: rates.driverFee,
        notes: `${QUICK_AUTO_DRIVER_NOTE}：${elder.name} 去程 ${quickMarker(elder.id, 'pickup')}`,
      });
    }
    if (billablePM && dropoffPM.has(elder.id)) {
      driverExpense += rates.driverFee;
      financeRecords.push({
        siteId,
        type: 'income',
        category: '交通自付額',
        amount: elderTransportFee,
        date,
        description: getTransportDescription('回程', quickMarker(elder.id, 'dropoff')),
        createdBy: QUICK_AUTO_CREATED_BY,
      });
      driverTrips.push({
        siteId,
        date,
        elderId: elder.id,
        direction: 'dropoff',
        fee: rates.driverFee,
        notes: `${QUICK_AUTO_DRIVER_NOTE}：${elder.name} 回程 ${quickMarker(elder.id, 'dropoff')}`,
      });
    }
    if (billableAM && caregiverPickupAM.has(elder.id)) {
      driverExpense += rates.caregiverDriverFee;
      financeRecords.push({
        siteId,
        type: 'income',
        category: '外傭交通費',
        amount: rates.caregiverTransportFee,
        date,
        description: `${dateText} ${elder.name} 外傭去程交通費 × $${rates.caregiverTransportFee} ${quickMarker(elder.id, 'caregiverPickup')}`,
        createdBy: QUICK_AUTO_CREATED_BY,
      });
      driverTrips.push({
        siteId,
        date,
        elderId: elder.id,
        direction: 'pickup',
        fee: rates.caregiverDriverFee,
        notes: `${QUICK_AUTO_DRIVER_NOTE}：${elder.name} 外傭去程 ${quickMarker(elder.id, 'caregiverPickup')}`,
      });
    }
    if (billablePM && caregiverDropoffPM.has(elder.id)) {
      driverExpense += rates.caregiverDriverFee;
      financeRecords.push({
        siteId,
        type: 'income',
        category: '外傭交通費',
        amount: rates.caregiverTransportFee,
        date,
        description: `${dateText} ${elder.name} 外傭回程交通費 × $${rates.caregiverTransportFee} ${quickMarker(elder.id, 'caregiverDropoff')}`,
        createdBy: QUICK_AUTO_CREATED_BY,
      });
      driverTrips.push({
        siteId,
        date,
        elderId: elder.id,
        direction: 'dropoff',
        fee: rates.caregiverDriverFee,
        notes: `${QUICK_AUTO_DRIVER_NOTE}：${elder.name} 外傭回程 ${quickMarker(elder.id, 'caregiverDropoff')}`,
      });
    }
  }

  await prisma.$transaction(
    async (tx) => {
      await upsertActivityForSlot(tx, siteId, date, AM_LABEL, topicAM, validSlotAM, user.name);
      await upsertActivityForSlot(tx, siteId, date, PM_LABEL, topicPM, validSlotPM, user.name);

      await tx.financeRecord.deleteMany({
        where: {
          siteId,
          date,
          createdBy: QUICK_AUTO_CREATED_BY,
          category: {
            in: ['餐費收入', '外傭餐費收入', '交通自付額', '外傭交通費', '自費活動費', '駕駛薪資'],
          },
        },
      });
      await tx.driverTrip.deleteMany({
        where: {
          siteId,
          date,
          notes: { startsWith: QUICK_AUTO_DRIVER_NOTE },
        },
      });

      if (driverExpense > 0) {
        financeRecords.push({
          siteId,
          type: 'expense',
          category: '駕駛薪資',
          amount: driverExpense,
          date,
          description: `${dateText} 接送 ${driverTrips.length} 趟，含長者與外傭趟次`,
          createdBy: QUICK_AUTO_CREATED_BY,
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
  revalidatePath(`/${siteId}/reports/quarterly`);
  revalidatePath(`/${siteId}/reports/compare`);
  revalidatePath(`/${siteId}/quick`);
  redirect(`/${siteId}/quick?saved=1&date=${encodeURIComponent(dateText)}`);
}
