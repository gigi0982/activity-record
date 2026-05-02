'use client';

import { useMemo, useState } from 'react';
import type { QuickSlotStatus } from '@/lib/quick-registration';
import {
  BD03_TRANSPORT_UNIT_FEE,
  calculateBd03Usage,
  calculateTransportCopay,
  formatCurrency,
  getWelfareCopayRate,
  getWelfareStatusLabel,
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
};

const GRID_COLUMNS = '176px 196px repeat(2,104px) repeat(8,60px)';

export function QuickRegistrationRows({ elders }: { elders: QuickRegistrationRow[] }) {
  const [rows, setRows] = useState<Record<string, RowState>>(() =>
    Object.fromEntries(
      elders.map((elder) => [
        elder.id,
        {
          amStatus: elder.defaultAmStatus,
          pmStatus: elder.defaultPmStatus,
          pickup: elder.defaultPickup,
          dropoff: elder.defaultDropoff,
          caregiverPickup: elder.defaultCaregiverPickup,
          caregiverDropoff: elder.defaultCaregiverDropoff,
          meal: elder.defaultMeal,
          caregiverMeal: elder.defaultCaregiverMeal,
          selfAM: elder.defaultSelfAM,
          selfPM: elder.defaultSelfPM,
        },
      ])
    )
  );

  const quotaSummary = useMemo(
    () =>
      elders.map((elder) => {
        const row = rows[elder.id];
        const plannedTrips =
          (row?.amStatus === 'regular' && row.pickup ? 1 : 0) +
          (row?.pmStatus === 'regular' && row.dropoff ? 1 : 0);
        const plannedUsage = calculateBd03Usage(plannedTrips, BD03_TRANSPORT_UNIT_FEE);
        const usedAfter = elder.baseBd03Used + plannedUsage;
        const remaining = elder.bd03Quota === null ? null : elder.bd03Quota - usedAfter;
        const copay = calculateTransportCopay(elder.welfareStatus, BD03_TRANSPORT_UNIT_FEE);
        return { elderId: elder.id, plannedTrips, plannedUsage, usedAfter, remaining, copay };
      }),
    [elders, rows]
  );

  const quotaByElderId = new Map(quotaSummary.map((summary) => [summary.elderId, summary]));

  function updateRow(elderId: string, update: Partial<RowState>) {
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
      <div
        className="sticky top-0 z-20 grid border-b border-gray-200 bg-slate-100 text-center text-sm font-bold text-gray-600 shadow-sm"
        style={{ gridTemplateColumns: GRID_COLUMNS }}
      >
        <div className="sticky left-0 z-30 bg-slate-100 px-3 py-3 text-left">姓名</div>
        <div className="sticky left-[176px] z-30 bg-slate-100 px-3 py-3 text-left text-indigo-700">BD03 額度</div>
        <div className="px-1 py-3 text-green-700">上午狀態</div>
        <div className="px-1 py-3 text-green-600">下午狀態</div>
        <div className="px-1 py-3 text-blue-600">長來</div>
        <div className="px-1 py-3 text-purple-600">長回</div>
        <div className="px-1 py-3 text-sky-600">外來</div>
        <div className="px-1 py-3 text-indigo-600">外回</div>
        <div className="px-1 py-3 text-orange-600">午餐</div>
        <div className="px-1 py-3 text-amber-600">外餐</div>
        <div className="px-1 py-3 text-teal-600">自費上</div>
        <div className="px-1 py-3 text-slate-600">自費下</div>
      </div>
      <div className="divide-y divide-gray-100">
        {elders.map((elder) => {
          const row = rows[elder.id] ?? getInitialRowState(elder);
          const quota = quotaByElderId.get(elder.id);
          const isOverQuota = quota?.remaining !== null && quota !== undefined && quota.remaining < 0;
          const stickyCellBg = isOverQuota ? 'bg-red-50' : 'bg-white group-hover:bg-blue-50';
          return (
            <div
              key={elder.id}
              className={`group grid min-h-[64px] items-center text-center text-base ${
                isOverQuota ? 'bg-red-50' : 'bg-white hover:bg-blue-50/70'
              }`}
              style={{ gridTemplateColumns: GRID_COLUMNS }}
            >
              <div className={`sticky left-0 z-10 h-full border-r border-gray-100 px-3 py-2 text-left ${stickyCellBg}`}>
                <div className="text-lg font-bold leading-7 text-gray-900">{elder.name}</div>
                <div className="mt-1 flex gap-1">
                  {elder.isSelfFunded ? (
                    <span className="rounded bg-amber-100 px-2 py-0.5 text-xs font-bold text-amber-700">
                      自費
                    </span>
                  ) : null}
                  {elder.isForeign ? (
                    <span className="rounded bg-sky-100 px-2 py-0.5 text-xs font-bold text-sky-700">
                      外傭
                    </span>
                  ) : null}
                </div>
              </div>
              <div className={`sticky left-[176px] z-10 h-full border-r border-gray-100 px-3 py-2 ${stickyCellBg}`}>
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
              <QuickCheckbox
                name="selfAM"
                value={elder.id}
                color="teal"
                ariaLabel={`${elder.name} 上午自費`}
                checked={row.selfAM}
                onChange={(selfAM) => updateRow(elder.id, { selfAM })}
              />
              <QuickCheckbox
                name="selfPM"
                value={elder.id}
                color="slate"
                ariaLabel={`${elder.name} 下午自費`}
                checked={row.selfPM}
                onChange={(selfPM) => updateRow(elder.id, { selfPM })}
              />
            </div>
          );
        })}
      </div>
    </>
  );
}

