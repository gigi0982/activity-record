'use client';

import { Fragment, useMemo, useState } from 'react';
import {
  countQuickBillableTransportTrips,
  quickRowFingerprint,
  shouldCreateQuickTransportTrips,
  type QuickMealSourceLabels,
  type QuickMealSource,
  type QuickSlotStatus,
} from '@/lib/quick-registration';
import {
  BD03_TRANSPORT_UNIT_FEE,
  calculateBd03QuotaUsage,
  calculateBd03RemainingQuota,
  calculateTransportChargeTotal,
  calculateTransportCopay,
  formatCurrency,
  getWelfareCopayRate,
  getWelfareStatusLabel,
  isBd03OverQuota,
} from '@/lib/transport-billing';

export type QuickRegistrationRow = {
  id: string;
  name: string;
  isSelfFunded: boolean;
  isForeign: boolean;
  welfareStatus: string | null;
  bd03Quota: number | null;
  baseBd03Used: number;
  defaultAmStatus: QuickSlotStatus | '';
  defaultPmStatus: QuickSlotStatus | '';
  defaultPickup: boolean;
  defaultDropoff: boolean;
  defaultCaregiverPickup: boolean;
  defaultCaregiverDropoff: boolean;
  defaultMeal: boolean;
  defaultCaregiverMeal: boolean;
  defaultSelfAM: boolean;
  defaultSelfPM: boolean;
  defaultElderMealSource: QuickMealSource;
  defaultCaregiverMealSource: QuickMealSource;
  ratingBaseAM: string;
  ratingBasePM: string;
};

type RowState = {
  amStatus: QuickSlotStatus | '';
  pmStatus: QuickSlotStatus | '';
  pickup: boolean;
  dropoff: boolean;
  caregiverPickup: boolean;
  caregiverDropoff: boolean;
  meal: boolean;
  caregiverMeal: boolean;
  selfAM: boolean;
  selfPM: boolean;
  elderMealSource: QuickMealSource;
  caregiverMealSource: QuickMealSource;
};

const GRID_COLUMNS = '160px 180px repeat(2,96px) repeat(6,54px) repeat(2,140px)';

