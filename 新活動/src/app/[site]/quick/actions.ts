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
  buildQuickSlotStatusMap,
  buildQuickTransportSelectionSets,
  parseQuickMealSource,
  resolveQuickActivitySyncTarget,
  type QuickMealSource,
  type QuickSlotStatus,
  isQuickElderTransportTrip,
  quickMarker,
  resolveQuickSelectedIds,
  resolveQuickSlotStatuses,
  shouldCreateQuickTransportTrips,
  withQuickMealSource,
  withQuickParticipantStatus,
} from '@/lib/quick-registration';
import { requireUser } from '@/lib/session';
import { buildQuickMealSourceLabels } from '@/lib/meal-vendors';
import { assertDateNotMonthlyLocked } from '@/lib/monthly-lock-server';
import {
  BD03_TRANSPORT_UNIT_FEE,
  calculateBd03QuotaUsage,
  calculateBd03RemainingQuota,
  calculateTransportChargeForTrip,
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
    if (elderId && (rawStatus === 'regular' || rawStatus === 'unpaid')) {
      statuses.set(elderId, rawStatus);
    }
  }
  return statuses;
}

function getActiveSlotStatuses(statuses: Map<string, QuickSlotStatus>) {
  return new Map([...statuses].filter(([, status]) => status === 'regular' || status === 'unpaid'));
}

