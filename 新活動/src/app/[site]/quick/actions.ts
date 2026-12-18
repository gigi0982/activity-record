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
  buildQuickRegistrationRows,
  countQuickElderTripsBefore,
  getQuickParticipantStatus,
  isQuickElderTransportTrip,
  parseQuickMealSource,
  resolveQuickActivitySyncTarget,
  type QuickMealSource,
  type QuickSlotStatus,
  quickMarker,
  quickRatingFingerprint,
  quickRowFingerprint,
  shouldCreateQuickTransportTrips,
  withQuickMealSource,
  withQuickParticipantStatus,
} from '@/lib/quick-registration';
import { requireUser } from '@/lib/session';
import { buildQuickMealSourceLabels, buildReconciliationMealSourceLabels } from '@/lib/meal-vendors';
import { assertDateNotMonthlyLocked } from '@/lib/monthly-lock-server';
import { getBd03QuotasForMonth } from '@/lib/bd03-quota-server';
import { buildTransportChargeLine, recalcLaterTransportCharges, normalizeWelfareStatusHistory, resolveWelfareStatusAsOf } from '@/lib/transport-billing';
import { syncDriverDailyExpense } from '@/lib/driver-expense';
import { BILLING_TX, isDriverWeekConfirmed } from '@/lib/billing-lock';
import { loadQuickDay } from '@/lib/quick-day';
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

