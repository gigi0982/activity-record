'use client';

import NextImage from 'next/image';
import Link from 'next/link';
import { useMemo, useState, useSyncExternalStore } from 'react';
import { flushSync } from 'react-dom';
import { CheckCircle2, ExternalLink, Printer, RotateCcw, Save, Signature } from 'lucide-react';
import { PrintButton } from '@/components/PrintButton';
import { SignaturePad } from '@/components/SignaturePad';
import { useStoredDraft } from '@/components/useStoredDraft';
import { getSiteShortName } from '@/config/sites';
import {
  type ElderApplicationSeed,
  type ServiceApplicationDraftState,
  activeSignature,
  consentContent,
  createDefaultServiceApplicationDraft,
  mergeServiceApplicationDraft,
  SERVICE_APPLICATION_OVERLAY,
  SERVICE_APPLICATION_PAGE_IMAGES,
  SERVICE_APPLICATION_PAGE_SIZE,
  SERVICE_APPLICATION_SITE_NAME_SLOTS,
  SERVICE_APPLICATION_TEMPLATE_SITE_ID,
  type SiteNameSlot,
} from '@/lib/service-application';

function storageKey(siteId: string, elderId: string) {
  return `service-application:${siteId}:${elderId}`;
}

async function logServiceApplicationDownload({
  siteId,
  elderId,
  elderName,
  filename,
  action,
}: {
  siteId: string;
  elderId: string;
  elderName: string;
  filename: string;
  action: string;
}) {
  try {
    await fetch('/api/audit/file-download', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        siteId,
        filename,
        targetType: 'elder.service_application_pdf',
        targetId: elderId,
        metadata: { elderName, action },
      }),
      keepalive: true,
    });
  } catch {
    // 不阻擋現場開啟/下載/列印流程。
  }
}

function formatRocDateParts(dateString: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateString)) {
    return { year: '', month: '', day: '' };
  }
  const [year, month, day] = dateString.split('-');
  return {
    year: String(Number(year) - 1911),
    month: String(Number(month)),
    day: String(Number(day)),
  };
}

