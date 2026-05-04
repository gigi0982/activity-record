import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { WELFARE_STATUS_OPTIONS } from '@/lib/transport-billing';
import { SubmitButton } from '@/components/SubmitButton';
import { SITE_ASSESSMENT_OPTIONS } from '@/lib/elder-support';
import { InterestFields } from '../InterestFields';
import { ElderHistoryFields } from '../ElderHistoryFields';
import { ElderCareFields } from '../ElderCareFields';
import { ServiceApplicationField } from '../ServiceApplicationField';
import { ElderFormWrapper } from '../ElderFormWrapper';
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

        <ElderFormWrapper action={action}>
          <Field label="姓名" name="name" required />
          <div className="grid grid-cols-2 gap-3">
            <Field label="個案編號" name="caseNumber" placeholder="例如 SMH112-274" />
            <Field label="收案日期" name="intakeDate" type="date" />
          </div>
          <fieldset className="border border-sky-200 rounded-lg p-4 space-y-3 bg-sky-50/50">
            <legend className="text-sm font-medium text-sky-800 px-2">元大繳費上傳資料</legend>
            <Field label="元大繳款人識別碼" name="bankPaymentCode" placeholder="留空時使用個案編號，例如 DSS0006" />
            <Field label="繳費地址" name="paymentAddress" placeholder="元大上傳檔地址欄，限 150 字" />
          </fieldset>
          <div className="grid grid-cols-2 gap-3">
            <Select label="性別" name="gender" options={['', '男', '女']} />
            <Field label="出生日期" name="birthDate" type="date" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Select label="CDR 等級" name="cdrLevel" options={['', '0.5', '1', '2', '3']} />
            <Select label="CMS 等級" name="cmsLevel" options={['', '2', '3', '4', '5', '6', '7', '8']} />
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            <Field label="收案來源" name="caseSource" placeholder="醫院、家屬、照管中心..." />
            <Field label="回診醫院" name="followUpHospital" placeholder="主要回診醫院" />
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            <Field label="確診日期" name="diagnosisDate" type="date" />
            <SiteAssessmentField />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="BD03 額度" name="bd03Quota" type="number" placeholder="例如 4200" />
            <WelfareSelect />
          </div>
          <div className="grid gap-3 md:grid-cols-3">
            <Checkbox label="獨居長者" name="isLivingAlone" />
            <Checkbox label="自費長者" name="isSelfFunded" />
            <Checkbox label="外籍照顧者" name="isForeign" />
          </div>

          <InterestFields />
          <ElderHistoryFields />
          <ElderCareFields includeCareVisits={false} />

          <fieldset className="border border-amber-200 rounded-lg p-4 space-y-3 bg-amber-50/50">
            <legend className="text-sm font-medium text-amber-800 px-2">個別收費設定（選填）</legend>
            <p className="text-xs text-amber-700">
              留空會使用據點收費設定；此處填寫後，快速登記會優先套用這位長者 / 照顧者的個別費率。
            </p>
            <div className="grid grid-cols-2 gap-3">
              <Field label="長者餐費" name="feeMealFee" type="number" />
              <Field label="長者交通費/趟" name="feeTransportFee" type="number" />
              <Field label="外籍長者交通費/趟" name="feeForeignTransportFee" type="number" />
              <Field label="自費活動費/時段" name="feeSelfFundedFee" type="number" />
              <Field label="駕駛薪資/趟" name="feeDriverFee" type="number" />
              <Field label="外傭餐費" name="feeCaregiverMealFee" type="number" />
              <Field label="外傭交通費/趟" name="feeCaregiverTransportFee" type="number" />
              <Field label="外傭駕駛薪資/趟" name="feeCaregiverDriverFee" type="number" />
            </div>
            <Field label="收費備註" name="feeNotes" />
          </fieldset>

          <fieldset className="border border-gray-200 rounded-lg p-4 space-y-3">
            <legend className="text-sm font-medium text-gray-700 px-2">緊急聯絡人</legend>
            <Field label="姓名" name="emergencyName" />
            <div className="grid grid-cols-2 gap-3">
              <Field label="電話" name="emergencyPhone" />
              <Field label="關係" name="emergencyRelation" placeholder="子女、配偶..." />
            </div>
            <ServiceApplicationField siteId={siteId} />
          </fieldset>

          <Field label="備註" name="notes" type="textarea" />

          <div className="flex gap-2 pt-2">
            <Link
              href={`/${siteId}/elders`}
              className="flex-1 py-3 border border-gray-300 rounded-lg text-center text-gray-700 hover:bg-gray-50"
            >
              取消
            </Link>
            <SubmitButton
              pendingText="建立中…"
              className="flex-1 py-3 bg-emerald-600 text-white rounded-lg font-semibold hover:bg-emerald-700 disabled:opacity-60"
            >
              建立
            </SubmitButton>
          </div>
        </ElderFormWrapper>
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

function WelfareSelect() {
  return (
    <div>
      <label className="block text-sm font-medium text-gray-700 mb-1">身份別</label>
      <select
        name="welfareStatus"
        defaultValue=""
        className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-emerald-500 outline-none"
      >
        <option value="">請選擇</option>
        {WELFARE_STATUS_OPTIONS.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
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

function SiteAssessmentField() {
  return (
    <div>
      <label className="mb-1 block text-sm font-medium text-gray-700">據點評估</label>
      <select
        name="siteAssessment"
        defaultValue=""
        className="w-full rounded-lg border border-gray-300 px-3 py-2 focus:ring-2 focus:ring-emerald-500 outline-none"
      >
        <option value="">請選擇</option>
        {SITE_ASSESSMENT_OPTIONS.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
      <p className="mt-1 text-xs text-gray-500">A 功能最佳，B 次之，C 需要較多支持。</p>
    </div>
  );
}