function getMealSources(formData: FormData, fieldName: string) {
  const sources = new Map<string, QuickMealSource>();
  for (const rawValue of formData.getAll(fieldName)) {
    const [elderId, rawSource] = String(rawValue).split('|');
    if (elderId && rawSource) sources.set(elderId, rawSource);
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

// 只依「本次調整過的長者」同步單一時段的快速活動；沒調整的參與列（含評分、備註）一律不動。
async function syncQuickSlot(
  tx: Prisma.TransactionClient,
  siteId: string,
  date: Date,
  time: string,
  topic: string,
  topicBase: string,
  submitted: Map<string, QuickSlotStatus>,
  editedIds: Set<string>
) {
  const rows = await tx.activity.findMany({
    where: { siteId, date, time, createdBy: QUICK_AUTO_CREATED_BY },
    select: {
      id: true,
      createdBy: true, // resolveQuickActivitySyncTarget 靠它認出快速登記建立的活動
      topic: true,
      activityName: true,
      leader: true,
      coLeader: true,
      recorder: true,
      materials: true,
      notes: true,
      purposes: true,
      participants: {
        select: {
          id: true,
          elderId: true,
          notes: true,
          focusScore: true,
          interactionScore: true,
          attentionScore: true,
          level: true,
        },
      },
    },
    orderBy: { createdAt: 'desc' },
  });
  // 只取照片張數判斷是否為空白重複活動，避免把 base64 照片整包讀出來。
  const photoCounts =
    rows.length > 0
      ? await tx.$queryRaw<{ id: string; count: number }[]>`
          SELECT id, COALESCE(array_length(photos, 1), 0)::int AS count
          FROM activities
          WHERE id = ANY(${rows.map((activity) => activity.id)}::uuid[])
        `
      : [];
  const photoCountById = new Map(photoCounts.map((row) => [row.id, Number(row.count)]));
  const activities = rows.map((activity) => ({ ...activity, photoCount: photoCountById.get(activity.id) ?? 0 }));
  const { existingActivity: target, safeDuplicateIds } = resolveQuickActivitySyncTarget(activities);
  const participantsOf = new Map(activities.map((activity) => [activity.id, [...activity.participants]]));

  // 1. 併入「完全空白」的重複活動（沒有講師、照片，參與者也沒有評分或備註）。
  //    有資料的重複活動原樣保留，參與列不碰。
  for (const duplicateId of safeDuplicateIds) {
    const targetRows = participantsOf.get(target!.id)!;
    for (const row of participantsOf.get(duplicateId) ?? []) {
      if (targetRows.some((existing) => existing.elderId === row.elderId)) {
        await tx.activityParticipant.delete({ where: { id: row.id } });
      } else {
        await tx.activityParticipant.update({ where: { id: row.id }, data: { activityId: target!.id } });
        targetRows.push(row);
      }
    }
    await tx.activity.delete({ where: { id: duplicateId } });
    participantsOf.delete(duplicateId);
  }

  // 2. 只處理本次調整過的長者：有狀態就更新每一筆既有參與列的標記（評分與備註保留），
  //    沒有就補一筆；改成未到就刪除這位長者在本時段快速活動的參與列。
  const toCreate: { elderId: string; status: QuickSlotStatus }[] = [];
  for (const elderId of editedIds) {
    const status = submitted.get(elderId);
    const own = [...participantsOf.values()].flat().filter((row) => row.elderId === elderId);
    if (!status) {
      if (own.length > 0) {
        await tx.activityParticipant.deleteMany({ where: { id: { in: own.map((row) => row.id) } } });
      }
      continue;
    }
    if (own.length === 0) {
      toCreate.push({ elderId, status });
      continue;
    }
    for (const row of own) {
      if (getQuickParticipantStatus(row.notes) === status) continue;
      await tx.activityParticipant.update({
        where: { id: row.id },
        data: { notes: withQuickParticipantStatus(row.notes, status) },
      });
    }
  }

  // 3. 主題與新增的參與者
  const newRows = toCreate.map(({ elderId, status }) => ({
    elderId,
    notes: withQuickParticipantStatus(null, status),
  }));
  if (target) {
    if (topic !== topicBase && target.topic !== topic) {
      // 只有現值仍是開啟畫面時看到的主題才能改，否則會蓋掉同事剛改的。
      if ((target.topic ?? '').trim() !== topicBase) {
        throw new Error(
          `${time}的活動主題在你開啟畫面後已改為「${target.topic}」，這次整批沒有儲存。請記下要改的內容，重新整理頁面後再登打。`
        );
      }
      const nameFollowsTopic = !target.activityName || target.activityName === target.topic;
      await tx.activity.update({
        where: { id: target.id },
        data: { topic, ...(nameFollowsTopic ? { activityName: topic } : {}) },
        // Prisma 預設回傳整筆（含 photos），這裡只要 id。
        select: { id: true },
      });
    }
    if (toCreate.length > 0) {
      await tx.activityParticipant.createMany({
        data: newRows.map((row) => ({ ...row, activityId: target.id })),
      });
    }
  } else if (toCreate.length > 0) {
    await tx.activity.create({
      data: {
        siteId,
        date,
        time,
        topic,
        activityName: topic,
        createdBy: QUICK_AUTO_CREATED_BY,
        participants: { create: newRows },
      },
      select: { id: true },
    });
  }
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
  const topicBaseAM = String(formData.get('topicBaseAM') || '').trim();
  const topicBasePM = String(formData.get('topicBasePM') || '').trim();

  const slotAM = getSlotStatuses(formData, 'slotAM');
  const slotPM = getSlotStatuses(formData, 'slotPM');
  const pickupAM = getCheckedSet(formData, 'pickupAM');
  const dropoffPM = getCheckedSet(formData, 'dropoffPM');
  const caregiverPickupAM = getCheckedSet(formData, 'caregiverPickupAM');
  const caregiverDropoffPM = getCheckedSet(formData, 'caregiverDropoffPM');
  const meal = getCheckedSet(formData, 'meal');
  const caregiverMeal = getCheckedSet(formData, 'caregiverMeal');
  // 只重算本次調整過的長者；其他人（含已結案、同事剛登記的）的紀錄原封不動。
  const editedIds = getCheckedSet(formData, 'edited');
  const basesOf = (field: string) =>
    new Map(
      formData.getAll(field).map((value) => {
        const [elderId, ...base] = String(value).split('|');
        return [elderId, base.join('|')] as const;
      })
    );
  const rowBases = basesOf('rowBase');
  const ratingBasesAM = basesOf('ratingBaseAM');
  const ratingBasesPM = basesOf('ratingBasePM');

  // 不限 isActive：結案後仍要能更正歷史日期的登記。
  const elders = await prisma.elder.findMany({
    where: { siteId, id: { in: [...editedIds] } },
    select: {
      id: true,
      name: true,
      isSelfFunded: true,
      isForeign: true,
      feeOverrides: true,
      bd03Quota: true,
      welfareStatus: true,
      welfareStatusHistory: true,
    },
  });

  const targetIds = new Set(elders.map((elder) => elder.id));

  await prisma.$transaction(async (tx) => {
    for (const scope of ['quickRegistration', 'activities', 'finance', 'driverTrips'] as const) {
      await assertDateNotMonthlyLocked(tx, siteId, date, scope);
    }

    // 費率與廠商在帳務鎖內讀：等鎖期間改過費率或停用廠商，要用改完的結果。
    const [site, allMealVendors] = await Promise.all([
      tx.site.findUnique({ where: { id: siteId }, select: { feeRates: true } }),
      // 含停用廠商：歷史登記的來源要保留得住、寫得出名稱。
      tx.mealVendor.findMany({
        where: { siteId },
        select: { id: true, name: true, kind: true, isActive: true },
      }),
    ]);
    if (!site) throw new Error('據點不存在');

    const elderVendors = allMealVendors.filter((vendor) => vendor.kind === 'elder');
    const caregiverVendors = allMealVendors.filter((vendor) => vendor.kind === 'caregiver');
    const selectableElderSources = buildQuickMealSourceLabels(elderVendors.filter((vendor) => vendor.isActive), siteId);
    const selectableCaregiverSources = buildQuickMealSourceLabels(caregiverVendors.filter((vendor) => vendor.isActive), siteId);
    const elderMealSourceLabels = { ...buildReconciliationMealSourceLabels(elderVendors, siteId), ...selectableElderSources };
    const caregiverMealSourceLabels = { ...buildReconciliationMealSourceLabels(caregiverVendors, siteId), ...selectableCaregiverSources };

    // 本次調整的長者，當日登記若在開啟畫面後被別人改過，整批不寫入。
    const day = await loadQuickDay(tx, siteId, date);
    const stale = buildQuickRegistrationRows({ elders: elders.map((elder) => ({ ...elder, bd03Quota: null })), ...day }).filter(
      (row) => rowBases.get(row.id) !== quickRowFingerprint(row)
    );
    if (stale.length > 0) {
      throw new Error(
        `${stale.map((row) => row.name).join('、')}的當日登記在你開啟畫面後已被更新（或這是舊版畫面），為避免蓋掉對方的紀錄，這次整批沒有儲存。請記下要改的內容，重新整理頁面後再登打。`
      );
    }
    // 取消出席會刪掉整筆參與列：開啟畫面後才填的評分與備註，操作者沒看過就不能刪。
    const dropsUnseenRating = (elderId: string, time: string, submitted: Map<string, QuickSlotStatus>, bases: Map<string, string>) => {
      if (submitted.get(elderId)) return false;
      const current = quickRatingFingerprint(day.activities, time, elderId);
      return current !== '[]' && current !== bases.get(elderId);
    };
    const unseen = elders.filter(
      (elder) => dropsUnseenRating(elder.id, AM_LABEL, slotAM, ratingBasesAM) || dropsUnseenRating(elder.id, PM_LABEL, slotPM, ratingBasesPM)
    );
    if (unseen.length > 0) {
      throw new Error(
        `${unseen.map((elder) => elder.name).join('、')}的活動評分或備註在你開啟畫面後已被更新，取消出席會一併刪掉，這次整批沒有儲存。請重新整理頁面確認後再操作。`
      );
    }

    // 本月趟次與額度決定自付額，要在鎖內讀，另一天同時補登才不會重複用到同一趟補助。
    const [monthlyDriverTrips, existingAutoFinanceRecords] = await Promise.all([
      tx.driverTrip.findMany({
        where: { siteId, date: { gte: monthRange.start, lt: monthRange.end }, notes: { startsWith: QUICK_AUTO_DRIVER_NOTE } },
        select: { elderId: true, direction: true, notes: true, date: true },
      }),
      tx.financeRecord.findMany({
        where: { siteId, date, createdBy: QUICK_AUTO_CREATED_BY, category: { in: ['餐費收入', '外傭餐費收入', '外傭交通費', '自費活動費'] } },
        select: { description: true, amount: true },
      }),
    ]);

    const elderMealSources = getMealSources(formData, 'mealSource');
    const caregiverMealSources = getMealSources(formData, 'caregiverMealSource');
    // selectable = 'selfPurchase'、'other'，加上該類別(長餐/外餐)目前啟用中的廠商 id。原本登記的廠商停用後仍可保留。
    for (const { checked, sources, selectable, kind, label } of [
      { checked: meal, sources: elderMealSources, selectable: selectableElderSources, kind: 'meal', label: '長者餐' },
      { checked: caregiverMeal, sources: caregiverMealSources, selectable: selectableCaregiverSources, kind: 'caregiverMeal', label: '外傭餐' },
    ] as const) {
      for (const elder of elders) {
        if (!checked.has(elder.id)) continue;
        const existing = parseQuickMealSource(
          existingAutoFinanceRecords.find((record) => record.description?.includes(quickMarker(elder.id, kind)))?.description
        );
        const picked = sources.get(elder.id);
        if (picked && picked !== existing && !Object.hasOwn(selectable, picked)) {
          throw new Error(`${elder.name}選的${label}廠商已停用或不存在，這次整批沒有儲存。請重新整理頁面後重選。`);
        }
        if (!picked && existing) sources.set(elder.id, existing);
      }
    }

    // 已登記過的費用保留原金額：補勾別的項目不能用現在的單價改寫舊帳。要換新單價就取消後重新勾選。
    // 交通自付額不在此列，它依 BD03 額度重算。
    const registeredFee = (elderId: string, kind: Parameters<typeof quickMarker>[1]) =>
      existingAutoFinanceRecords.find((record) => record.description?.includes(quickMarker(elderId, kind)));
    const chargedAmount = (elderId: string, kind: Parameters<typeof quickMarker>[1], currentRate: number) => {
      const existing = registeredFee(elderId, kind);
      return existing ? Number(existing.amount) : currentRate;
    };

    const siteRates = getRates(site.feeRates);
    const monthlyBd03TripCounts = countQuickElderTripsBefore(monthlyDriverTrips, dateText);
    const bd03Quotas = await getBd03QuotasForMonth(elders, dateText.slice(0, 7), tx);

    const driverTrips: Prisma.DriverTripCreateManyInput[] = [];
    const plannedElderTrips = new Map<string, number>();
    const financeRecords: Prisma.FinanceRecordCreateManyInput[] = [];

    for (const elder of elders) {
      const amStatus = slotAM.get(elder.id);
      const pmStatus = slotPM.get(elder.id);
      const hasAM = !!amStatus;
      const hasPM = !!pmStatus;
      const billableAM = amStatus === 'regular';
      const billablePM = pmStatus === 'regular';
      if (!hasAM && !hasPM) continue;
      const billableAttendance = billableAM || billablePM;
      const transportTrips = shouldCreateQuickTransportTrips({
        amStatus,
        pmStatus,
        pickup: pickupAM.has(elder.id),
        dropoff: dropoffPM.has(elder.id),
        caregiverPickup: caregiverPickupAM.has(elder.id),
        caregiverDropoff: caregiverDropoffPM.has(elder.id),
      });
      const rates = getElderRates(elder, siteRates);

      if (billableAttendance && meal.has(elder.id)) {
        const fee = chargedAmount(elder.id, 'meal', rates.mealFee);
        financeRecords.push({
          siteId,
          type: 'income',
          category: '餐費收入',
          amount: fee,
          date,
          description: `${withQuickMealSource(
            `${dateText} ${elder.name} 用餐 × $${fee}`,
            elderMealSources.get(elder.id) ?? '',
            elderMealSourceLabels[elderMealSources.get(elder.id) ?? ''] ?? ''
          )} ${quickMarker(elder.id, 'meal')}`,
          createdBy: QUICK_AUTO_CREATED_BY,
        });
      }

      if (billableAttendance && caregiverMeal.has(elder.id)) {
        const fee = chargedAmount(elder.id, 'caregiverMeal', rates.caregiverMealFee);
        financeRecords.push({
          siteId,
          type: 'income',
          category: '外傭餐費收入',
          amount: fee,
          date,
          description: `${withQuickMealSource(
            `${dateText} ${elder.name} 外傭用餐 × $${fee}`,
            caregiverMealSources.get(elder.id) ?? '',
            caregiverMealSourceLabels[caregiverMealSources.get(elder.id) ?? ''] ?? ''
          )} ${quickMarker(elder.id, 'caregiverMeal')}`,
          createdBy: QUICK_AUTO_CREATED_BY,
        });
      }

      if (billableAM && (elder.isSelfFunded || registeredFee(elder.id, 'selfAM'))) {
        const fee = chargedAmount(elder.id, 'selfAM', rates.selfFundedFee);
        financeRecords.push({
          siteId,
          type: 'income',
          category: '自費活動費',
          amount: fee,
          date,
          description: `${dateText} ${elder.name} 上午自費活動 × $${fee} ${quickMarker(elder.id, 'selfAM')}`,
          createdBy: QUICK_AUTO_CREATED_BY,
        });
      }
      if (billablePM && (elder.isSelfFunded || registeredFee(elder.id, 'selfPM'))) {
        const fee = chargedAmount(elder.id, 'selfPM', rates.selfFundedFee);
        financeRecords.push({
          siteId,
          type: 'income',
          category: '自費活動費',
          amount: fee,
          date,
          description: `${dateText} ${elder.name} 下午自費活動 × $${fee} ${quickMarker(elder.id, 'selfPM')}`,
          createdBy: QUICK_AUTO_CREATED_BY,
        });
      }

      const bd03Quota = bd03Quotas.get(elder.id) ?? null;
      const welfareStatusHistory = normalizeWelfareStatusHistory(elder.welfareStatusHistory);
      let plannedBd03TripCount = 0;
      const transportCharge = (direction: 'pickup' | 'dropoff') => {
        const line = buildTransportChargeLine({
          dateText,
          elderName: elder.name,
          direction,
          marker: quickMarker(elder.id, direction),
          welfareStatus: resolveWelfareStatusAsOf(elder.welfareStatus, welfareStatusHistory, dateText),
          quota: bd03Quota,
          previousTripCount: (monthlyBd03TripCounts.get(elder.id) ?? 0) + plannedBd03TripCount,
        });
        plannedBd03TripCount += 1;
        plannedElderTrips.set(elder.id, plannedBd03TripCount);
        return line;
      };
      if (transportTrips.pickup) {
        const charge = transportCharge('pickup');
        financeRecords.push({
          siteId,
          type: 'income',
          category: '交通自付額',
          amount: charge.amount,
          date,
          description: charge.description,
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
        const charge = transportCharge('dropoff');
        financeRecords.push({
          siteId,
          type: 'income',
          category: '交通自付額',
          amount: charge.amount,
          date,
          description: charge.description,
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
        const fee = chargedAmount(elder.id, 'caregiverPickup', rates.caregiverTransportFee);
        financeRecords.push({
          siteId,
          type: 'income',
          category: '外傭交通費',
          amount: fee,
          date,
          description: `${dateText} ${elder.name} 外傭去程交通費 × $${fee} ${quickMarker(elder.id, 'caregiverPickup')}`,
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
        const fee = chargedAmount(elder.id, 'caregiverDropoff', rates.caregiverTransportFee);
        financeRecords.push({
          siteId,
          type: 'income',
          category: '外傭交通費',
          amount: fee,
          date,
          description: `${dateText} ${elder.name} 外傭回程交通費 × $${fee} ${quickMarker(elder.id, 'caregiverDropoff')}`,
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

    // 在交易內讀現值再只套用本次調整，避免舊畫面蓋掉別人剛存的出席或評分。
    await syncQuickSlot(tx, siteId, date, AM_LABEL, topicAM, topicBaseAM, slotAM, targetIds);
    await syncQuickSlot(tx, siteId, date, PM_LABEL, topicPM, topicBasePM, slotPM, targetIds);

    if (targetIds.size === 0) return;

    await tx.financeRecord.deleteMany({
      where: {
        siteId,
        date,
        createdBy: QUICK_AUTO_CREATED_BY,
        category: { in: ['餐費收入', '外傭餐費收入', '交通自付額', '外傭交通費', '自費活動費'] },
        OR: [...targetIds].map((elderId) => ({ description: { contains: `[quick:${elderId}:` } })),
      },
    });
    if (financeRecords.length > 0) {
      await tx.financeRecord.createMany({ data: financeRecords });
    }

    // 只增刪有變動的車趟：沒動到的趟次保留原車資，費率調整不會回寫舊趟次。
    const tripKey = (trip: { elderId?: string | null; direction: string; notes?: string | null }) =>
      `${trip.elderId}|${trip.direction}|${trip.notes?.includes('外傭') ? 'caregiver' : 'elder'}`;
    const added = new Map(driverTrips.map((trip) => [tripKey(trip), trip]));
    const existingTrips = await tx.driverTrip.findMany({
      where: { siteId, date, elderId: { in: [...targetIds] }, notes: { startsWith: QUICK_AUTO_DRIVER_NOTE } },
      select: { id: true, elderId: true, direction: true, notes: true },
      orderBy: { createdAt: 'asc' },
    });
    // delete 回傳 false 代表取消的趟次或重複列；最後留在 added 裡的才是新增的。
    const removedIds = existingTrips.filter((trip) => !added.delete(tripKey(trip))).map((trip) => trip.id);
    if (removedIds.length === 0 && added.size === 0) return;

    // 司機已確認的週，不可從快速登記增減車趟（與司機報表同一套規則）。
    if (await isDriverWeekConfirmed(tx, siteId, date)) {
      throw new Error('此週薪資已由司機確認無誤，無法新增或取消接送車趟（只調整餐費或出席時，請保持接送欄位不變）');
    }

    await tx.driverTrip.deleteMany({ where: { id: { in: removedIds } } });
    if (added.size > 0) {
      await tx.driverTrip.createMany({ data: [...added.values()] });
    }

    // 駕駛薪資是整日合計，與司機報表共用同一個重算（含保底，每日只計一次）。
    await syncDriverDailyExpense(tx, siteId, date);

    // 補登或取消較早日期的車趟，會改變同月較晚車趟的先後順序：一併重算它們的交通自付額。
    const laterTrips = await tx.driverTrip.findMany({
      where: {
        siteId,
        elderId: { in: [...targetIds] },
        date: { gt: date, lt: monthRange.end },
        notes: { startsWith: QUICK_AUTO_DRIVER_NOTE },
      },
      select: { elderId: true, direction: true, notes: true, date: true },
    });
    if (laterTrips.length === 0) return;
    const laterRecords = await tx.financeRecord.findMany({
      where: {
        siteId,
        createdBy: QUICK_AUTO_CREATED_BY,
        category: '交通自付額',
        date: { gt: date, lt: monthRange.end },
        OR: [...targetIds].map((elderId) => ({ description: { contains: `[quick:${elderId}:` } })),
      },
      select: { id: true, date: true, description: true, amount: true },
    });
    for (const elder of elders) {
      const trips = laterTrips.flatMap((trip) =>
        trip.elderId === elder.id &&
        (trip.direction === 'pickup' || trip.direction === 'dropoff') &&
        isQuickElderTransportTrip(trip.notes, elder.id, trip.direction)
          ? [{ date: formatDate(trip.date), direction: trip.direction as 'pickup' | 'dropoff' }]
          : []
      );
      const recalculated = recalcLaterTransportCharges({
        elderName: elder.name,
        welfareStatus: elder.welfareStatus,
        welfareStatusHistory: normalizeWelfareStatusHistory(elder.welfareStatusHistory),
        quota: bd03Quotas.get(elder.id) ?? null,
        tripsBefore: (monthlyBd03TripCounts.get(elder.id) ?? 0) + (plannedElderTrips.get(elder.id) ?? 0),
        trips,
        markerFor: (direction) => quickMarker(elder.id, direction),
      });
      for (const row of recalculated) {
        const record = laterRecords.find(
          (candidate) =>
            formatDate(candidate.date) === row.date && candidate.description?.includes(quickMarker(elder.id, row.direction))
        );
        if (record && (Number(record.amount) !== row.amount || record.description !== row.description)) {
          await tx.financeRecord.update({
            where: { id: record.id },
            data: { amount: row.amount, description: row.description },
            select: { id: true },
          });
        }
      }
    }
  }, BILLING_TX);

  revalidatePath(`/${siteId}/activities`);
  revalidatePath(`/${siteId}/fees`);
  revalidatePath(`/${siteId}/driver-report`);
  revalidatePath(`/${siteId}/reports/quarterly`);
  revalidatePath(`/${siteId}/reports/compare`);
  revalidatePath(`/${siteId}/quick`);
  // v 讓表單在儲存後以最新資料重新載入（清掉「已調整」標記）。
  redirect(`/${siteId}/quick?saved=${targetIds.size}&v=${Date.now()}&date=${encodeURIComponent(dateText)}`);
}
