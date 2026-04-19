import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { prisma } from '@/lib/prisma';
import { updateElder, deleteElder } from '../actions';

export default async function EditElderPage({
  params,
}: {
  params: Promise<{ site: string; id: string }>;
}) {
  const { site: siteId, id } = await params;
  const elder = await prisma.elder.findUnique({ where: { id } });
  if (!elder || elder.siteId !== siteId) notFound();

  const emergency = (elder.emergencyContact as { name?: string; phone?: string; relation?: string } | null) || {};

  async function updateAction(formData: FormData) {
    'use server';
    await updateElder(siteId, id, formData);
  }

  async function deleteAction() {
    'use server';
    await deleteElder(siteId, id);
  }

  return (
    <div className="max-w-2xl mx-auto p-4">
      <Link
        href={`/${siteId}/elders`}
        className="inline-flex items-center gap-1 text-gray-600 text-sm mb-4 hover:text-gray-800"
      >
        <ArrowLeft className="w-4 h-4" />
        返回列表
      </Link>

      <div className="bg-white rounded-xl shadow-sm p-6">
        <h1 className="text-xl font-bold text-gray-800 mb-6">編輯長者</h1>

        <form action={updateAction} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              姓名 <span className="text-red-500">*</span>
            </label>
            <input
              name="name"
              defaultValue={elder.name}
              required
              className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-emerald-500 outline-none"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">性別</label>
              <select
                name="gender"
                defaultValue={elder.gender || ''}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg"
              >
                <option value="">請選擇</option>
                <option value="男">男</option>
                <option value="女">女</option>
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">出生日期</label>
              <input
                type="date"
                name="birthDate"
                defaultValue={elder.birthDate ? elder.birthDate.toISOString().split('T')[0] : ''}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg"
              />
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">CDR 等級</label>
            <select
              name="cdrLevel"
              defaultValue={elder.cdrLevel || ''}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg"
            >
              <option value="">請選擇</option>
              {['0.5', '1', '2', '3'].map((v) => (
                <option key={v} value={v}>
                  {v}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <label className="flex items-center gap-2 p-3 border border-gray-200 rounded-lg">
              <input type="checkbox" name="isSelfFunded" defaultChecked={elder.isSelfFunded} />
              <span className="text-sm">自費</span>
            </label>
            <label className="flex items-center gap-2 p-3 border border-gray-200 rounded-lg">
              <input type="checkbox" name="isForeign" defaultChecked={elder.isForeign} />
              <span className="text-sm">外籍</span>
            </label>
            <label className="flex items-center gap-2 p-3 border border-gray-200 rounded-lg">
              <input type="checkbox" name="isActive" defaultChecked={elder.isActive} />
              <span className="text-sm">啟用</span>
            </label>
          </div>

          <fieldset className="border border-gray-200 rounded-lg p-4 space-y-3">
            <legend className="text-sm font-medium px-2">緊急聯絡人</legend>
            <input
              name="emergencyName"
              defaultValue={emergency.name || ''}
              placeholder="姓名"
              className="w-full px-3 py-2 border border-gray-300 rounded-lg"
            />
            <div className="grid grid-cols-2 gap-3">
              <input
                name="emergencyPhone"
                defaultValue={emergency.phone || ''}
                placeholder="電話"
                className="w-full px-3 py-2 border border-gray-300 rounded-lg"
              />
              <input
                name="emergencyRelation"
                defaultValue={emergency.relation || ''}
                placeholder="關係"
                className="w-full px-3 py-2 border border-gray-300 rounded-lg"
              />
            </div>
          </fieldset>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">備註</label>
            <textarea
              name="notes"
              defaultValue={elder.notes || ''}
              rows={3}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg"
            />
          </div>

          <button
            type="submit"
            className="w-full py-3 bg-emerald-600 text-white rounded-lg font-semibold hover:bg-emerald-700"
          >
            儲存變更
          </button>
        </form>

        <form action={deleteAction} className="mt-3">
          <button
            type="submit"
            className="w-full py-3 border border-red-200 text-red-600 rounded-lg hover:bg-red-50"
          >
            停用長者
          </button>
        </form>
      </div>
    </div>
  );
}