function getInitialRowState(elder: QuickRegistrationRow | undefined): RowState {
  return {
    amStatus: elder?.defaultAmStatus ?? '',
    pmStatus: elder?.defaultPmStatus ?? '',
    pickup: elder?.defaultPickup ?? false,
    dropoff: elder?.defaultDropoff ?? false,
    caregiverPickup: elder?.defaultCaregiverPickup ?? false,
    caregiverDropoff: elder?.defaultCaregiverDropoff ?? false,
    meal: elder?.defaultMeal ?? false,
    caregiverMeal: elder?.defaultCaregiverMeal ?? false,
    selfAM: elder?.defaultSelfAM ?? false,
    selfPM: elder?.defaultSelfPM ?? false,
  };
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
        plannedUsage: number;
        usedAfter: number;
        remaining: number | null;
        copay: number;
      }
    | undefined;
  isOverQuota: boolean;
}) {
  const copayRate = Math.round(getWelfareCopayRate(elder.welfareStatus) * 100);
  return (
    <div className="text-left text-sm leading-5">
      <div className="font-bold text-gray-700">
        {getWelfareStatusLabel(elder.welfareStatus)} {copayRate}%
        <span className="ml-1 font-semibold text-gray-500">自付 {formatCurrency(quota?.copay ?? 0)}/趟</span>
      </div>
      {elder.bd03Quota === null ? (
        <div className="text-amber-600">未設定額度</div>
      ) : (
        <div className={isOverQuota ? 'font-semibold text-red-600' : 'text-emerald-700'}>
          剩 {formatCurrency(quota?.remaining ?? elder.bd03Quota)}
          {isOverQuota ? '（超額）' : ''}
        </div>
      )}
      <div className="text-xs font-medium text-gray-500">
        本次 {quota?.plannedTrips ?? 0} 趟 / 扣 {formatCurrency(quota?.plannedUsage ?? 0)}
      </div>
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
    <label className="inline-flex min-h-[64px] items-center justify-center border-l border-gray-50">
      <input
        type="checkbox"
        name={name}
        value={value}
        aria-label={ariaLabel}
        checked={checked}
        onChange={(event) => onChange(event.currentTarget.checked)}
        className={`h-8 w-8 rounded border-gray-300 ${colorClass}`}
      />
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
      className="mx-1 w-[96px] rounded-xl border border-gray-300 bg-white px-2 py-2 text-base font-bold text-gray-800 focus:border-green-500 focus-visible:ring-2 focus-visible:ring-green-500/30"
    >
      <option value="">未到</option>
      <option value={`${value}|regular`}>實到</option>
      <option value={`${value}|unpaid`}>欠卡</option>
      <option value={`${value}|pending`}>暫存</option>
    </select>
  );
}
