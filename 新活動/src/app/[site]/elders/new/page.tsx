import Link from 'next/link';
import { BackLink } from '@/components/BackLink';
import { ELDER_CLOSURE_REASON_OPTIONS } from '@/lib/elder-closure';
import { WELFARE_STATUS_OPTIONS } from '@/lib/transport-billing';
import { SubmitButton } from '@/components/SubmitButton';
import { InterestFields } from '../InterestFields';
import { SignedDocumentsField } from '../SignedDocumentsField';
import { ElderFormSection, ElderFormTabs } from '../ElderFormSections';
import { ElderFormWrapper } from '../ElderFormWrapper';
import { returnFormError } from '@/lib/form-error';
import { createElder } from '../actions';
import { requirePageUser } from '@/lib/session';

const NEW_ELDER_NAV_ITEMS = [
  { id: 'basic-info', label: '個案主檔' },
  { id: 'family-contact', label: '家屬 / LINE 綁定' },
  { id: 'signed-documents', label: '簽名檔案' },
  { id: 'fee-settings', label: '服務與收費' },
  { id: 'service-setup', label: '工作史 / 興趣' },
];

export default async function NewElderPage({ params }: { params: Promise<{ site: string }> }) {
  await requirePageUser();
  const { site: siteId } = await params;

  async function action(formData: FormData) {
    'use server';
    return returnFormError(() => createElder(siteId, formData));
  }

  return (
    <div className="max-w-2xl mx-auto p-4">
      <BackLink href={`/${siteId}/elders`} className="mb-4">返回列表</BackLink>

      <div className="bg-white rounded-xl shadow-sm p-6">
        <h1 className="text-xl font-bold text-gray-800 mb-6">新增長者</h1>

        <ElderFormWrapper action={action}>
          <ElderFormTabs items={NEW_ELDER_NAV_ITEMS}>
            <ElderFormSection
              id="basic-info"
              title="基本資料"
              description="先完成一次性收案資料，後續主檔只維護固定設定與聯絡資訊。"
            >
              <Field label="姓名" name="name" required />
              <div className="grid gap-3 md:grid-cols-3">
                <Field label="個案編號" name="caseNumber" placeholder="例如 SMH112-274" />
                <Field label="收案日期" name="intakeDate" type="date" />
                <Field label="結案日期" name="closureDate" type="date" />
              </div>
              <ClosureReasonFields />
              <fieldset className="border border-sky-200 rounded-lg p-4 space-y-3 bg-sky-50/50">
                <legend className="text-sm font-medium text-sky-800 px-2">元大繳費上傳資料</legend>
                <Field label="元大繳款人識別碼" name="bankPaymentCode" placeholder="留空時使用個案編號，例如 DSS0006" />
                <Field label="繳費地址" name="paymentAddress" placeholder="元大上傳檔地址欄，限 150 字" />
              </fieldset>
              <div className="grid grid-cols-2 gap-3">
                <Select label="性別" name="gender" options={['', '男', '女']} />
                <Field label="出生日期" name="birthDate" type="date" />
              </div>
              <div className="grid gap-3 md:grid-cols-2">
                <Field label="收案來源" name="caseSource" placeholder="醫院、家屬、照管中心..." />
                <Field label="回診醫院" name="followUpHospital" placeholder="主要回診醫院" />
              </div>
              <WelfareSelect />
              <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
                若目前仍在服務中，<strong>結案日期、結案原因、結案備註</strong>請留空；「刪除個案」只保留給誤建資料使用。
              </div>
              <div className="grid gap-3 md:grid-cols-2">
                <Checkbox label="自費長者" name="isSelfFunded" />
                <Checkbox label="外籍照顧者" name="isForeign" />
              </div>
            </ElderFormSection>

            <ElderFormSection
              id="family-contact"
              title="家屬聯絡方式"
              description="整理緊急聯絡人資料，家屬 LINE User ID 於建立長者後再至 LINE 通知頁面綁定。"
            >
              <fieldset className="border border-gray-200 rounded-lg p-4 space-y-3 bg-white">
                <legend className="text-sm font-medium text-gray-700 px-2">緊急聯絡人</legend>
                <Field label="姓名" name="emergencyName" />
                <div className="grid grid-cols-2 gap-3">
                  <Field label="電話" name="emergencyPhone" />
                  <Field label="關係" name="emergencyRelation" placeholder="子女、配偶..." />
                </div>
              </fieldset>
              <div className="rounded-xl border border-green-200 bg-green-50 p-4 text-sm text-green-800">
                <div className="font-medium">家屬 LINE User ID</div>
                <p className="mt-1 text-xs text-green-700">
                  長者建立完成後，可到 LINE 通知頁面綁定家屬 User ID、關係與通知類型。
                </p>
                <Link
                  href={`/${siteId}/line-settings`}
                  className="mt-3 inline-flex rounded-lg border border-green-300 bg-white px-3 py-2 text-xs font-medium text-green-700 hover:bg-green-100"
                >
                  前往 LINE 通知管理
                </Link>
              </div>
            </ElderFormSection>

            <ElderFormSection
              id="signed-documents"
              title="簽名檔案"
              description="建立長者後，可從這裡開啟服務申請表、肖像權同意與新增的附件簽名文件；舊案也可在建立後補登拍照的已簽文件。"
            >
              <SignedDocumentsField siteId={siteId} />
            </ElderFormSection>

            <ElderFormSection
              id="fee-settings"
              title="收費設定"
              description="在這裡設定每位長者各自的 BD03 額度與個別費率。"
            >
              <div className="grid gap-3 md:grid-cols-2">
                <Field label="BD03 額度" name="bd03Quota" type="number" placeholder="例如 4200" />
              </div>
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
            </ElderFormSection>

            <ElderFormSection
              id="service-setup"
              title="收案摘要 / 工作史與興趣"
              description="主檔保留工作史、生活狀況與活動偏好；定期量表與診斷書請改到「據點評估」集中維護。"
            >
              <div className="grid gap-3 md:grid-cols-2">
                <Field label="確診日期" name="diagnosisDate" type="date" />
              </div>
              <Checkbox label="獨居長者" name="isLivingAlone" />
              <Field label="工作史 / 個案特性" name="notes" type="textarea" />
              <InterestFields />
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
                <div className="font-semibold">定期評估改到據點評估</div>
                <p className="mt-1 text-emerald-800">
                  建立長者後，再到「據點評估」更新 NPI、CDR、據點評估、診斷書、滿意度與照顧者負荷，較符合定期追蹤流程。
                </p>
                <p className="mt-2 text-xs text-emerald-700">
                  先建立主檔即可，不必在收新案時一次把所有量表都填完。
                </p>
              </div>
            </ElderFormSection>
          </ElderFormTabs>

          <div className="flex gap-2 pt-2">
            <Link
              href={`/${siteId}/elders`}
              className="flex-1 py-3 border border-gray-300 rounded-lg text-center text-gray-700 hover:bg-gray-50"
            >
              取消
            </Link>
            <SubmitButton
              name="postCreateAction"
              value="sign"
              pendingText="建立中…"
              className="flex-1 py-3 border border-emerald-200 bg-emerald-50 text-emerald-700 rounded-lg font-semibold hover:bg-emerald-100 disabled:opacity-60"
            >
              建立並前往家屬簽名
            </SubmitButton>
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
  const isFlexibleDate = type === 'date';
  return (
    <div>
      <label className="block text-sm font-medium text-gray-700 mb-1">
        {label} {required && <span className="text-red-500">*</span>}
      </label>
      {type === 'textarea' ? (
        <textarea name={name} placeholder={placeholder} rows={3} className={base} />
      ) : (
        <input
          type={isFlexibleDate ? 'text' : type}
          name={name}
          required={required}
          placeholder={placeholder || (isFlexibleDate ? '例如 2026-05-09 或 115/05/09' : undefined)}
          inputMode={isFlexibleDate ? 'numeric' : undefined}
          autoComplete="off"
          className={base}
        />
      )}
      {isFlexibleDate ? (
        <p className="mt-1 text-xs text-gray-500">可輸入西元或民國，系統會自動判別。</p>
      ) : null}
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

function ClosureReasonFields() {
  return (
    <div className="grid gap-3 md:grid-cols-2">
      <Select
        label="結案原因"
        name="closureReason"
        options={['', ...ELDER_CLOSURE_REASON_OPTIONS]}
      />
      <Field label="其他結案原因" name="closureReasonOther" placeholder="選擇其他時填寫" />
      <div className="md:col-span-2">
        <Field label="結案備註" name="closureNotes" type="textarea" />
      </div>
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
