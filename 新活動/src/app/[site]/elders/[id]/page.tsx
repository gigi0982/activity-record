import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft, FileSignature } from 'lucide-react';
import { prisma } from '@/lib/prisma';
import { WELFARE_STATUS_OPTIONS } from '@/lib/transport-billing';
import { SubmitButton } from '@/components/SubmitButton';
import { formatDateInput } from '@/lib/date-utils';
import { getCertificateReminder, SITE_ASSESSMENT_OPTIONS } from '@/lib/elder-support';
import {
  getCareVisitReminder,
  normalizeCareVisitRecords,
  normalizeCaregiverBurdenScaleRecords,
  normalizeSatisfactionSurveyRecords,
} from '@/lib/elder-care';
import { InterestFields } from '../InterestFields';
import { ElderHistoryFields } from '../ElderHistoryFields';
import { ElderCareFields } from '../ElderCareFields';
import { ServiceApplicationField } from '../ServiceApplicationField';
import { ElderFormWrapper } from '../ElderFormWrapper';
import { updateElder, deleteElder } from '../actions';

export default async function EditElderPage({
  params,
}: {
  params: Promise<{ site: string; id: string }>;
}) {
  const { site: siteId, id } = await params;
  const elder = await prisma.elder.findUnique({
    where: { id },
    include: {
      npiqAssessments: {
        orderBy: [{ assessedAt: 'desc' }, { createdAt: 'desc' }],
      },
      diagnosisCertificates: {
        orderBy: [{ documentDate: 'desc' }, { createdAt: 'desc' }],
      },
    },
  });
  if (!elder || elder.siteId !== siteId) notFound();

  const emergency = (elder.emergencyContact as { name?: string; phone?: string; relation?: string } | null) || {};
  const feeOverrides =
    (elder.feeOverrides as {
      mealFee?: number;
      transportFee?: number;
      foreignTransportFee?: number;
      selfFundedFee?: number;
      driverFee?: number;
      caregiverMealFee?: number;
      caregiverTransportFee?: number;
      caregiverDriverFee?: number;
      notes?: string;
    } | null) || {};
  const latestCertificate = elder.diagnosisCertificates[0] || null;
  const latestCertificateReminder = latestCertificate
    ? getCertificateReminder(latestCertificate.documentDate)
    : null;
  const careVisitRecords = normalizeCareVisitRecords(elder.careVisitRecords);
  const satisfactionSurveys = normalizeSatisfactionSurveyRecords(elder.satisfactionSurveys);
  const caregiverBurdenScales = normalizeCaregiverBurdenScaleRecords(elder.caregiverBurdenScales);
  const careVisitReminder = getCareVisitReminder({
    isLivingAlone: elder.isLivingAlone,
    intakeDate: elder.intakeDate,
    createdAt: elder.createdAt,
    careVisitRecords,
  });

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
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <Link
          href={`/${siteId}/elders`}
          className="inline-flex items-center gap-1 text-sm text-gray-600 hover:text-gray-800"
        >
          <ArrowLeft className="w-4 h-4" />
          返回列表
        </Link>
        <Link
          href={`/${siteId}/elders/${id}/service-application`}
          className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700"
        >
          <FileSignature className="h-4 w-4" />
          服務申請表
        </Link>
      </div>

      <div className="bg-white rounded-xl shadow-sm p-6">
        <h1 className="text-xl font-bold text-gray-800 mb-6">編輯長者</h1>

        {latestCertificateReminder && (latestCertificateReminder.isDueSoon || latestCertificateReminder.isExpired) ? (
          <div
            className={`mb-4 rounded-xl border px-4 py-3 text-sm ${
              latestCertificateReminder.isExpired
                ? 'border-red-200 bg-red-50 text-red-700'
                : 'border-amber-200 bg-amber-50 text-amber-700'
            }`}
          >
            最新診斷書日期 {formatDateInput(latestCertificate ? latestCertificate.documentDate : null)}，到期日{' '}
            {latestCertificateReminder.expiresDate}，目前 {latestCertificateReminder.label}。
          </div>
        ) : null}

        {careVisitReminder.isOverdue ? (
          <div className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            關懷訪視已超過填寫時間；{careVisitReminder.intervalLabel}，應填日期 {careVisitReminder.nextDueDate}，
            目前 {careVisitReminder.statusLabel}。請改到
            <Link href={`/${siteId}/elders/care-visits`} className="mx-1 font-semibold underline">
              長者管理／關懷訪視紀錄
            </Link>
            填寫。
          </div>
        ) : null}

        <ElderFormWrapper action={updateAction}>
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
            <TextInput label="個案編號" name="caseNumber" defaultValue={elder.caseNumber || ''} />
            <TextInput
              label="收案日期"
              name="intakeDate"
              type="date"
              defaultValue={elder.intakeDate ? elder.intakeDate.toISOString().split('T')[0] : ''}
            />
          </div>

          <fieldset className="border border-sky-200 rounded-lg p-4 space-y-3 bg-sky-50/50">
            <legend className="text-sm font-medium text-sky-800 px-2">元大繳費上傳資料</legend>
            <TextInput
              label="元大繳款人識別碼"
              name="bankPaymentCode"
              defaultValue={elder.bankPaymentCode || ''}
              placeholder="留空時使用個案編號，例如 DSS0006"
            />
            <TextInput
              label="繳費地址"
              name="paymentAddress"
              defaultValue={elder.paymentAddress || ''}
              placeholder="元大上傳檔地址欄，限 150 字"
            />
          </fieldset>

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

          <div className="grid grid-cols-2 gap-3">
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
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">CMS 等級</label>
              <select
                name="cmsLevel"
                defaultValue={elder.cmsLevel || ''}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg"
              >
                <option value="">請選擇</option>
                {['2', '3', '4', '5', '6', '7', '8'].map((v) => (
                  <option key={v} value={v}>
                    {v}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <TextInput label="收案來源" name="caseSource" defaultValue={elder.caseSource || ''} />
            <TextInput
              label="回診醫院"
              name="followUpHospital"
              defaultValue={elder.followUpHospital || ''}
            />
          </div>

          <div className="grid gap-3 md:grid-cols-2">
            <TextInput
              label="確診日期"
              name="diagnosisDate"
              type="date"
              defaultValue={elder.diagnosisDate ? formatDateInput(elder.diagnosisDate) : ''}
            />
            <SiteAssessmentField defaultValue={elder.siteAssessment || ''} />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <TextInput
              label="BD03 額度"
              name="bd03Quota"
              type="number"
              defaultValue={elder.bd03Quota ? String(elder.bd03Quota) : ''}
            />
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">身份別</label>
              <select
                name="welfareStatus"
                defaultValue={elder.welfareStatus || ''}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg"
              >
                <option value="">請選擇</option>
                {WELFARE_STATUS_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid gap-3 md:grid-cols-4">
            <label className="flex items-center gap-2 p-3 border border-gray-200 rounded-lg">
              <input type="checkbox" name="isLivingAlone" defaultChecked={elder.isLivingAlone} />
              <span className="text-sm">獨居</span>
            </label>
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

          <InterestFields
            staticInterests={elder.staticInterests}
            dynamicInterests={elder.dynamicInterests}
          />
          <ElderHistoryFields
            initialNpiqEntries={elder.npiqAssessments.map((assessment) => ({
              date: formatDateInput(assessment.assessedAt),
              score: String(assessment.score),
              notes: assessment.notes || '',
            }))}
            initialCertificateEntries={elder.diagnosisCertificates.map((certificate) => ({
              date: formatDateInput(certificate.documentDate),
              notes: certificate.notes || '',
            }))}
          />
          <ElderCareFields
            initialIsLivingAlone={elder.isLivingAlone}
            initialSatisfactionSurveys={satisfactionSurveys}
            initialCaregiverBurdenScales={caregiverBurdenScales}
            includeCareVisits={false}
          />

          <fieldset className="border border-amber-200 rounded-lg p-4 space-y-3 bg-amber-50/50">
            <legend className="text-sm font-medium text-amber-800 px-2">個別收費設定（選填）</legend>
            <p className="text-xs text-amber-700">
              留空會使用據點收費設定；填寫後，快速登記會優先套用這位長者 / 照顧者的個別費率。
            </p>
            <div className="grid grid-cols-2 gap-3">
              <FeeInput label="長者餐費" name="feeMealFee" defaultValue={feeOverrides.mealFee} />
              <FeeInput label="長者交通費/趟" name="feeTransportFee" defaultValue={feeOverrides.transportFee} />
              <FeeInput
                label="外籍長者交通費/趟"
                name="feeForeignTransportFee"
                defaultValue={feeOverrides.foreignTransportFee}
              />
              <FeeInput
                label="自費活動費/時段"
                name="feeSelfFundedFee"
                defaultValue={feeOverrides.selfFundedFee}
              />
              <FeeInput label="駕駛薪資/趟" name="feeDriverFee" defaultValue={feeOverrides.driverFee} />
              <FeeInput label="外傭餐費" name="feeCaregiverMealFee" defaultValue={feeOverrides.caregiverMealFee} />
              <FeeInput
                label="外傭交通費/趟"
                name="feeCaregiverTransportFee"
                defaultValue={feeOverrides.caregiverTransportFee}
              />
              <FeeInput
                label="外傭駕駛薪資/趟"
                name="feeCaregiverDriverFee"
                defaultValue={feeOverrides.caregiverDriverFee}
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">收費備註</label>
              <input
                name="feeNotes"
                defaultValue={feeOverrides.notes || ''}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg"
              />
            </div>
          </fieldset>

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
            <ServiceApplicationField siteId={siteId} elderId={id} />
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

          <SubmitButton
            pendingText="儲存中…"
            className="w-full py-3 bg-emerald-600 text-white rounded-lg font-semibold hover:bg-emerald-700 disabled:opacity-60"
          >
            儲存變更
          </SubmitButton>
        </ElderFormWrapper>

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

function TextInput({
  label,
  name,
  type = 'text',
  defaultValue,
  placeholder,
}: {
  label: string;
  name: string;
  type?: string;
  defaultValue: string;
  placeholder?: string;
}) {
  return (
    <div>
      <label className="block text-sm font-medium text-gray-700 mb-1">{label}</label>
      <input
        type={type}
        name={name}
        defaultValue={defaultValue}
        placeholder={placeholder}
        className="w-full px-3 py-2 border border-gray-300 rounded-lg"
      />
    </div>
  );
}

function SiteAssessmentField({ defaultValue }: { defaultValue: string }) {
  return (
    <div>
      <label className="mb-1 block text-sm font-medium text-gray-700">據點評估</label>
      <select
        name="siteAssessment"
        defaultValue={defaultValue}
        className="w-full rounded-lg border border-gray-300 px-3 py-2"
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

function FeeInput({
  label,
  name,
  defaultValue,
}: {
  label: string;
  name: string;
  defaultValue?: number;
}) {
  return (
    <div>
      <label className="block text-sm font-medium text-gray-700 mb-1">{label}</label>
      <input
        type="number"
        name={name}
        defaultValue={defaultValue ?? ''}
        className="w-full px-3 py-2 border border-gray-300 rounded-lg"
      />
    </div>
  );
}
