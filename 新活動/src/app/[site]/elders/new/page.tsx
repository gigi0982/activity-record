import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { createElder } from '../actions';

export default async function NewElderPage({ params }: { params: Promise<{ site: string }> }) {
  const { site: siteId } = await params;

  async function action(formData: FormData) {
    'use server';
    await createElder(siteId, formData);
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
        <h1 className="text-xl font-bold text-gray-800 mb-6">新增長者</h1>

        <form action={action} className="space-y-4">
          <Field label="姓名" name="name" required />
          <div className="grid grid-cols-2 gap-3">
            <Select label="性別" name="gender" options={['', '男', '女']} />
            <Field label="出生日期" name="birthDate" type="date" />
          </div>
          <Select
            label="CDR 等級"
            name="cdrLevel"
            options={['', '0.5', '1', '2', '3']}
          />
          <div className="grid grid-cols-2 gap-3">
            <Checkbox label="自費長者" name="isSelfFunded" />
            <Checkbox label="外籍照顧者" name="isForeign" />
          </div>

          <fieldset className="border border-gray-200 rounded-lg p-4 space-y-3">
            <legend className="text-sm font-medium text-gray-700 px-2">緊急聯絡人</legend>
            <Field label="姓名" name="emergencyName" />
            <div className="grid grid-cols-2 gap-3">
              <Field label="電話" name="emergencyPhone" />
              <Field label="關係" name="emergencyRelation" placeholder="子女、配偶..." />
            </div>
          </fieldset>

          <Field label="備註" name="notes" type="textarea" />

          <div className="flex gap-2 pt-2">
            <Link
              href={`/${siteId}/elders`}
              className="flex-1 py-3 border border-gray-300 rounded-lg text-center text-gray-700 hover:bg-gray-50"
            >
              取消
            </Link>
            <button
              type="submit"
              className="flex-1 py-3 bg-emerald-600 text-white rounded-lg font-semibold hover:bg-emerald-700"
            >
              建立
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function Field({
  label,
  name,
  type = 'text',
  required,
  placeholder,
}: {
  label: string;
  name: string;
  type?: string;
  required?: boolean;
  placeholder?: string;
}) {
  const base =
    'w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 outline-none';
  return (
    <div>
      <label className="block text-sm font-medium text-gray-700 mb-1">
        {label} {required && <span className="text-red-500">*</span>}
      </label>
      {type === 'textarea' ? (
        <textarea name={name} placeholder={placeholder} rows={3} className={base} />
      ) : (
        <input type={type} name={name} required={required} placeholder={placeholder} className={base} />
      )}
    </div>
  );
}

function Select({ label, name, options }: { label: string; name: string; options: string[] }) {
  return (
    <div>
      <label className="block text-sm font-medium text-gray-700 mb-1">{label}</label>
      <select
        name={name}
        className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-emerald-500 outline-none"
      >
        {options.map((o) => (
          <option key={o} value={o}>
            {o || '請選擇'}
          </option>
        ))}
      </select>
    </div>
  );
}

function Checkbox({ label, name }: { label: string; name: string }) {
  return (
    <label className="flex items-center gap-2 p-3 border border-gray-200 rounded-lg cursor-pointer hover:bg-gray-50">
      <input type="checkbox" name={name} className="w-4 h-4 text-emerald-600" />
      <span className="text-sm text-gray-700">{label}</span>
    </label>
  );
}
