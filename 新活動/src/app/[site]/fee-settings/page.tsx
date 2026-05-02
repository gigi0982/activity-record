import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft, Settings } from 'lucide-react';
import { prisma } from '@/lib/prisma';
import { updateFeeRates } from './actions';

export default async function FeeSettingsPage({
  params,
}: {
  params: Promise<{ site: string }>;
}) {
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
    notes?: string;
  };

  async function saveAction(formData: FormData) {
    'use server';
    await updateFeeRates(siteId, formData);
  }

  return (
    <div className="max-w-xl mx-auto p-4">
      <Link
        href={`/${siteId}`}
        className="inline-flex items-center gap-1 text-gray-600 text-sm mb-4 hover:text-gray-800"
      >
        <ArrowLeft className="w-4 h-4" />
        返回
      </Link>

      <h1 className="text-xl font-bold text-gray-800 mb-4 flex items-center gap-2">
        <Settings className="w-5 h-5 text-gray-600" />
        收費設定
      </h1>

      <form action={saveAction} className="bg-white rounded-xl shadow-sm p-5 space-y-4">
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">月費</label>
          <input
            type="number"
            name="monthlyFee"
            defaultValue={rates.monthlyFee ?? 0}
            className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">餐費（每餐）</label>
          <input
            type="number"
            name="mealFee"
            defaultValue={rates.mealFee ?? 0}
            className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">交通費（每趟）</label>
          <input
            type="number"
            name="transportFee"
            defaultValue={rates.transportFee ?? 0}
            className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">外籍 / 特殊身份交通費（每趟）</label>
          <input
            type="number"
            name="foreignTransportFee"
            defaultValue={rates.foreignTransportFee ?? 115}
            className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">外傭交通費（每趟）</label>
          <input
            type="number"
            name="caregiverTransportFee"
            defaultValue={rates.caregiverTransportFee ?? 100}
            className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">外傭餐費（每餐）</label>
          <input
            type="number"
            name="caregiverMealFee"
            defaultValue={rates.caregiverMealFee ?? 70}
            className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">自費活動費（每時段）</label>
          <input
            type="number"
            name="selfFundedFee"
            defaultValue={rates.selfFundedFee ?? 200}
            className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">駕駛薪資（每趟）</label>
          <input
            type="number"
            name="driverFee"
            defaultValue={rates.driverFee ?? 115}
            className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">外傭駕駛薪資（每趟）</label>
          <input
            type="number"
            name="caregiverDriverFee"
            defaultValue={rates.caregiverDriverFee ?? 100}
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
      </form>
    </div>
  );
}
