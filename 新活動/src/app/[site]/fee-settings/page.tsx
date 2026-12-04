import { notFound } from 'next/navigation';
import { Settings } from 'lucide-react';
import { prisma } from '@/lib/prisma';
import { ActionForm } from '@/components/ActionForm';
import { BackLink } from '@/components/BackLink';
import { returnFormError } from '@/lib/form-error';
import { updateFeeRates } from './actions';
import { requirePageUser } from '@/lib/session';
import { DEFAULT_FEE_RATES } from '@/config/sites';

export default async function FeeSettingsPage({
  params,
}: {
  params: Promise<{ site: string }>;
}) {
  await requirePageUser();
  const { site: siteId } = await params;
  const site = await prisma.site.findUnique({ where: { id: siteId } });
  if (!site) notFound();

  const rates = (site.feeRates || {}) as {
    monthlyFee?: number;
    mealFee?: number;
    transportFee?: number;
    foreignTransportFee?: number;
    caregiverTransportFee?: number;
    caregiverMealFee?: number;
    caregiverDriverFee?: number;
    selfFundedFee?: number;
    driverFee?: number;
    driverMinDaily?: number;
    notes?: string;
  };

  async function saveAction(formData: FormData) {
    'use server';
    return returnFormError(() => updateFeeRates(siteId, formData));
  }

  return (
    <div className="max-w-xl mx-auto p-4">
      <BackLink href={`/${siteId}`} className="mb-4">返回</BackLink>

      <h1 className="text-xl font-bold text-gray-800 mb-4 flex items-center gap-2">
        <Settings className="w-5 h-5 text-gray-600" />
        收費設定
      </h1>

      <ActionForm action={saveAction} className="bg-white rounded-xl shadow-sm p-5 space-y-4">
        <input type="hidden" name="base" value={JSON.stringify(site.feeRates)} />
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">月費</label>
          <input
            type="number"
            name="monthlyFee"
            defaultValue={rates.monthlyFee ?? 0}
            required
            className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">餐費（每餐）</label>
          <input
            type="number"
            name="mealFee"
            defaultValue={rates.mealFee ?? DEFAULT_FEE_RATES.ELDER_MEAL}
            required
            className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">交通費（每趟）</label>
          <input
            type="number"
            name="transportFee"
            defaultValue={rates.transportFee ?? DEFAULT_FEE_RATES.TRANSPORT_NORMAL}
            required
            className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">外籍 / 特殊身份交通費（每趟）</label>
          <input
            type="number"
            name="foreignTransportFee"
            defaultValue={rates.foreignTransportFee ?? DEFAULT_FEE_RATES.TRANSPORT_FOREIGN}
            required
            className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">外傭交通費（每趟）</label>
          <input
            type="number"
            name="caregiverTransportFee"
            defaultValue={rates.caregiverTransportFee ?? DEFAULT_FEE_RATES.CAREGIVER_TRANSPORT}
            required
            className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">外傭餐費（每餐）</label>
          <input
            type="number"
            name="caregiverMealFee"
            defaultValue={rates.caregiverMealFee ?? DEFAULT_FEE_RATES.CAREGIVER_MEAL}
            required
            className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">自費活動費（每時段）</label>
          <input
            type="number"
            name="selfFundedFee"
            defaultValue={rates.selfFundedFee ?? DEFAULT_FEE_RATES.SELF_FUNDED_FEE}
            required
            className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">駕駛薪資（每趟）</label>
          <input
            type="number"
            name="driverFee"
            defaultValue={rates.driverFee ?? DEFAULT_FEE_RATES.DRIVER_PER_TRIP}
            required
            className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">
            駕駛每日保底薪資
            <span className="ml-2 text-xs text-gray-400 font-normal">（設定後啟用保底機制）</span>
          </label>
          <input
            type="number"
            name="driverMinDaily"
            defaultValue={rates.driverMinDaily ?? DEFAULT_FEE_RATES.DRIVER_MIN_DAILY}
            required
            placeholder="例：1800"
            className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
          />
          {rates.driverFee && rates.driverMinDaily ? (
            <div className="mt-2 rounded-lg bg-orange-50 border border-orange-100 px-3 py-2 text-xs text-orange-700">
              💡 目前費率：每趟 ${rates.driverFee}，每日保底 ${rates.driverMinDaily}<br/>
              計算方式：人次 × ${rates.driverFee} 與 ${rates.driverMinDaily} 取較高值<br/>
              例如 15趟 → ${ Math.max(rates.driverMinDaily, 15 * rates.driverFee).toLocaleString() }（保底）；25趟 → ${ Math.max(rates.driverMinDaily, 25 * rates.driverFee).toLocaleString() }（25×${rates.driverFee}）
            </div>
          ) : (
            <p className="mt-1 text-xs text-gray-400">
              設為 0 表示不啟用保底（直接以每趟費率計算）。例：每趟 $90、保底 $1,800，則低於 20 趟時取保底。
            </p>
          )}
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">外傭駕駛薪資（每趟）</label>
          <input
            type="number"
            name="caregiverDriverFee"
            defaultValue={rates.caregiverDriverFee ?? DEFAULT_FEE_RATES.CAREGIVER_DRIVER}
            required
            className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">備註</label>
          <textarea
            name="notes"
            defaultValue={rates.notes ?? ''}
            rows={3}
            className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
          />
        </div>
        <button
          type="submit"
          className="w-full py-2 bg-sky-600 text-white rounded-lg text-sm font-medium hover:bg-sky-700"
        >
          儲存
        </button>
      </ActionForm>
    </div>
  );
}
