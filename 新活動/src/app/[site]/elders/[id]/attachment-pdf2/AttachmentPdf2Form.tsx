'use client';

import NextImage from 'next/image';
import Link from 'next/link';
import { useMemo, useSyncExternalStore } from 'react';
import { ExternalLink, FileSignature, Save } from 'lucide-react';
import { PrintButton } from '@/components/PrintButton';
import { SignaturePad } from '@/components/SignaturePad';
import { useStoredDraft } from '@/components/useStoredDraft';
import {
  activeAttachmentSignature,
  attachmentSigner,
  ATTACHMENT_PDF2_OVERLAY,
  ATTACHMENT_PDF2_PAGE_IMAGES,
  ATTACHMENT_PDF2_PDF_URL,
  type AttachmentPdf2DraftState,
  createDefaultAttachmentPdf2Draft,
  mergeAttachmentPdf2Draft,
} from '@/lib/attachment-pdf2';

function storageKey(siteId: string, elderId: string) {
  return `attachment-pdf2:${siteId}:${elderId}`;
}

function formatRocDateText(dateString: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateString)) return '';
  const [year, month, day] = dateString.split('-');
  return `${Number(year) - 1911}/${month}/${day}`;
}

async function logDocumentDownload({
  siteId,
  elderId,
  elderName,
  filename,
  action,
  documentType,
}: {
  siteId: string;
  elderId: string;
  elderName: string;
  filename: string;
  action: string;
  documentType: string;
}) {
  try {
    await fetch('/api/audit/file-download', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        siteId,
        filename,
        targetType: 'elder.attachment_pdf2_pdf',
        targetId: elderId,
        metadata: { elderName, action, documentType },
      }),
      keepalive: true,
    });
  } catch {
    // 不阻擋現場開啟/下載/列印流程。
  }
}