export function QuickRegistrationRows({
  elders,
  closedElderIds,
  elderMealSourceLabels,
  caregiverMealSourceLabels,
  retiredElderSourceLabels,
  retiredCaregiverSourceLabels,
}: {
  elders: QuickRegistrationRow[];
  closedElderIds: string[];
  elderMealSourceLabels: QuickMealSourceLabels;
  caregiverMealSourceLabels: QuickMealSourceLabels;
  retiredElderSourceLabels: QuickMealSourceLabels;
  retiredCaregiverSourceLabels: QuickMealSourceLabels;
}) {
  const [rows, setRows] = useState<Record<string, RowState>>(() => buildInitialRows(elders));
  // 開啟畫面當下的現況，儲存時伺服器用它判斷這段期間有沒有人改過。
  const [bases] = useState(
    () =>
      new Map(
        elders.map((elder) => [elder.id, { row: quickRowFingerprint(elder), ratingAM: elder.ratingBaseAM, ratingPM: elder.ratingBasePM }])
      )
  );
  // 只有碰過的長者會送出重算；沒碰過的維持資料庫現值。
  const [editedIds, setEditedIds] = useState<ReadonlySet<string>>(() => new Set());

  const quotaSummary = useMemo(
    () =>
      elders.map((elder) => {
        const row = rows[elder.id];
        const plannedTrips = row
          ? countQuickBillableTransportTrips(
              shouldCreateQuickTransportTrips({
                amStatus: row.amStatus,
                pmStatus: row.pmStatus,
                pickup: row.pickup,
                dropoff: row.dropoff,
                caregiverPickup: false,
                caregiverDropoff: false,
              })
            )
          : 0;
        const baseTripCount = elder.baseBd03Used / BD03_TRANSPORT_UNIT_FEE;
        const tripCountAfter = baseTripCount + plannedTrips;
        const usedAfter = calculateBd03QuotaUsage(
          elder.bd03Quota,
          tripCountAfter,
          BD03_TRANSPORT_UNIT_FEE
        );
        const remaining = calculateBd03RemainingQuota(
          elder.bd03Quota,
          tripCountAfter,
          BD03_TRANSPORT_UNIT_FEE
        );
        const copay = calculateTransportCopay(elder.welfareStatus, BD03_TRANSPORT_UNIT_FEE);
        const plannedCharge = calculateTransportChargeTotal(
          elder.welfareStatus,
          elder.bd03Quota,
          plannedTrips,
          baseTripCount,
          BD03_TRANSPORT_UNIT_FEE
        );
        const isOverQuota = isBd03OverQuota(
          elder.bd03Quota,
          tripCountAfter,
          BD03_TRANSPORT_UNIT_FEE
        );
        return { elderId: elder.id, plannedTrips, usedAfter, remaining, copay, plannedCharge, isOverQuota };
      }),
    [elders, rows]
  );

  const quotaByElderId = new Map(quotaSummary.map((summary) => [summary.elderId, summary]));

  function updateRow(elderId: string, update: Partial<RowState>) {
    setEditedIds((current) => (current.has(elderId) ? current : new Set(current).add(elderId)));
    setRows((current) => ({
      ...current,
      [elderId]: { ...getInitialRowState(elders.find((elder) => elder.id === elderId)), ...current[elderId], ...update },
    }));
  }

  if (elders.length === 0) {
    return <p className="p-8 text-center text-sm text-gray-500">尚無長者，請先建立長者名單。</p>;
  }

  return (
    <>
      {[...editedIds].map((elderId) => (
        <Fragment key={elderId}>
          <input type="hidden" name="edited" value={elderId} />
          <input type="hidden" name="rowBase" value={`${elderId}|${bases.get(elderId)?.row ?? ''}`} />
          <input type="hidden" name="ratingBaseAM" value={`${elderId}|${bases.get(elderId)?.ratingAM ?? ''}`} />
          <input type="hidden" name="ratingBasePM" value={`${elderId}|${bases.get(elderId)?.ratingPM ?? ''}`} />
        </Fragment>
      ))}
      <div
        className="sticky top-0 z-20 grid border-b border-gray-200 bg-slate-100 text-center text-sm font-bold text-gray-600 shadow-sm"
        style={{ gridTemplateColumns: GRID_COLUMNS }}
      >
        <div className="sticky left-0 z-30 bg-slate-100 px-3 py-2 text-left">姓名</div>
        <div className="sticky left-40 z-30 bg-slate-100 px-3 py-2 text-left text-indigo-700">BD03 額度</div>
        <div className="px-1 py-2 text-green-700">上午狀態</div>
        <div className="px-1 py-2 text-green-600">下午狀態</div>
        <div className="px-1 py-2 text-blue-600">長來</div>
        <div className="px-1 py-2 text-purple-600">長回</div>
        <div className="px-1 py-2 text-sky-600">外來</div>
        <div className="px-1 py-2 text-indigo-600">外回</div>
        <div className="px-1 py-2 text-orange-600">午餐</div>
        <div className="px-1 py-2 text-amber-600">外餐</div>
        <div className="px-1 py-2 text-teal-700">長餐廠商</div>
        <div className="px-1 py-2 text-cyan-700">外餐廠商</div>
      </div>
      <div className="divide-y divide-gray-100">
        {elders.map((elder) => {
          const row = rows[elder.id] ?? getInitialRowState(elder);
          const quota = quotaByElderId.get(elder.id);
          const isOverQuota = quota?.isOverQuota ?? false;
          const stickyCellBg = isOverQuota ? 'bg-red-50' : 'bg-white group-hover:bg-blue-50';
          return (
            <div
              key={elder.id}
              className={`group grid min-h-14 items-center text-center text-base ${
                isOverQuota ? 'bg-red-50' : 'bg-white hover:bg-blue-50/70'
              }`}
              style={{ gridTemplateColumns: GRID_COLUMNS }}
            >
              <div className={`sticky left-0 z-10 h-full border-r border-gray-100 px-3 py-1.5 text-left ${stickyCellBg}`}>
                <div className="flex min-h-11 items-center gap-1.5 text-lg font-bold leading-6 text-gray-900">
                  {elder.name}
                  {elder.isSelfFunded && (
                    <span className="rounded bg-amber-100 px-1.5 py-0.5 text-xs font-bold text-amber-700">自費</span>
                  )}
                  {elder.isForeign && (
                    <span className="rounded bg-sky-100 px-1.5 py-0.5 text-xs font-bold text-sky-700">外傭</span>
                  )}
                  {closedElderIds.includes(elder.id) && (
                    <span className="rounded bg-gray-200 px-1.5 py-0.5 text-xs font-bold text-gray-600">已結案</span>
                  )}
                  {editedIds.has(elder.id) && (
                    <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-xs font-bold text-emerald-700">已調整</span>
                  )}
                </div>
              </div>
              <div className={`sticky left-40 z-10 h-full border-r border-gray-100 px-3 py-1.5 ${stickyCellBg}`}>
                <Bd03Summary elder={elder} quota={quota} isOverQuota={isOverQuota} />
              </div>
              <QuickSlotSelect
                name="slotAM"
                value={elder.id}
                ariaLabel={`${elder.name} 上午出席狀態`}
                status={row.amStatus}
                onChange={(amStatus) => updateRow(elder.id, { amStatus })}
              />
              <QuickSlotSelect
                name="slotPM"
                value={elder.id}
                ariaLabel={`${elder.name} 下午出席狀態`}
                status={row.pmStatus}
                onChange={(pmStatus) => updateRow(elder.id, { pmStatus })}
              />
              <QuickCheckbox
                name="pickupAM"
                value={elder.id}
                color="blue"
                ariaLabel={`${elder.name} 長者去程搭車`}
                checked={row.pickup}
                onChange={(pickup) => updateRow(elder.id, { pickup })}
              />
              <QuickCheckbox
                name="dropoffPM"
                value={elder.id}
                color="purple"
                ariaLabel={`${elder.name} 長者回程搭車`}
                checked={row.dropoff}
                onChange={(dropoff) => updateRow(elder.id, { dropoff })}
              />
              <QuickCheckbox
                name="caregiverPickupAM"
                value={elder.id}
                color="sky"
                ariaLabel={`${elder.name} 外傭去程搭車`}
                checked={row.caregiverPickup}
                onChange={(caregiverPickup) => updateRow(elder.id, { caregiverPickup })}
              />
              <QuickCheckbox
                name="caregiverDropoffPM"
                value={elder.id}
                color="indigo"
                ariaLabel={`${elder.name} 外傭回程搭車`}
                checked={row.caregiverDropoff}
                onChange={(caregiverDropoff) => updateRow(elder.id, { caregiverDropoff })}
              />
              <QuickCheckbox
                name="meal"
                value={elder.id}
                color="orange"
                ariaLabel={`${elder.name} 長者用餐`}
                checked={row.meal}
                onChange={(meal) => updateRow(elder.id, { meal })}
              />
              <QuickCheckbox
                name="caregiverMeal"
                value={elder.id}
                color="amber"
                ariaLabel={`${elder.name} 外傭用餐`}
                checked={row.caregiverMeal}
                onChange={(caregiverMeal) => updateRow(elder.id, { caregiverMeal })}
              />
              <QuickMealSourceSelect
                fieldName="mealSource"
                elderId={elder.id}
                elderName={elder.name}
                mealSourceLabels={withSavedSource(elderMealSourceLabels, retiredElderSourceLabels, elder.defaultElderMealSource)}
                source={row.elderMealSource}
                hasSelectedMeal={row.meal}
                required={row.meal && editedIds.has(elder.id)}
                helperText="長者餐來源"
                onChange={(elderMealSource) => updateRow(elder.id, { elderMealSource })}
              />
              <QuickMealSourceSelect
                fieldName="caregiverMealSource"
                elderId={elder.id}
                elderName={elder.name}
                mealSourceLabels={withSavedSource(caregiverMealSourceLabels, retiredCaregiverSourceLabels, elder.defaultCaregiverMealSource)}
                source={row.caregiverMealSource}
                hasSelectedMeal={row.caregiverMeal}
                required={row.caregiverMeal && editedIds.has(elder.id)}
                helperText="外傭餐來源"
                onChange={(caregiverMealSource) => updateRow(elder.id, { caregiverMealSource })}
              />
            </div>
          );
        })}
      </div>
    </>
  );
}