export function ServiceApplicationForm({
  siteId,
  elderId,
  siteName,
  elder,
  pdfUrl,
}: {
  siteId: string;
  elderId: string;
  siteName: string;
  elder: ElderApplicationSeed;
  pdfUrl: string;
}) {
  const defaultDraft = useMemo(() => createDefaultServiceApplicationDraft(elder), [elder]);
  const localKey = useMemo(() => storageKey(siteId, elderId), [elderId, siteId]);
  const isClient = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false
  );
  const [draft, setDraft, clearDraft] = useStoredDraft(localKey, defaultDraft, mergeServiceApplicationDraft);

  function updateField<K extends keyof ServiceApplicationDraftState>(
    key: K,
    value: ServiceApplicationDraftState[K]
  ) {
    setDraft((current) => ({ ...current, [key]: value }));
  }

  function resetDraft() {
    if (!window.confirm('要清除這位長者目前裝置上的申請表草稿嗎？')) return;
    clearDraft();
  }

  const displayDraft = isClient ? draft : defaultDraft;
  const rocDate = formatRocDateParts(displayDraft.signatureDate);
  const signature = activeSignature(displayDraft);
  const signatureOutdated = Boolean(displayDraft.signatureDataUrl) && !signature;
  const canExportPdf = Boolean(signature && displayDraft.signatureName.trim());
  const auditFilename = `${elder.name}-服務申請表.pdf`;
  const siteShortName = getSiteShortName(siteId);
  const [blankMode, setBlankMode] = useState(false);

  function printBlankForm() {
    // 先同步換成空白版再開列印視窗。平板的 window.print() 不一定會暫停程式，
    // 所以印完不自動切回（由使用者按「返回填寫版」），避免空白表印到長者資料。
    flushSync(() => setBlankMode(true));
    window.scrollTo(0, 0);
    logServiceApplicationDownload({ siteId, elderId, elderName: elder.name, filename: auditFilename, action: 'print_blank_form' });
    window.print();
  }

  return (
    <div className="space-y-6 px-5 py-5 sm:px-6 print:space-y-0 print:p-0">
      {/* 只在這張表單掛載時生效：A4 滿版、不印網站頁首（其他列印頁仍靠頁首標示據點）。 */}
      <style>{'@page { size: A4; margin: 0; } @media print { header { display: none; } }'}</style>
      {blankMode ? (
        <div className="print:hidden flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <span>
            目前是<strong>空白表</strong>，只填了據點名稱。
          </span>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-slate-800 px-5 py-3 text-sm font-semibold text-white hover:bg-slate-900"
            >
              <Printer className="h-4 w-4" />
              再次列印
            </button>
            <button
              type="button"
              onClick={() => setBlankMode(false)}
              className="inline-flex min-h-12 items-center rounded-xl border border-gray-300 bg-white px-4 py-3 text-sm font-medium text-gray-700 hover:bg-gray-50"
            >
              返回填寫版
            </button>
          </div>
        </div>
      ) : null}
      <div hidden={blankMode} className="print:hidden rounded-xl border border-emerald-100 bg-emerald-50/70 px-4 py-3 text-sm text-emerald-900">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Save className="h-4 w-4" />
            這裡只保留 PDF 第 1、2 頁；簽名會套到第 2 頁家屬簽名欄位，方便平板簽名與列印。
          </div>
          <button
            type="button"
            onClick={resetDraft}
            className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-white px-3 py-2 text-xs font-medium text-emerald-700 hover:bg-emerald-100"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            清除本機草稿
          </button>
        </div>
      </div>

      <section hidden={blankMode} className="print:hidden grid gap-3 lg:grid-cols-3">
        <WorkflowCard
          step="1"
          title="確認長者主檔"
          description="姓名、生日、聯絡人會自動帶入；缺漏請先回長者名單補主檔。"
        />
        <WorkflowCard
          step="2"
          title="平板簽名"
          description="家屬可直接在平板簽名，資料只存在目前裝置的本機草稿。"
        />
        <WorkflowCard
          step="3"
          title="按下匯出 PDF"
          description="簽名完成後，直接匯出 PDF，印出或另存後夾進紙本病歷本。"
        />
      </section>

      <section hidden={blankMode} className="print:hidden rounded-2xl border border-sky-200 bg-sky-50/50 px-4 py-4 sm:px-5">
        <h2 className="mb-3 text-base font-semibold text-sky-900">{siteName} 服務申請表</h2>
        <div className="rounded-xl border border-sky-200 bg-white px-4 py-3 text-sm text-sky-900">
          現場建議流程：<strong>確認資料 → 家屬簽名 → 匯出 PDF</strong>
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={printBlankForm}
            className="inline-flex items-center gap-1 rounded-lg border border-sky-200 bg-white px-3 py-2 text-xs font-medium text-sky-700 hover:bg-sky-100"
          >
            <Printer className="h-3.5 w-3.5" />
            列印空白表
          </button>
          {siteId === SERVICE_APPLICATION_TEMPLATE_SITE_ID ? (
            <>
              <Link
                href={pdfUrl}
                target="_blank"
                onClick={() =>
                  logServiceApplicationDownload({
                    siteId,
                    elderId,
                    elderName: elder.name,
                    filename: auditFilename,
                    action: 'open_template_pdf',
                  })
                }
                className="inline-flex items-center gap-1 rounded-lg bg-sky-600 px-3 py-2 text-xs font-medium text-white hover:bg-sky-700"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                開啟第 1、2 頁 PDF
              </Link>
              <a
                href={pdfUrl}
                download
                onClick={() =>
                  logServiceApplicationDownload({
                    siteId,
                    elderId,
                    elderName: elder.name,
                    filename: auditFilename,
                    action: 'download_template_pdf',
                  })
                }
                className="inline-flex items-center gap-1 rounded-lg border border-sky-200 bg-white px-3 py-2 text-xs font-medium text-sky-700 hover:bg-sky-100"
              >
                下載 PDF
              </a>
            </>
          ) : null}
        </div>
      </section>

      <section hidden={blankMode} className="print:hidden rounded-2xl border border-violet-200 bg-violet-50/40 px-4 py-4 sm:px-5">
        <div className="mb-4">
          <h3 className="text-base font-semibold text-violet-900">第二頁家屬填寫區</h3>
          <p className="mt-1 text-sm text-violet-800">
            直接照著下面填就好，右下方 PDF 預覽會同步出現在第二頁對應空格。
          </p>
        </div>

        <div className="grid gap-4 xl:grid-cols-[1.2fr_1fr]">
          <div className="space-y-4">
            <div id="portrait-consent" className="rounded-xl border border-violet-200 bg-white p-4">
              <div className="mb-3 text-sm font-semibold text-gray-900">1. 同意事項</div>
              <div className="space-y-3">
                <CheckboxField
                  label="我已理解服務使用規範之內容，並願意配合"
                  checked={displayDraft.consentRules}
                  onChange={(checked) => updateField('consentRules', checked)}
                />
                <CheckboxField
                  label="我同意提供受服務者個人資料（含身分證字號、診斷證明、健保卡等）"
                  checked={displayDraft.consentEmergency}
                  onChange={(checked) => updateField('consentEmergency', checked)}
                />
                <CheckboxField
                  label="我同意活動參與之肖像及作品圖像授權，用於活動宣傳或成果發表"
                  checked={displayDraft.consentPhoto}
                  onChange={(checked) => updateField('consentPhoto', checked)}
                />
              </div>
            </div>

            <div className="rounded-xl border border-violet-200 bg-white p-4">
              <div className="mb-3 text-sm font-semibold text-gray-900">2. 基本資料</div>
              <div className="grid gap-3 md:grid-cols-2">
                <InputField label="個案姓名" value={elder.name} onChange={() => {}} disabled />
                <InputField
                  label="家屬姓名"
                  value={displayDraft.applicantName}
                  onChange={(value) => {
                    updateField('applicantName', value);
                    updateField('consentFamilyName', value);
                    if (!displayDraft.signatureDataUrl) updateField('signatureName', value);
                  }}
                />
                <InputField
                  label="個案身分證字號"
                  value={displayDraft.elderIdentityNumber}
                  onChange={(value) => updateField('elderIdentityNumber', value.toUpperCase())}
                  placeholder="例如 A123456789"
                />
                <InputField
                  label="家屬身分證字號"
                  value={displayDraft.familyIdentityNumber}
                  onChange={(value) => updateField('familyIdentityNumber', value.toUpperCase())}
                  placeholder="例如 B123456789"
                />
                <InputField
                  label="個案聯絡電話"
                  value={displayDraft.elderPhone}
                  onChange={(value) => updateField('elderPhone', value)}
                />
                <InputField
                  label="家屬聯絡電話"
                  value={displayDraft.familyPhone}
                  onChange={(value) => updateField('familyPhone', value)}
                />
              </div>
            </div>

            <div className="rounded-xl border border-violet-200 bg-white p-4">
              <div className="mb-3 text-sm font-semibold text-gray-900">3. 簽名日期</div>
              <div className="grid gap-3 md:grid-cols-2">
                <InputField
                  label="簽名人姓名"
                  value={displayDraft.signatureName}
                  onChange={(value) => updateField('signatureName', value)}
                />
                <InputField
                  label="簽名日期"
                  type="date"
                  value={displayDraft.signatureDate}
                  onChange={(value) => updateField('signatureDate', value)}
                />
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-violet-200 bg-white p-4">
            <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-gray-900">
              <Signature className="h-4 w-4" />
              家屬簽名
            </div>
            {/* 空白表模式整區隱藏，簽名板在隱藏時初始化會變成 0×0：返回時重新掛載。 */}
            {blankMode ? null : (
              <SignaturePad
                value={signature}
                resetKey={consentContent(displayDraft)}
                // 簽名綁在簽的人當下看到的內容：另一頁剛改、畫面還沒更新就放開筆，這個簽名不會印出。
                onChange={(value) =>
                  setDraft((current) => ({ ...current, signatureDataUrl: value, signedContent: value ? consentContent(displayDraft) : '' }))
                }
              />
            )}
            {signatureOutdated ? (
              <div role="status" className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                同意事項或簽名人在簽名後改過，原簽名不會印出。請重新簽名（改回原內容會恢復）。
              </div>
            ) : null}
            {signature ? (
              <div className="mt-3 flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
                <CheckCircle2 className="h-4 w-4" />
                已完成簽名，可匯出 PDF。
              </div>
            ) : null}
          </div>
        </div>
      </section>

      <section hidden={blankMode} className="print:hidden sticky bottom-3 z-20 rounded-2xl border border-slate-200 bg-white/95 px-4 py-4 shadow-lg backdrop-blur">
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div>
            <div className="text-sm font-semibold text-gray-900">完成後請直接匯出 PDF</div>
            <p className="mt-1 text-xs text-gray-500">系統會將目前畫面上的簽名與日期一起帶入列印內容。</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={resetDraft}
              className="inline-flex min-h-12 items-center gap-2 rounded-xl border border-gray-300 bg-white px-4 py-3 text-sm font-medium text-gray-700 hover:bg-gray-50"
            >
              <RotateCcw className="h-4 w-4" />
              清除重填
            </button>
            <PrintButton
              label={canExportPdf ? '完成簽名，匯出 PDF' : '請先完成簽名'}
              disabled={!canExportPdf}
              audit={{
                siteId,
                filename: auditFilename,
                targetType: 'elder.service_application_signed_pdf',
                targetId: elderId,
                metadata: { elderName: elder.name, action: 'print_signed_pdf' },
              }}
              className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-slate-800 px-5 py-3 text-sm font-semibold text-white hover:bg-slate-900 disabled:cursor-not-allowed disabled:bg-slate-300 print:hidden"
            />
          </div>
        </div>
      </section>

      <section className="space-y-6 print:space-y-0">
        <PdfPagePreview imageUrl={SERVICE_APPLICATION_PAGE_IMAGES[0]} alt="服務申請表第一頁" siteShortName={siteShortName} />
        {blankMode ? (
          <PdfPagePreview imageUrl={SERVICE_APPLICATION_PAGE_IMAGES[1]} alt="服務申請表第二頁" siteShortName={siteShortName} />
        ) : (
          <PdfPagePreview
            imageUrl={SERVICE_APPLICATION_PAGE_IMAGES[1]}
            alt="服務申請表第二頁"
            siteShortName={siteShortName}
            elderName={elder.name}
            familyName={displayDraft.applicantName}
            elderIdentityNumber={displayDraft.elderIdentityNumber}
            familyIdentityNumber={displayDraft.familyIdentityNumber}
            elderPhone={displayDraft.elderPhone}
            familyPhone={displayDraft.familyPhone}
            consentRules={displayDraft.consentRules}
            consentEmergency={displayDraft.consentEmergency}
            consentPhoto={displayDraft.consentPhoto}
            consentSelfName={displayDraft.consentSelfName}
            consentFamilyName={displayDraft.consentFamilyName}
            signatureDataUrl={signature}
            signatureName={displayDraft.signatureName}
            rocDate={rocDate}
          />
        )}
      </section>
    </div>
  );
}

