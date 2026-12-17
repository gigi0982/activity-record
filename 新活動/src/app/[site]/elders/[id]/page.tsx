import Link from 'next/link';
import { notFound } from 'next/navigation';
import { FileSignature } from 'lucide-react';
import { ELDER_CLOSURE_REASON_OPTIONS, pastServicePeriods, splitClosureReason } from '@/lib/elder-closure';
import { BackLink } from '@/components/BackLink';
import { prisma } from '@/lib/prisma';
import { WELFARE_STATUS_OPTIONS, normalizeWelfareStatusHistory } from '@/lib/transport-billing';
import { WelfareStatusHistoryFields } from './WelfareStatusHistoryFields';
import { SubmitButton } from '@/components/SubmitButton';
import { formatDateInput } from '@/lib/date-utils';
import { getCertificateReminder } from '@/lib/elder-support';
import { loadElderSignedDocuments } from '@/lib/elder-signed-documents-server';
import { requirePageUser } from '@/lib/session';
import { getCareVisitReminder, normalizeCareVisitRecords } from '@/lib/elder-care';
import { BD03_BASELINE_YYYMM, buildCsmsQueryUrl, rocYearMonthToLabel, rocYearMonthToRocLabel } from '@/lib/bd03-allocation';
import { resolvePhotoForDisplay } from '@/lib/supabase-storage';
import { InterestFields } from '../InterestFields';
import { ElderFormSection, ElderFormTabs } from '../ElderFormSections';
import { SignedDocumentsField } from '../SignedDocumentsField';
import { ElderFormWrapper } from '../ElderFormWrapper';
import { returnFormError } from '@/lib/form-error';
import { elderMasterVersion } from '@/lib/elder-master';
import { initialSignedDocumentUploadState, type SignedDocumentUploadState } from '../signed-document-upload-state';
import {
  approveElderDeletion,
  rejectElderDeletion,
  requestElderDeletion,
  updateElder,
  uploadElderSignedDocument,
} from '../actions';

const ELDER_DELETE_REQUEST_CATEGORY = '長者刪除申請';
const EDIT_ELDER_NAV_ITEMS = [
  { id: 'basic-info', label: '個案主檔' },
  { id: 'family-contact', label: '家屬 / LINE 綁定' },
  { id: 'signed-documents', label: '簽名檔案' },
  { id: 'fee-settings', label: '服務與收費' },
  { id: 'service-setup', label: '工作史 / 興趣' },
];

// 只清掉明確是壞值的字串。其餘照原樣帶回表單：儲存會整份回寫，任何轉換都會改掉使用者打的內容。
function normalizeFormText(value: string | null | undefined) {
  const text = String(value || '').trim();
  return ['[object Object]', '{}', '[]'].includes(text) ? '' : text;
}