function withSavedSource(labels: QuickMealSourceLabels, allLabels: QuickMealSourceLabels, saved: QuickMealSource) {
  if (!saved || saved in labels) return labels;
  return { ...labels, [saved]: `${allLabels[saved] ?? saved}（已停用）` };
}

function buildInitialRows(elders: QuickRegistrationRow[]) {
  return Object.fromEntries(elders.map((elder) => [elder.id, getInitialRowState(elder)]));
}

function getInitialRowState(elder: QuickRegistrationRow | undefined): RowState {
  return {
    amStatus: normalizeSelectableSlotStatus(elder?.defaultAmStatus),
    pmStatus: normalizeSelectableSlotStatus(elder?.defaultPmStatus),
    pickup: elder?.defaultPickup ?? false,
    dropoff: elder?.defaultDropoff ?? false,
    caregiverPickup: elder?.defaultCaregiverPickup ?? false,
    caregiverDropoff: elder?.defaultCaregiverDropoff ?? false,
    meal: elder?.defaultMeal ?? false,
    caregiverMeal: elder?.defaultCaregiverMeal ?? false,
    selfAM: elder?.defaultSelfAM ?? false,
    selfPM: elder?.defaultSelfPM ?? false,
    elderMealSource: elder?.defaultElderMealSource ?? '',
    caregiverMealSource: elder?.defaultCaregiverMealSource ?? '',
  };
}