function WorkflowCard({
  step,
  title,
  description,
}: {
  step: string;
  title: string;
  description: string;
}) {
  return (
    <div className="rounded-2xl border border-emerald-200 bg-white p-4 shadow-sm">
      <div className="mb-2 inline-flex h-8 w-8 items-center justify-center rounded-full bg-emerald-500 text-sm font-bold text-white">
        {step}
      </div>
      <div className="text-sm font-semibold text-gray-900">{title}</div>
      <p className="mt-1 text-xs leading-5 text-gray-500">{description}</p>
    </div>
  );
}

function InputField({
  label,
  value,
  onChange,
  placeholder,
  type = 'text',
  disabled = false,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  type?: string;
  disabled?: boolean;
}) {
  return (
    <label className="block">
      <span className="mb-1 block text-xs font-medium text-gray-500">{label}</span>
      <input
        type={type}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        disabled={disabled}
        className="min-h-11 w-full rounded-xl border border-gray-300 px-3 py-2 text-sm disabled:bg-gray-100 disabled:text-gray-500"
      />
    </label>
  );
}

function CheckboxField({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className="flex items-start gap-3 rounded-xl border border-gray-200 px-3 py-3 text-sm text-gray-700">
      <input
        type="checkbox"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        className="mt-1 h-4 w-4 rounded border-gray-300 text-violet-600"
      />
      {label}
    </label>
  );
}