export default async function EditElderPage({
  params,
}: {
  params: Promise<{ site: string; id: string }>;
}) {
  const { site: siteId, id } = await params;
  const deleteRequestMarker = `[elderDelete:${id}]`;
  const [currentUser, elder, pendingDeleteRequest, signedDocuments] = await Promise.all([
    requirePageUser(),
    prisma.elder.findUnique({
      where: { id },
      include: {
        npiqAssessments: {
          orderBy: [{ assessedAt: 'desc' }, { createdAt: 'desc' }],
        },
        diagnosisCertificates: {
          orderBy: [{ documentDate: 'desc' }, { createdAt: 'desc' }],
        },
        lineBindings: {
          where: { isActive: true },
          orderBy: { createdAt: 'desc' },
        },
        bd03Allocations: {
          orderBy: [{ yyymm: 'desc' }, { quotaType: 'asc' }],
          take: 24,
        },
      },
    }),
    prisma.trackingItem.findFirst({
      where: {
        siteId,
        category: ELDER_DELETE_REQUEST_CATEGORY,
        status: { in: ['pending', 'in_progress'] },
        description: { contains: deleteRequestMarker },
      },
      orderBy: { createdAt: 'desc' },
    }),
    loadElderSignedDocuments(siteId, id),
  ]);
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
  const careVisitReminder = getCareVisitReminder({
    isLivingAlone: elder.isLivingAlone,
    intakeDate: elder.intakeDate,
    createdAt: elder.createdAt,
    careVisitRecords,
  });
  const signedDocumentRecords = await Promise.all(
    signedDocuments.records.map(async (record) => ({
      ...record,
      // 私有 bucket 的簽名文件在這裡換成短效簽名連結才能顯示。
      photos: await Promise.all(record.photos.map((photo) => resolvePhotoForDisplay(photo))),
    }))
  );
  const closureReason = splitClosureReason(elder.closureReason);
  const pastPeriods = pastServicePeriods(elder);

  async function updateAction(formData: FormData) {
    'use server';
    return returnFormError(() => updateElder(siteId, id, formData));
  }

  async function requestDeleteAction() {
    'use server';
    await requestElderDeletion(siteId, id);
  }

  async function approveDeleteAction() {
    'use server';
    await approveElderDeletion(siteId, id);
  }

  async function rejectDeleteAction() {
    'use server';
    await rejectElderDeletion(siteId, id);
  }

  async function uploadSignedDocumentAction(
    _prevState: SignedDocumentUploadState,
    formData: FormData
  ): Promise<SignedDocumentUploadState> {
    'use server';
    try {
      await uploadElderSignedDocument(siteId, id, formData);
      return {
        status: 'success',
        message: '簽名文件已補登',
      };
    } catch (error) {
      return {
        ...initialSignedDocumentUploadState,
        status: 'error',
        message: error instanceof Error ? error.message : '補登失敗，請稍後再試',
      };
    }
  }

  return (
    <div className="max-w-2xl mx-auto p-4">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <BackLink href={`/${siteId}/elders`}>返回列表</BackLink>
        <Link
          href={`/${siteId}/elders/${id}/service-application`}
          className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700"
        >
          <FileSignature className="h-4 w-4" />
          服務申請表
        </Link>
        <Link
          href={`/${siteId}/elders/assessment-scales`}
          className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-emerald-200 bg-white px-4 py-2 text-base font-medium text-emerald-700 hover:bg-emerald-50"
        >
          據點評估
        </Link>
      </div>

      <div className="bg-white rounded-xl shadow-sm p-6">
        <div className="mb-6">
          <h1 className="text-xl font-bold text-gray-800">編輯長者・個案主檔</h1>
          <p className="mt-2 text-sm text-gray-500">
            舊長者資料已對齊成和新增長者相同的主檔欄位；工作史、興趣留在主檔，定期評估改由「據點評估」集中查看。
          </p>
        </div>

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
            <Link href={`/${siteId}/elders/assessment-scales`} className="mx-1 font-semibold underline">
              長者管理／據點評估
            </Link>
            直接更新，避免定期資料混在個案主檔。
          </div>
        ) : null}

        <ElderFormWrapper action={updateAction}>
          <input type="hidden" name="masterVersion" value={elderMasterVersion(elder)} />
          <ElderFormTabs items={EDIT_ELDER_NAV_ITEMS}>
            <ElderFormSection
              id="basic-info"
              title="基本資料"
              description="先維護基本收案資料與固定資格設定；工作史、興趣與簽名檔案改用後面的分頁整理。"
            >
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  姓名 <span className="text-red-500">*</span>
                </label>
                <input
                  name="name"
                  defaultValue={normalizeFormText(elder.name)}
                  required
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-emerald-500 outline-none"
                />
              </div>

              <div className="grid gap-3 md:grid-cols-3">
                <TextInput label="個案編號" name="caseNumber" defaultValue={normalizeFormText(elder.caseNumber)} />
                <TextInput
                  label="收案日期"
                  name="intakeDate"
                  type="date"
                  defaultValue={elder.intakeDate ? elder.intakeDate.toISOString().split('T')[0] : ''}
                />
                <TextInput
                  label="結案日期"
                  name="closureDate"
                  type="date"
                  defaultValue={elder.closureDate ? elder.closureDate.toISOString().split('T')[0] : ''}
                />
              </div>
              <ClosureReasonFields
                defaultReason={closureReason.selected}
                defaultReasonOther={closureReason.other}
                defaultNotes={normalizeFormText(elder.closureNotes)}
              />
              {elder.closureDate ? (
                <p className="text-xs text-gray-500">
                  返案：把收案日期改成返案日並清空結案欄位，原本的服務期間會保留供過去的報表使用。收案日期沒有晚於原結案日時，視為撤銷誤填的結案。
                </p>
              ) : null}
              {pastPeriods.length > 0 ? (
                <p className="text-xs text-gray-600">
                  返案前服務期間：
                  {pastPeriods
                    .map((p) => `${p.intakeDate ?? '收案日未填'}～${p.closureDate}${p.closureReason ? `（${p.closureReason}）` : ''}`)
                    .join('、')}
                </p>
              ) : null}

              <fieldset className="border border-sky-200 rounded-lg p-4 space-y-3 bg-sky-50/50">
                <legend className="text-sm font-medium text-sky-800 px-2">元大繳費上傳資料</legend>
                <TextInput
                  label="元大繳款人識別碼"
                  name="bankPaymentCode"
                  defaultValue={normalizeFormText(elder.bankPaymentCode)}
                  placeholder="留空時使用個案編號，例如 DSS0006"
                />
                <TextInput
                  label="繳費地址"
                  name="paymentAddress"
                  defaultValue={normalizeFormText(elder.paymentAddress)}
                  placeholder="元大上傳檔地址欄，限 150 字"
                />
              </fieldset>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">性別</label>
                  {/* 下拉選單不會跟著新的 defaultValue 走，儲存後會跳回舊值；用 key 讓它在值改變時重建。 */}
                  <select
                    key={elder.gender}
                    name="gender"
                    defaultValue={elder.gender || ''}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg"
                  >
                    <option value="">請選擇</option>
                    <option value="男">男</option>
                      <option value="女">女</option>
                    </select>
                </div>
                <TextInput
                  label="出生日期"
                  name="birthDate"
                  type="date"
                  defaultValue={elder.birthDate ? elder.birthDate.toISOString().split('T')[0] : ''}
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <TextInput label="收案來源" name="caseSource" defaultValue={normalizeFormText(elder.caseSource)} />
                <TextInput
                  label="回診醫院"
                  name="followUpHospital"
                  defaultValue={normalizeFormText(elder.followUpHospital)}
                />
              </div>

              <div className="max-w-xs">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">身份別</label>
                  <select
                    key={elder.welfareStatus}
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

              <WelfareStatusHistoryFields history={normalizeWelfareStatusHistory(elder.welfareStatusHistory)} />

              <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
                若是正常結案，請填寫<strong>結案日期、結案原因、結案備註</strong>；刪除申請只保留給誤建 / 誤植個案。
              </div>

              <div className="grid gap-3 md:grid-cols-2">
                <label className="flex items-center gap-2 p-3 border border-gray-200 rounded-lg">
                  <input type="checkbox" name="isSelfFunded" defaultChecked={elder.isSelfFunded} />
                  <span className="text-sm">自費</span>
                </label>
                <label className="flex items-center gap-2 p-3 border border-gray-200 rounded-lg">
                  <input type="checkbox" name="isForeign" defaultChecked={elder.isForeign} />
                  <span className="text-sm">外籍</span>
                </label>
              </div>
            </ElderFormSection>

            <ElderFormSection
              id="family-contact"
              title="家屬聯絡方式"
              description="整理緊急聯絡人與家屬 LINE 綁定狀態；簽名檔案已獨立到專屬分頁。"
            >
              <fieldset className="border border-gray-200 rounded-lg p-4 space-y-3 bg-white">
                <legend className="text-sm font-medium px-2">緊急聯絡人</legend>
                  <input
                    name="emergencyName"
                    defaultValue={normalizeFormText(emergency.name)}
                    placeholder="姓名"
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg"
                  />
                <div className="grid grid-cols-2 gap-3">
                  <input
                    name="emergencyPhone"
                    defaultValue={normalizeFormText(emergency.phone)}
                    placeholder="電話"
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg"
                  />
                  <input
                    name="emergencyRelation"
                    defaultValue={normalizeFormText(emergency.relation)}
                    placeholder="關係"
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg"
                  />
                </div>
              </fieldset>

              <div className="rounded-xl border border-green-200 bg-green-50 p-4">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <div className="text-sm font-medium text-green-900">家屬 LINE User ID</div>
                    <p className="mt-1 text-xs text-green-700">
                      目前已綁定 {elder.lineBindings.length} 筆，可到 LINE 通知頁面管理家屬帳號與通知設定。
                    </p>
                  </div>
                  <Link
                    href={`/${siteId}/line-settings`}
                    className="shrink-0 rounded-lg border border-green-300 bg-white px-3 py-2 text-xs font-medium text-green-700 hover:bg-green-100"
                  >
                    管理 LINE 綁定
                  </Link>
                </div>
                <div className="mt-3 space-y-2">
                  {elder.lineBindings.length > 0 ? (
                    elder.lineBindings.map((binding) => (
                      <div key={binding.id} className="rounded-lg border border-green-100 bg-white px-3 py-2 text-sm">
                        <div className="font-medium text-gray-800">
                          {binding.displayName || '未填姓名'}
                          {binding.relationship ? (
                            <span className="ml-2 text-xs text-gray-500">({binding.relationship})</span>
                          ) : null}
                        </div>
                        <div className="mt-1 font-mono text-xs text-gray-500">{binding.lineUserId}</div>
                      </div>
                    ))
                  ) : (
                    <div className="rounded-lg border border-dashed border-green-200 bg-white px-3 py-3 text-xs text-gray-500">
                      尚未綁定家屬 LINE User ID
                    </div>
                  )}
                </div>
              </div>

            </ElderFormSection>

            <ElderFormSection
              id="signed-documents"
              title="簽名檔案"
              description="集中管理服務申請表、肖像權同意與新增的附件簽名文件；新案可平板簽名，舊案可拍照補登已簽文件，並追蹤每年是否已重簽。"
            >
              <SignedDocumentsField
                siteId={siteId}
                elderId={id}
                initialSignedDocumentRecords={signedDocumentRecords}
                signedDocumentSummaries={signedDocuments.summaries}
                uploadAction={uploadSignedDocumentAction}
              />
            </ElderFormSection>

            <ElderFormSection
              id="fee-settings"
              title="收費設定"
              description="固定資格、BD03 額度與個別費率覆蓋留在主檔，供快速登記與收費報表套用。已匯入衛福部分配的月份，計費以匯入值為準。"
            >
              <div className="grid gap-3 md:grid-cols-2">
                <TextInput
                  label="BD03 額度"
                  name="bd03Quota"
                  type="number"
                  defaultValue={elder.bd03Quota === null ? '' : String(elder.bd03Quota)}
                />
              </div>

              <div className="rounded-lg border border-indigo-100 bg-indigo-50/50 p-4">
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <h4 className="text-sm font-medium text-indigo-900">衛福部額度分配紀錄</h4>
                  <div className="flex items-center gap-2">
                    <a
                      href={buildCsmsQueryUrl(elder.name)}
                      target="_blank"
                      rel="noreferrer noopener"
                      className="text-xs font-medium text-indigo-700 underline"
                    >
                      到 LCMS 查詢
                    </a>
                    {currentUser.role === 'superAdmin' ? (
                      <Link href="/admin/bd03" className="text-xs font-medium text-indigo-700 underline">
                        批次匯入
                      </Link>
                    ) : null}
                  </div>
                </div>
                {elder.bd03Allocations.length === 0 ? (
                  <p className="text-xs text-indigo-700/80">
                    尚未匯入分配紀錄。超級管理員可在「跨據點 BD03 額度」頁批次匯入每個分配年月的額度。
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[420px] text-left text-xs">
                      <thead className="text-indigo-900/70">
                        <tr>
                          <th className="py-1 pr-3">分配年月</th>
                          <th className="py-1 pr-3">額度類型</th>
                          <th className="py-1 text-right">額度</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-indigo-100">
                        {elder.bd03Allocations.map((allocation) => (
                          <tr key={allocation.id}>
                            <td className="py-1.5 pr-3 font-medium text-gray-800">
                              {allocation.yyymm === BD03_BASELINE_YYYMM ? (
                                '首次匯入前'
                              ) : (
                                <>
                                  {rocYearMonthToLabel(allocation.yyymm)}
                                  <span className="ml-1 text-indigo-700/60">
                                    ({rocYearMonthToRocLabel(allocation.yyymm)})
                                  </span>
                                </>
                              )}
                            </td>
                            <td className="py-1.5 pr-3 text-gray-600">{allocation.quotaType}</td>
                            <td className="py-1.5 text-right font-medium text-gray-800">
                              {Number(allocation.price) < 0 ? '未設定' : `$${Number(allocation.price).toLocaleString()}`}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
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
                    defaultValue={normalizeFormText(feeOverrides.notes)}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg"
                  />
                </div>
              </fieldset>
            </ElderFormSection>

            <ElderFormSection
              id="service-setup"
              title="收案摘要 / 工作史與興趣"
              description="主檔這裡只留一次性收案資料；CDR、CMS、NPI、診斷書與據點評估請改到「據點評估」頁集中查看。"
            >
              <div className="rounded-xl border border-emerald-100 bg-emerald-50/80 px-4 py-3 text-base text-emerald-900">
                <div className="font-semibold">評估改到據點評估</div>
                <p className="mt-1 text-emerald-800">
                  長者主檔改成以工作史、個案背景與活動偏好為主；定期要更新的量表與診斷書，請到據點評估頁集中查看。
                </p>
                <Link
                  href={`/${siteId}/elders/assessment-scales`}
                  className="mt-3 inline-flex rounded-lg border border-emerald-200 bg-white px-3 py-2 text-xs font-medium text-emerald-700 hover:bg-emerald-100"
                >
                  前往據點評估
                </Link>
              </div>
              <div className="grid gap-3 md:grid-cols-2">
                <TextInput
                  label="確診日期"
                  name="diagnosisDate"
                  type="date"
                  defaultValue={elder.diagnosisDate ? formatDateInput(elder.diagnosisDate) : ''}
                />
                <label className="flex items-center gap-2 p-3 border border-gray-200 rounded-lg">
                  <input type="checkbox" name="isLivingAlone" defaultChecked={elder.isLivingAlone} />
                  <span className="text-sm">獨居</span>
                </label>
              </div>
              <div>
                <label className="mb-1 block text-sm font-medium text-gray-700">工作史 / 個案特性</label>
                <textarea
                  name="notes"
                  defaultValue={normalizeFormText(elder.notes)}
                  rows={4}
                  placeholder="例如曾任工作、個案背景、帶課時要注意的互動方式..."
                  className="w-full rounded-lg border border-gray-300 px-3 py-2"
                />
              </div>
              <InterestFields
                staticInterests={elder.staticInterests}
                dynamicInterests={elder.dynamicInterests}
              />
            </ElderFormSection>

          </ElderFormTabs>

          <SubmitButton
            pendingText="儲存中…"
            className="w-full min-h-12 rounded-lg bg-emerald-600 py-3 text-base font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
          >
            儲存變更
          </SubmitButton>
        </ElderFormWrapper>

        <div className="mt-4 rounded-xl border border-red-100 bg-red-50/70 p-4">
            <div className="mb-3">
              <h2 className="text-base font-semibold text-red-700">長者停用審查</h2>
              <p className="mt-1 text-sm text-red-600">
                刪除只用於誤建 / 誤植個案，需由超級管理員核准後才會正式停用；正常結案請回上方填寫結案資料。
              </p>
            </div>

          {elder.closureDate ? (
            <div className="rounded-lg bg-white px-3 py-2 text-sm text-gray-700">
              此個案已於 <strong>{formatDateInput(elder.closureDate) || '—'}</strong> 結案，
              {elder.closureReason ? `原因：${elder.closureReason}。` : '可回上方修改結案資料。'}
            </div>
          ) : !elder.isActive ? (
            <p className="rounded-lg bg-white px-3 py-2 text-sm text-gray-600">此長者已停用。</p>
          ) : pendingDeleteRequest ? (
            <div className="space-y-3">
              <p className="rounded-lg bg-white px-3 py-2 text-sm text-gray-700">
                已送出刪除申請，等待超級管理員審查。
              </p>
              {currentUser.role === 'superAdmin' ? (
                <div className="grid gap-2 sm:grid-cols-2">
                  <form action={approveDeleteAction}>
                    <button
                      type="submit"
                      className="w-full rounded-lg bg-red-600 py-3 font-medium text-white hover:bg-red-700"
                    >
                      核准停用
                    </button>
                  </form>
                  <form action={rejectDeleteAction}>
                    <button
                      type="submit"
                      className="w-full rounded-lg border border-gray-300 bg-white py-3 font-medium text-gray-700 hover:bg-gray-50"
                    >
                      駁回申請
                    </button>
                  </form>
                </div>
              ) : (
                <p className="text-sm text-gray-500">審查中，如需撤回請通知超級管理員。</p>
              )}
            </div>
          ) : (
            <form action={requestDeleteAction}>
              <button
                type="submit"
                className="w-full rounded-lg border border-red-200 bg-white py-3 font-medium text-red-600 hover:bg-red-100"
              >
                送出刪除申請
              </button>
            </form>
          )}
        </div>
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
  const isFlexibleDate = type === 'date';
  return (
    <div>
      <label className="block text-sm font-medium text-gray-700 mb-1">{label}</label>
      <input
        type={isFlexibleDate ? 'text' : type}
        name={name}
        defaultValue={defaultValue}
        placeholder={placeholder || (isFlexibleDate ? '例如 2026-05-09 或 115/05/09' : undefined)}
        inputMode={isFlexibleDate ? 'numeric' : undefined}
        autoComplete="off"
        className="min-h-11 w-full rounded-lg border border-gray-300 px-3 py-2 text-base"
      />
      {isFlexibleDate ? (
        <p className="mt-1 text-xs text-gray-500">可輸入西元或民國，系統會自動判別。</p>
      ) : null}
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
        className="min-h-11 w-full rounded-lg border border-gray-300 px-3 py-2 text-base"
      />
    </div>
  );
}

function ClosureReasonFields({
  defaultReason,
  defaultReasonOther,
  defaultNotes,
}: {
  defaultReason: string;
  defaultReasonOther: string;
  defaultNotes: string;
}) {
  return (
    <div className="grid gap-3 md:grid-cols-2">
      <div>
        <label className="block text-sm font-medium text-gray-700 mb-1">結案原因</label>
        <select
          key={defaultReason}
          name="closureReason"
          defaultValue={defaultReason}
          className="min-h-11 w-full rounded-lg border border-gray-300 px-3 py-2 text-base"
        >
          <option value="">請選擇</option>
          {ELDER_CLOSURE_REASON_OPTIONS.map((option) => (
            <option key={option} value={option}>
              {option}
            </option>
          ))}
        </select>
      </div>
      <TextInput
        label="其他結案原因"
        name="closureReasonOther"
        defaultValue={defaultReasonOther}
        placeholder="選擇其他時填寫"
      />
      <div className="md:col-span-2">
        <label className="block text-sm font-medium text-gray-700 mb-1">結案備註</label>
        <textarea
          name="closureNotes"
          defaultValue={defaultNotes}
          rows={3}
          className="w-full rounded-lg border border-gray-300 px-3 py-2 text-base"
        />
      </div>
    </div>
  );
}