export function AttachmentPdf2Form({
  siteId,
  elderId,
  elderName,
  defaultSignerName,
  defaultSignerRelation,
}: {
  siteId: string;
  elderId: string;
  elderName: string;
  defaultSignerName: string;
  defaultSignerRelation: string;
}) {
  const defaultDraft = useMemo(
    () =>
      createDefaultAttachmentPdf2Draft({
        signerName: defaultSignerName,
        signerRelation: defaultSignerRelation,
      }),
    [defaultSignerName, defaultSignerRelation]
  );
  const localKey = useMemo(() => storageKey(siteId, elderId), [elderId, siteId]);
  const isClient = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false
  );
  const [draft, setDraft, clearDraft] = useStoredDraft(localKey, defaultDraft, mergeAttachmentPdf2Draft);

  function updateField<K extends keyof AttachmentPdf2DraftState>(key: K, value: AttachmentPdf2DraftState[K]) {
    setDraft((current) => ({ ...current, [key]: value }));
  }

  function resetDraft() {
    if (!window.confirm('要清除這位長者目前裝置上的同意書草稿嗎？')) return;
    clearDraft();
  }

  const displayDraft = isClient ? draft : defaultDraft;
  const rocDateText = formatRocDateText(displayDraft.signatureDate);
  const signature = activeAttachmentSignature(displayDraft);
  const canExportPdf = Boolean(signature);
  const auditFilename = `${elderName}-服務使用說明暨同意書.pdf`;

  return (
    <div className="space-y-6 px-5 py-5 sm:px-6 print:space-y-0 print:p-0">
      {/* 只在這張表單掛載時生效：A4 滿版、不印網站頁首（其他列印頁仍靠頁首標示據點）。 */}
      <style>{'@page { size: A4; margin: 0; } @media print { header { display: none; } }'}</style>
      <div className="print:hidden rounded-xl border border-emerald-100 bg-emerald-50/70 px-4 py-3 text-sm text-emerald-900">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Save className="h-4 w-4" />
            同意書第二頁會直接套入簽名與日期，完成後可立刻列印或另存 PDF。
          </div>
          <button
            type="button"
            onClick={resetDraft}
            className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-white px-3 py-2 text-xs font-medium text-emerald-700 hover:bg-emerald-100"
          >
            清除本機草稿
          </button>
        </div>
      </div>

      <section className="print:hidden grid gap-3 lg:grid-cols-3">
        <WorkflowCard step="1" title="閱讀服務說明" description="第一頁保留原始內容，方便現場與家屬一起確認服務條件。" />
        <WorkflowCard step="2" title="平板簽名" description="家屬可直接在平板完成簽名，不必回到紙本流程。" />
        <WorkflowCard step="3" title="匯出 PDF" description="簽名完成後，立即列印或另存 PDF 夾附留存。" />
      </section>

      <section className="print:hidden rounded-2xl border border-sky-200 bg-sky-50/50 px-4 py-4 sm:px-5">
        <h2 className="mb-3 text-base font-semibold text-sky-900">服務使用說明暨同意書</h2>
        <div className="mb-3 rounded-xl border border-sky-200 bg-white px-4 py-3 text-sm text-sky-900">
          現場建議流程：<strong>確認服務條件 → 家屬簽名 → 匯出 PDF</strong>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            href={ATTACHMENT_PDF2_PDF_URL}
            target="_blank"
            onClick={() =>
              logDocumentDownload({
                siteId,
                elderId,
                elderName,
                filename: auditFilename,
                action: 'open_template_pdf',
                documentType: 'attachmentPdf2',
              })
            }
            className="inline-flex items-center gap-1 rounded-lg bg-sky-600 px-3 py-2 text-xs font-medium text-white hover:bg-sky-700"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            開啟原始 PDF
          </Link>
          <a
            href={ATTACHMENT_PDF2_PDF_URL}
            download
            onClick={() =>
              logDocumentDownload({
                siteId,
                elderId,
                elderName,
                filename: auditFilename,
                action: 'download_template_pdf',
                documentType: 'attachmentPdf2',
              })
            }
            className="inline-flex items-center gap-1 rounded-lg border border-sky-200 bg-white px-3 py-2 text-xs font-medium text-sky-700 hover:bg-sky-100"
          >
            下載 PDF
          </a>
        </div>
      </section>

      <section className="print:hidden rounded-2xl border border-violet-200 bg-violet-50/40 px-4 py-4 sm:px-5">
        <div className="mb-4">
          <h3 className="text-base font-semibold text-violet-900">同意書簽名區</h3>
          <p className="mt-1 text-sm text-violet-800">右下方預覽會同步顯示第二頁簽名與日期。</p>
        </div>

        <div className="grid gap-4 xl:grid-cols-[1.15fr_1fr]">
          <div className="space-y-4">
            <div className="rounded-xl border border-violet-200 bg-white p-4">
              <div className="mb-3 text-sm font-semibold text-gray-900">1. 簽署資訊</div>
              <div className="grid gap-3 md:grid-cols-2">
                <InputField
                  label="簽名人姓名"
                  value={displayDraft.signerName}
                  onChange={(value) => updateField('signerName', value)}
                />
                <InputField
                  label="與個案關係"
                  value={displayDraft.signerRelation}
                  onChange={(value) => updateField('signerRelation', value)}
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
              <FileSignature className="h-4 w-4" />
              個案或家屬簽名
            </div>
            <SignaturePad
              value={signature}
              resetKey={attachmentSigner(displayDraft)}
              // 記簽的人當下看到的簽署人：另一頁剛改、畫面還沒更新就放開筆，這個簽名不會匯出。
              onChange={(value) =>
                setDraft((current) => ({ ...current, signatureDataUrl: value, signedBy: value ? attachmentSigner(displayDraft) : '' }))
              }
            />
            {displayDraft.signatureDataUrl && !signature ? (
              <div role="status" className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                簽名人或關係在簽名後改過，原簽名不會匯出。請重新簽名（改回原內容會恢復）。
              </div>
            ) : null}
          </div>
        </div>
      </section>

      <section className="print:hidden sticky bottom-3 z-20 rounded-2xl border border-slate-200 bg-white/95 px-4 py-4 shadow-lg backdrop-blur">
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div>
            <div className="text-sm font-semibold text-gray-900">完成後請直接匯出 PDF</div>
            <p className="mt-1 text-xs text-gray-500">系統會將目前畫面上的簽名與日期一起帶入列印內容。</p>
          </div>
          <PrintButton
            label={canExportPdf ? '完成簽名，匯出 PDF' : '請先完成簽名'}
            disabled={!canExportPdf}
            audit={{
              siteId,
              filename: auditFilename,
              targetType: 'elder.attachment_pdf2_signed_pdf',
              targetId: elderId,
              metadata: {
                elderName,
                action: 'print_signed_pdf',
                documentType: 'attachmentPdf2',
                signedAt: displayDraft.signatureDate,
                signerName: displayDraft.signerName,
                signerRelation: displayDraft.signerRelation,
              },
            }}
            className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-slate-800 px-5 py-3 text-sm font-semibold text-white hover:bg-slate-900 disabled:cursor-not-allowed disabled:bg-slate-300 print:hidden"
          />
        </div>
      </section>

      <section className="space-y-6 print:space-y-0">
        <AttachmentPdf2Preview
          signatureDataUrl={signature}
          signedDate={rocDateText}
        />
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
  type = 'text',
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  type?: string;
}) {
  return (
    <label className="block">
      <span className="mb-1 block text-xs font-medium text-gray-500">{label}</span>
      <input
        type={type}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="min-h-11 w-full rounded-xl border border-gray-300 px-3 py-2 text-sm"
      />
    </label>
  );
}