// validSources = 'selfPurchase'、'other'，加上該類別(長餐/外餐)目前啟用中的廠商 id。
function getMealSources(formData: FormData, fieldName: string, validSources: Set<string>) {
  const sources = new Map<string, QuickMealSource>();
  for (const rawValue of formData.getAll(fieldName)) {
    const [elderId, rawSource] = String(rawValue).split('|');
    if (elderId && rawSource && validSources.has(rawSource)) {
      sources.set(elderId, rawSource);
    }
  }
  return sources;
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
    const tripDate = formatDate(trip.date);
    if (!trip.elderId || tripDate >= selectedDate) continue;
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
  participants: Map<string, QuickSlotStatus>
) {
  const elderIds = [...participants.keys()];
  const existingActivityRows = await tx.activity.findMany({
    where: { siteId, date, time },
    select: {
      id: true,
      createdBy: true,
      leader: true,
      coLeader: true,
      recorder: true,
      materials: true,
      notes: true,
      purposes: true,
    },
    orderBy: { createdAt: 'desc' },
  });
  // 只取照片張數判斷是否為空白重複活動，避免把 base64 照片整包讀出來。
  const photoCounts =
    existingActivityRows.length > 0
      ? await tx.$queryRaw<{ id: string; count: number }[]>`
          SELECT id, COALESCE(array_length(photos, 1), 0)::int AS count
          FROM activities
          WHERE id = ANY(${existingActivityRows.map((activity) => activity.id)}::uuid[])
        `
      : [];
  const photoCountById = new Map(photoCounts.map((row) => [row.id, Number(row.count)]));
  const existingActivities = existingActivityRows.map((activity) => ({
    ...activity,
    photoCount: photoCountById.get(activity.id) ?? 0,
  }));
  const { existingActivity, duplicateIds, safeDuplicateIds } =
    resolveQuickActivitySyncTarget(existingActivities);

  if (duplicateIds.length > 0) {
    await tx.activityParticipant.deleteMany({ where: { activityId: { in: duplicateIds } } });
    if (safeDuplicateIds.length > 0) {
      await tx.activity.deleteMany({ where: { id: { in: safeDuplicateIds } } });
    }
  }

  if (elderIds.length === 0) {
    if (existingActivity) {
      await tx.activityParticipant.deleteMany({ where: { activityId: existingActivity.id } });
    }
    return;
  }

  if (existingActivity) {
    await tx.activity.update({
      where: { id: existingActivity.id },
      data: {
        topic,
        activityName: topic,
        createdBy: QUICK_AUTO_CREATED_BY,
      },
    });
    const existingParticipants = await tx.activityParticipant.findMany({
      where: { activityId: existingActivity.id },
      select: { elderId: true, notes: true },
    });
    const notesByElderId = new Map(
      existingParticipants.map((participant) => [participant.elderId, participant.notes])
    );
    await Promise.all(
      elderIds.map((elderId) => {
        const status = participants.get(elderId) ?? 'regular';
        return tx.activityParticipant.upsert({
          where: { activityId_elderId: { activityId: existingActivity.id, elderId } },
          create: {
            activityId: existingActivity.id,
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
      where: { activityId: existingActivity.id, elderId: { notIn: elderIds } },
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
      createdBy: QUICK_AUTO_CREATED_BY,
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
  await assertDateNotMonthlyLocked(siteId, date, 'quickRegistration');
  await assertDateNotMonthlyLocked(siteId, date, 'activities');
  await assertDateNotMonthlyLocked(siteId, date, 'finance');
  await assertDateNotMonthlyLocked(siteId, date, 'driverTrips');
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

  const [site, existingActivities, monthlyDriverTrips, existingAutoFinanceRecords, mealVendors] = await Promise.all([
    prisma.site.findUnique({ where: { id: siteId }, select: { feeRates: true } }),
    prisma.activity.findMany({
      where: { siteId, date, time: { in: [AM_LABEL, PM_LABEL] } },
      include: { participants: { select: { elderId: true, notes: true } } },
    }),
    prisma.driverTrip.findMany({
      where: {
        siteId,
        date: { gte: monthRange.start, lt: monthRange.end },
        notes: { startsWith: QUICK_AUTO_DRIVER_NOTE },
      },
      select: { elderId: true, direction: true, notes: true, date: true },
    }),
    prisma.financeRecord.findMany({
      where: {
        siteId,
        date,
        createdBy: QUICK_AUTO_CREATED_BY,
        category: { in: ['餐費收入', '外傭餐費收入'] },
      },
      select: { description: true },
    }),
    prisma.mealVendor.findMany({
      where: { siteId, isActive: true },
      select: { id: true, name: true, kind: true },
    }),
  ]);

  if (!site) throw new Error('據點不存在');

  const elderVendors = mealVendors.filter((vendor) => vendor.kind === 'elder');
  const caregiverVendors = mealVendors.filter((vendor) => vendor.kind === 'caregiver');
  const elderMealSourceLabels = buildQuickMealSourceLabels(elderVendors, siteId);
  const caregiverMealSourceLabels = buildQuickMealSourceLabels(caregiverVendors, siteId);
  const elderMealSources = getMealSources(
    formData,
    'mealSource',
    new Set(Object.keys(elderMealSourceLabels))
  );
  const caregiverMealSources = getMealSources(
    formData,
    'caregiverMealSource',
    new Set(Object.keys(caregiverMealSourceLabels))
  );

  for (const [elderId] of elderMealSources) {
    if (!meal.has(elderId)) elderMealSources.delete(elderId);
  }
  for (const [elderId] of caregiverMealSources) {
    if (!caregiverMeal.has(elderId)) caregiverMealSources.delete(elderId);
  }

  const preserveAM =
    slotAM.size === 0 &&
    (slotPM.size > 0 || dropoffPM.size > 0 || caregiverDropoffPM.size > 0);
  const preservePM =
    slotPM.size === 0 &&
    (slotAM.size > 0 || pickupAM.size > 0 || caregiverPickupAM.size > 0);
  const preserveMorningTransport =
    pickupAM.size === 0 &&
    caregiverPickupAM.size === 0 &&
    preserveAM;
  const preserveAfternoonTransport =
    dropoffPM.size === 0 &&
    caregiverDropoffPM.size === 0 &&
    preservePM;
  const resolvedSlotAM = resolveQuickSlotStatuses(
    slotAM,
    getActiveSlotStatuses(buildQuickSlotStatusMap(existingActivities, AM_LABEL)),
    preserveAM
  );
  const resolvedSlotPM = resolveQuickSlotStatuses(
    slotPM,
    getActiveSlotStatuses(buildQuickSlotStatusMap(existingActivities, PM_LABEL)),
    preservePM
  );
  const existingDayDriverTrips = monthlyDriverTrips.filter((trip) => formatDate(trip.date) === dateText);
  const existingTransportSelections = buildQuickTransportSelectionSets(existingDayDriverTrips);
  const resolvedPickupAM = resolveQuickSelectedIds(
    pickupAM,
    existingTransportSelections.pickupElders,
    preserveMorningTransport
  );
  const resolvedCaregiverPickupAM = resolveQuickSelectedIds(
    caregiverPickupAM,
    existingTransportSelections.caregiverPickupElders,
    preserveMorningTransport
  );
  const resolvedDropoffPM = resolveQuickSelectedIds(
    dropoffPM,
    existingTransportSelections.dropoffElders,
    preserveAfternoonTransport
  );
  const resolvedCaregiverDropoffPM = resolveQuickSelectedIds(
    caregiverDropoffPM,
    existingTransportSelections.caregiverDropoffElders,
    preserveAfternoonTransport
  );
  for (const elderId of meal) {
    if (elderMealSources.has(elderId)) continue;
    const existingSource = parseQuickMealSource(
      existingAutoFinanceRecords.find((record) =>
        record.description?.includes(quickMarker(elderId, 'meal'))
      )?.description
    );
    if (existingSource) elderMealSources.set(elderId, existingSource);
  }
  for (const elderId of caregiverMeal) {
    if (caregiverMealSources.has(elderId)) continue;
    const existingSource = parseQuickMealSource(
      existingAutoFinanceRecords.find((record) =>
        record.description?.includes(quickMarker(elderId, 'caregiverMeal'))
      )?.description
    );
    if (existingSource) caregiverMealSources.set(elderId, existingSource);
  }

  const selectedIds = new Set([
    ...resolvedSlotAM.keys(),
    ...resolvedSlotPM.keys(),
    ...resolvedPickupAM,
    ...resolvedDropoffPM,
    ...resolvedCaregiverPickupAM,
    ...resolvedCaregiverDropoffPM,
    ...meal,
    ...caregiverMeal,
  ]);
  const elders = await prisma.elder.findMany({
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
  });

  const elderMap = new Map(elders.map((elder) => [elder.id, elder]));
  const validSlotAM = new Map(
    [...resolvedSlotAM].filter(([elderId]) => elderMap.has(elderId))
  );
  const validSlotPM = new Map(
    [...resolvedSlotPM].filter(([elderId]) => elderMap.has(elderId))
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
    const transportTrips = shouldCreateQuickTransportTrips({
      amStatus,
      pmStatus,
      pickup: resolvedPickupAM.has(elder.id),
      dropoff: resolvedDropoffPM.has(elder.id),
      caregiverPickup: resolvedCaregiverPickupAM.has(elder.id),
      caregiverDropoff: resolvedCaregiverDropoffPM.has(elder.id),
    });
    const rates = getElderRates(elder, siteRates);

    if (billableAttendance && meal.has(elder.id)) {
      financeRecords.push({
        siteId,
        type: 'income',
        category: '餐費收入',
        amount: rates.mealFee,
        date,
        description: `${withQuickMealSource(
          `${dateText} ${elder.name} 用餐 × $${rates.mealFee}`,
          elderMealSources.get(elder.id) ?? '',
          elderMealSourceLabels[elderMealSources.get(elder.id) ?? ''] ?? ''
        )} ${quickMarker(elder.id, 'meal')}`,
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
        description: `${withQuickMealSource(
          `${dateText} ${elder.name} 外傭用餐 × $${rates.caregiverMealFee}`,
          caregiverMealSources.get(elder.id) ?? '',
          caregiverMealSourceLabels[caregiverMealSources.get(elder.id) ?? ''] ?? ''
        )} ${quickMarker(elder.id, 'caregiverMeal')}`,
        createdBy: QUICK_AUTO_CREATED_BY,
      });
    }

    if (billableAM && elder.isSelfFunded) {
      financeRecords.push({
        siteId,
        type: 'income',
        category: '自費活動費',
        amount: rates.selfFundedFee,
        date,
        description: `${dateText} ${elder.name} 上午自費活動 × $${rates.selfFundedFee} ${quickMarker(elder.id, 'selfAM')}`,
        createdBy: QUICK_AUTO_CREATED_BY,
      });
    }
    if (billablePM && elder.isSelfFunded) {
      financeRecords.push({
        siteId,
        type: 'income',
        category: '自費活動費',
        amount: rates.selfFundedFee,
        date,
        description: `${dateText} ${elder.name} 下午自費活動 × $${rates.selfFundedFee} ${quickMarker(elder.id, 'selfPM')}`,
        createdBy: QUICK_AUTO_CREATED_BY,
      });
    }

    const elderTransportCopay = calculateTransportCopay(elder.welfareStatus, BD03_TRANSPORT_UNIT_FEE);
    const welfareLabel = getWelfareStatusLabel(elder.welfareStatus);
    const welfareRate = Math.round(getWelfareCopayRate(elder.welfareStatus) * 100);
    const bd03Quota = elder.bd03Quota === null ? null : Number(elder.bd03Quota);
    const baseBd03TripCount = monthlyBd03TripCounts.get(elder.id) ?? 0;
    let plannedBd03TripCount = 0;
    const getTransportDescription = (label: string, marker: string) => {
      const previousTripCount = baseBd03TripCount + plannedBd03TripCount;
      plannedBd03TripCount += 1;
      const transportFee = calculateTransportChargeForTrip(
        elder.welfareStatus,
        bd03Quota,
        previousTripCount,
        BD03_TRANSPORT_UNIT_FEE
      );
      const tripCountAfter = previousTripCount + 1;
      const usedAfter = calculateBd03QuotaUsage(bd03Quota, tripCountAfter, BD03_TRANSPORT_UNIT_FEE);
      const remaining = calculateBd03RemainingQuota(bd03Quota, tripCountAfter, BD03_TRANSPORT_UNIT_FEE);
      const quotaText =
        remaining === null
          ? 'BD03額度未設定'
          : `BD03剩餘 ${formatCurrency(remaining)}${remaining < 0 ? '（BD03額度不足）' : ''}`;
      const chargeText =
        transportFee === BD03_TRANSPORT_UNIT_FEE
          ? `超過BD03可補助趟數，收全額 ${formatCurrency(BD03_TRANSPORT_UNIT_FEE)}`
          : `BD03 ${formatCurrency(BD03_TRANSPORT_UNIT_FEE)} × ${welfareLabel} ${welfareRate}% = ${formatCurrency(
              elderTransportCopay
            )}`;
      return {
        amount: transportFee,
        description: `${dateText} ${elder.name} ${label}交通自付額：${chargeText}；本月已扣 ${formatCurrency(usedAfter)}，${quotaText} ${marker}`,
      };
    };
    if (transportTrips.pickup) {
      driverExpense += rates.driverFee;
      const transportCharge = getTransportDescription('去程', quickMarker(elder.id, 'pickup'));
      financeRecords.push({
        siteId,
        type: 'income',
        category: '交通自付額',
        amount: transportCharge.amount,
        date,
        description: transportCharge.description,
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
    if (transportTrips.dropoff) {
      driverExpense += rates.driverFee;
      const transportCharge = getTransportDescription('回程', quickMarker(elder.id, 'dropoff'));
      financeRecords.push({
        siteId,
        type: 'income',
        category: '交通自付額',
        amount: transportCharge.amount,
        date,
        description: transportCharge.description,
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
    if (transportTrips.caregiverPickup) {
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
    if (transportTrips.caregiverDropoff) {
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
      await upsertActivityForSlot(tx, siteId, date, AM_LABEL, topicAM, validSlotAM);
      await upsertActivityForSlot(tx, siteId, date, PM_LABEL, topicPM, validSlotPM);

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