function PdfPagePreview({
  imageUrl,
  alt,
  elderName,
  familyName,
  elderIdentityNumber,
  familyIdentityNumber,
  elderPhone,
  familyPhone,
  consentRules,
  consentEmergency,
  consentPhoto,
  consentSelfName,
  consentFamilyName,
  signatureDataUrl,
  signatureName,
  rocDate,
  siteShortName,
}: {
  imageUrl: string;
  alt: string;
  siteShortName: string;
  elderName?: string;
  familyName?: string;
  elderIdentityNumber?: string;
  familyIdentityNumber?: string;
  elderPhone?: string;
  familyPhone?: string;
  consentRules?: boolean;
  consentEmergency?: boolean;
  consentPhoto?: boolean;
  consentSelfName?: string;
  consentFamilyName?: string;
  signatureDataUrl?: string;
  signatureName?: string;
  rocDate?: { year: string; month: string; day: string };
}) {
  const isSecondPage = imageUrl === SERVICE_APPLICATION_PAGE_IMAGES[1];

  return (
    <div className="mx-auto max-w-[900px] overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm print:w-[min(100%,calc(100vh/1.415))] print:max-w-none print:break-after-page print:rounded-none print:border-0 print:shadow-none print:last:break-after-auto">
      <div className="@container relative aspect-[1/1.414] w-full bg-white">
        <NextImage src={imageUrl} alt={alt} fill className="object-contain" priority />
        <SiteNameOverlay name={siteShortName} slots={SERVICE_APPLICATION_SITE_NAME_SLOTS[isSecondPage ? 1 : 0]} />
        {isSecondPage ? (
          <>
            <CheckboxOverlay checked={consentRules} top={SERVICE_APPLICATION_OVERLAY.consentRules.top} left={SERVICE_APPLICATION_OVERLAY.consentRules.left} />
            <CheckboxOverlay checked={consentEmergency} top={SERVICE_APPLICATION_OVERLAY.consentEmergency.top} left={SERVICE_APPLICATION_OVERLAY.consentEmergency.left} />
            <CheckboxOverlay checked={consentPhoto} top={SERVICE_APPLICATION_OVERLAY.consentPhoto.top} left={SERVICE_APPLICATION_OVERLAY.consentPhoto.left} />
            <TextOverlay text={consentSelfName} top={SERVICE_APPLICATION_OVERLAY.consentSelfName.top} left={SERVICE_APPLICATION_OVERLAY.consentSelfName.left} width={SERVICE_APPLICATION_OVERLAY.consentSelfName.width} />
            <TextOverlay text={elderName} top={SERVICE_APPLICATION_OVERLAY.elderName.top} left={SERVICE_APPLICATION_OVERLAY.elderName.left} width={SERVICE_APPLICATION_OVERLAY.elderName.width} />
            <TextOverlay text={familyName} top={SERVICE_APPLICATION_OVERLAY.familyName.top} left={SERVICE_APPLICATION_OVERLAY.familyName.left} width={SERVICE_APPLICATION_OVERLAY.familyName.width} />
            <TextOverlay text={elderIdentityNumber} top={SERVICE_APPLICATION_OVERLAY.elderIdentityNumber.top} left={SERVICE_APPLICATION_OVERLAY.elderIdentityNumber.left} width={SERVICE_APPLICATION_OVERLAY.elderIdentityNumber.width} />
            <TextOverlay text={familyIdentityNumber} top={SERVICE_APPLICATION_OVERLAY.familyIdentityNumber.top} left={SERVICE_APPLICATION_OVERLAY.familyIdentityNumber.left} width={SERVICE_APPLICATION_OVERLAY.familyIdentityNumber.width} />
            <TextOverlay text={elderPhone} top={SERVICE_APPLICATION_OVERLAY.elderPhone.top} left={SERVICE_APPLICATION_OVERLAY.elderPhone.left} width={SERVICE_APPLICATION_OVERLAY.elderPhone.width} />
            <TextOverlay text={familyPhone} top={SERVICE_APPLICATION_OVERLAY.familyPhone.top} left={SERVICE_APPLICATION_OVERLAY.familyPhone.left} width={SERVICE_APPLICATION_OVERLAY.familyPhone.width} />
            {signatureDataUrl ? (
              <div className="absolute" style={overlayStyle(SERVICE_APPLICATION_OVERLAY.familySignature)}>
                <NextImage src={signatureDataUrl} alt="家屬簽名" fill className="object-contain" unoptimized />
              </div>
            ) : null}
            <TextOverlay text={signatureName || consentFamilyName} {...SERVICE_APPLICATION_OVERLAY.consentFamilyName} />
            <TextOverlay text={rocDate?.year} {...SERVICE_APPLICATION_OVERLAY.dateYear} center />
            <TextOverlay text={rocDate?.month} {...SERVICE_APPLICATION_OVERLAY.dateMonth} center />
            <TextOverlay text={rocDate?.day} {...SERVICE_APPLICATION_OVERLAY.dateDay} center />
          </>
        ) : null}
      </div>
    </div>
  );
}