function AttachmentPdf2Preview({
  signatureDataUrl,
  signedDate,
}: {
  signatureDataUrl: string;
  signedDate: string;
}) {
  return (
    <>
      <PdfPagePreview imageUrl={ATTACHMENT_PDF2_PAGE_IMAGES[0]} alt="服務使用說明暨同意書第一頁" />
      <PdfPagePreview
        imageUrl={ATTACHMENT_PDF2_PAGE_IMAGES[1]}
        alt="服務使用說明暨同意書第二頁"
        signatureDataUrl={signatureDataUrl}
        signedDate={signedDate}
      />
    </>
  );
}

function PdfPagePreview({
  imageUrl,
  alt,
  signatureDataUrl,
  signedDate,
}: {
  imageUrl: string;
  alt: string;
  signatureDataUrl?: string;
  signedDate?: string;
}) {
  const isSecondPage = imageUrl === ATTACHMENT_PDF2_PAGE_IMAGES[1];

  return (
    <div className="mx-auto max-w-[900px] overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm print:w-[min(100%,calc(100vh/1.415))] print:max-w-none print:break-after-page print:rounded-none print:border-0 print:shadow-none print:last:break-after-auto">
      <div className="@container relative aspect-[1/1.414] w-full bg-white">
        <NextImage src={imageUrl} alt={alt} fill className="object-contain" priority />
        {isSecondPage ? (
          <>
            {signatureDataUrl ? (
              <div className="absolute" style={overlayStyle(ATTACHMENT_PDF2_OVERLAY.signature)}>
                <NextImage src={signatureDataUrl} alt="個案或家屬簽名" fill className="object-contain" unoptimized />
              </div>
            ) : null}
            {signedDate ? (
              <TextOverlay
                text={signedDate}
                top={ATTACHMENT_PDF2_OVERLAY.signedDate.top}
                left={ATTACHMENT_PDF2_OVERLAY.signedDate.left}
                width={ATTACHMENT_PDF2_OVERLAY.signedDate.width}
              />
            ) : null}
          </>
        ) : null}
      </div>
    </div>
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

function TextOverlay({ text, top, left, width }: { text?: string; top: number; left: number; width: number }) {
  if (!text) return null;
  return (
    <div
      className="absolute truncate text-[1.9cqw] font-medium leading-none text-black"
      style={{
        ...overlayStyle({ top, left, width }),
        transform: 'translateY(-100%)',
      }}
    >
      {text}
    </div>
  );
}