function normalizeSelectableSlotStatus(status: QuickSlotStatus | '' | undefined) {
  return status === 'pending' ? '' : status ?? '';
}

function Bd03Summary({
  elder,
  quota,
  isOverQuota,
}: {
  elder: QuickRegistrationRow;
  quota:
    | {
        plannedTrips: number;
        usedAfter: number;
        remaining: number | null;
        copay: number;
        plannedCharge: number;
        isOverQuota: boolean;
      }
    | undefined;
  isOverQuota: boolean;
}) {
  const copayRate = Math.round(getWelfareCopayRate(elder.welfareStatus) * 100);
  return (
    <div className="text-left text-sm leading-5">
      <div className="truncate font-bold text-gray-700">
        {getWelfareStatusLabel(elder.welfareStatus)} {copayRate}%
        <span className="ml-1 font-semibold text-gray-500">
          額度內 {formatCurrency(quota?.copay ?? 0)}/趟，超額 {formatCurrency(BD03_TRANSPORT_UNIT_FEE)}/趟
        </span>
      </div>
      {elder.bd03Quota === null ? (
        <div className="font-medium text-amber-600">
          未設定額度｜本次 {quota?.plannedTrips ?? 0} 趟｜應收 {formatCurrency(quota?.plannedCharge ?? 0)}
        </div>
      ) : (
        <div className={isOverQuota ? 'font-semibold text-red-600' : 'font-medium text-emerald-700'}>
          剩 {formatCurrency(quota?.remaining ?? elder.bd03Quota)}
          {isOverQuota ? '（超額）' : ''}｜本次 {quota?.plannedTrips ?? 0} 趟｜應收{' '}
          {formatCurrency(quota?.plannedCharge ?? 0)}
        </div>
      )}
    </div>
  );
}