// 白底用 SVG fill 畫：列印時沒勾「背景圖形」也會印出來，原本的「羅東」才蓋得住。
// 名稱比欄位寬時（三個字）用 textLength 壓窄，不超出底線。
function SiteNameOverlay({ name, slots }: { name: string; slots: readonly SiteNameSlot[] }) {
  const { width, height } = SERVICE_APPLICATION_PAGE_SIZE;
  return (
    <svg className="absolute inset-0 h-full w-full" viewBox={`0 0 ${width} ${height}`}>
      {slots.map((slot) => (
        <g key={slot.baseline}>
          {slot.cover ? <rect {...slot.cover} fill="#fff" /> : null}
          <text
            x={slot.x + slot.width / 2}
            y={slot.baseline}
            textAnchor="middle"
            textLength={Math.min(name.length * slot.fontSize, slot.width)}
            lengthAdjust="spacingAndGlyphs"
            fontSize={slot.fontSize}
            fontWeight={slot.bold ? 'bold' : undefined}
            fontFamily="BiauKai, BiauKaiTC, DFKai-SB, 'Kaiti TC', STKaiti, serif"
            fill="#000"
          >
            {name}
          </text>
        </g>
      ))}
    </svg>
  );
}

function percent(value: number) {
  return `${value}%`;
}

function overlayStyle({
  top,
  left,
  width,
  height,
}: {
  top: number;
  left: number;
  width?: number;
  height?: number;
}) {
  return {
    top: percent(top),
    left: percent(left),
    ...(width === undefined ? {} : { width: percent(width) }),
    ...(height === undefined ? {} : { height: percent(height) }),
  };
}

function CheckboxOverlay({ checked, top, left }: { checked?: boolean; top: number; left: number }) {
  if (!checked) return null;
  return (
    <div
      className="absolute text-[3cqw] font-bold leading-none text-black"
      style={{ ...overlayStyle({ top, left }), transform: 'translate(-50%, -50%)' }}
    >
      ✓
    </div>
  );
}

function TextOverlay({ text, top, left, width, center }: { text?: string; top: number; left: number; width: number; center?: boolean }) {
  if (!text) return null;
  return (
    <div
      className={`absolute truncate text-[1.9cqw] font-medium leading-none text-black ${center ? 'text-center' : ''}`}
      style={{
        ...overlayStyle({ top, left, width }),
        transform: 'translateY(-100%)',
      }}
    >
      {text}
    </div>
  );
}