function QuickCheckbox({
  name,
  value,
  color,
  ariaLabel,
  checked,
  onChange,
}: {
  name: string;
  value: string;
  color: 'green' | 'blue' | 'purple' | 'sky' | 'indigo' | 'orange' | 'amber' | 'teal' | 'slate';
  ariaLabel: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  const colorClass = {
    green: 'accent-green-600',
    blue: 'accent-blue-600',
    purple: 'accent-purple-600',
    sky: 'accent-sky-600',
    indigo: 'accent-indigo-600',
    orange: 'accent-orange-500',
    amber: 'accent-amber-500',
    teal: 'accent-teal-600',
    slate: 'accent-slate-600',
  }[color];

  return (
    <label className="inline-flex min-h-14 items-center justify-center border-l border-gray-50">
      <input
        type="checkbox"
        name={name}
        value={value}
        aria-label={ariaLabel}
        checked={checked}
        onChange={(event) => onChange(event.currentTarget.checked)}
        className={`h-7 w-7 rounded border-gray-300 ${colorClass}`}
      />
    </label>
  );
}

function QuickMealSourceSelect({
  fieldName,
  elderId,
  elderName,
  mealSourceLabels,
  source,
  hasSelectedMeal,
  required,
  helperText,
  onChange,
}: {
  fieldName: string;
  elderId: string;
  elderName: string;
  mealSourceLabels: QuickMealSourceLabels;
  source: QuickMealSource;
  hasSelectedMeal: boolean;
  /** 沒調整的列不會寫入，舊資料缺廠商不能擋住別人的登記。 */
  required: boolean;
  helperText: string;
  onChange: (source: QuickMealSource) => void;
}) {
  return (
    <label className="flex min-h-14 flex-col items-center justify-center border-l border-gray-50 px-1">
      <select
        name={fieldName}
        aria-label={`${elderName} ${helperText}`}
        value={source ? `${elderId}|${source}` : ''}
        required={required}
        onChange={(event) => {
          const [, nextSource] = event.currentTarget.value.split('|');
          onChange((nextSource as QuickMealSource | undefined) ?? '');
        }}
        className="w-32 rounded-xl border border-gray-300 bg-white px-2 py-2 text-sm font-bold text-gray-800"
      >
        <option value="">選廠商</option>
        {Object.entries(mealSourceLabels).map(([value, label]) => (
          <option key={value} value={`${elderId}|${value}`}>
            {label}
          </option>
        ))}
      </select>
      <span className={`mt-0.5 text-[11px] leading-3 ${hasSelectedMeal ? 'text-teal-700' : 'text-gray-400'}`}>
        {helperText}
      </span>
    </label>
  );
}

function QuickSlotSelect({
  name,
  value,
  ariaLabel,
  status,
  onChange,
}: {
  name: string;
  value: string;
  ariaLabel: string;
  status: QuickSlotStatus | '';
  onChange: (status: QuickSlotStatus | '') => void;
}) {
  return (
    <select
      name={name}
      aria-label={ariaLabel}
      value={status ? `${value}|${status}` : ''}
      onChange={(event) => {
        const [, nextStatus] = event.currentTarget.value.split('|');
        onChange((nextStatus as QuickSlotStatus | undefined) ?? '');
      }}
      className="mx-1 w-22 rounded-xl border border-gray-300 bg-white px-2 py-2 text-base font-bold text-gray-800 focus:border-green-500 focus-visible:ring-2 focus-visible:ring-green-500/30"
    >
      <option value="">未到</option>
      <option value={`${value}|regular`}>實到</option>
      <option value={`${value}|unpaid`}>欠卡</option>
    </select>
  );
}
