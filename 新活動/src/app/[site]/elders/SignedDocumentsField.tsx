'use client';

import Image from 'next/image';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { useActionState, useMemo, useState } from 'react';
import { AlertTriangle, CalendarClock, CheckCircle2, FileSignature, ImageIcon, Trash2, Upload } from 'lucide-react';
import { SubmitButton } from '@/components/SubmitButton';
import { compressImageToDataUrl } from '@/lib/client-image';
import {
  PORTRAIT_CONSENT_DOCUMENT_TYPE,
  SIGNED_DOCUMENT_DEFINITIONS,
  buildSignedDocumentHref,
  getSignedDocumentDefinition,
  hasSignedDocumentSummaryForYear,
  latestSignedDocumentRecord,
  type SignedDocumentSummary,
  type SignedDocumentType,
  type SignedDocumentRecord,
} from '@/lib/elder-signed-documents';
import { initialSignedDocumentUploadState, type SignedDocumentUploadState } from './signed-document-upload-state';
import { todayTW } from '@/lib/utils';

export function SignedDocumentsField({
  siteId,
  elderId,
  initialSignedDocumentRecords = [],
  signedDocumentSummaries,
  uploadAction,
}: {
  siteId: string;
  elderId?: string;
  /** 只含畫面要展示的最新幾筆；不可拿來判斷年度狀態。 */
  initialSignedDocumentRecords?: SignedDocumentRecord[];
  /** 該長者全部紀錄的型別與簽署日，年度「已補登」以它為準；未提供時退回用展示清單。 */
  signedDocumentSummaries?: SignedDocumentSummary[];
  uploadAction?: (
    state: SignedDocumentUploadState,
    formData: FormData
  ) => Promise<SignedDocumentUploadState>;
}) {
  const currentYear = Number(todayTW().slice(0, 4));
  const statusSource = signedDocumentSummaries ?? initialSignedDocumentRecords;
  const recordsByType = useMemo(() => {
    const map = new Map<SignedDocumentType, SignedDocumentRecord[]>();
    for (const definition of SIGNED_DOCUMENT_DEFINITIONS) {
      map.set(definition.type, []);
    }
    for (const record of initialSignedDocumentRecords) {
      const currentRecords = map.get(record.documentType) || [];
      currentRecords.push(record);
      map.set(record.documentType, currentRecords);
    }
    return map;
  }, [initialSignedDocumentRecords]);

  return (
    <div className="grid gap-3 md:grid-cols-2">
      {SIGNED_DOCUMENT_DEFINITIONS.map((definition) => {
        const records = recordsByType.get(definition.type) || [];
        const latestUploadedRecord = latestSignedDocumentRecord(records, definition.type);
        const hasCurrentYearRecord = definition.yearlyRenewal
          ? hasSignedDocumentSummaryForYear(statusSource, definition.type, currentYear)
          : statusSource.some((summary) => summary.documentType === definition.type);
        const href = buildSignedDocumentHref(definition.type, siteId, elderId);

        return (
          <SignedDocumentCard
            key={definition.type}
            title={definition.title}
            description={definition.description}
            href={href}
            icon={
              definition.type === PORTRAIT_CONSENT_DOCUMENT_TYPE ? (
                <ImageIcon className="h-4 w-4" />
              ) : (
                <FileSignature className="h-4 w-4" />
              )
            }
            actionLabel={definition.actionLabel}
          >
            {elderId && definition.allowPhotoUpload ? (
              <SignedDocumentUploadPanel
                documentType={definition.type}
                title={definition.title}
                currentYear={currentYear}
                yearlyRenewal={Boolean(definition.yearlyRenewal)}
                hasCurrentYearRecord={hasCurrentYearRecord}
                latestUploadedRecord={latestUploadedRecord}
                records={records}
                uploadAction={uploadAction}
              />
            ) : null}
          </SignedDocumentCard>
        );
      })}
    </div>
  );
}

function SignedDocumentUploadPanel({
  documentType,
  title,
  currentYear,
  yearlyRenewal,
  hasCurrentYearRecord,
  latestUploadedRecord,
  records,
  uploadAction,
}: {
  documentType: SignedDocumentType;
  title: string;
  currentYear: number;
  yearlyRenewal: boolean;
  hasCurrentYearRecord: boolean;
  latestUploadedRecord: SignedDocumentRecord | null;
  records: SignedDocumentRecord[];
  uploadAction?: (
    state: SignedDocumentUploadState,
    formData: FormData
  ) => Promise<SignedDocumentUploadState>;
}) {
  const definition = getSignedDocumentDefinition(documentType);

  return (
    <div className="mt-4 space-y-3 rounded-xl border border-emerald-200 bg-white p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-sm font-semibold text-gray-900">
            <CalendarClock className="h-4 w-4 text-emerald-700" />
            {yearlyRenewal ? '年度重簽狀態' : '文件留存狀態'}
          </div>
          <p className="mt-1 text-xs text-gray-500">
            {yearlyRenewal
              ? '若為舊案，今年已簽好的紙本可直接拍照補登。'
              : '若現場已先簽紙本，可直接拍照補登留存。'}
          </p>
        </div>
        {hasCurrentYearRecord ? (
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">
            <CheckCircle2 className="h-3.5 w-3.5" />
            {yearlyRenewal ? `${currentYear} 年已補登` : '已留存'}
          </span>
        ) : (
          <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-700">
            <AlertTriangle className="h-3.5 w-3.5" />
            {yearlyRenewal ? `${currentYear} 年待補登` : '尚未留存'}
          </span>
        )}
      </div>

      {latestUploadedRecord ? (
        <div className="rounded-lg border border-gray-200 bg-gray-50 px-3 py-3 text-sm text-gray-700">
          最近一次補登：{latestUploadedRecord.signedAt}
          {latestUploadedRecord.note ? `｜${latestUploadedRecord.note}` : ''}
        </div>
      ) : null}

      {uploadAction ? (
        <SignedDocumentUploadForm
          key={latestUploadedRecord?.id || `${documentType}-${records.length}`}
          documentType={documentType}
          title={title}
          yearlyRenewal={yearlyRenewal}
          actionLabel={definition?.actionLabel}
          uploadAction={uploadAction}
        />
      ) : null}

      {records.length > 0 ? (
        <div className="space-y-3 border-t border-gray-200 pt-3">
          <div className="text-sm font-semibold text-gray-900">歷次補登</div>
          <div className="space-y-3">
            {records.slice(0, 3).map((record) => (
              <div key={record.id} className="rounded-xl border border-gray-200 bg-gray-50 p-3">
                <div className="mb-2 text-sm text-gray-700">
                  簽署日期：{record.signedAt}
                  {record.note ? `｜${record.note}` : ''}
                </div>
                <div className="grid gap-2 sm:grid-cols-2">
                  {record.photos.map((photo, index) => (
                    <Image
                      key={`${record.id}-${index}`}
                      src={photo}
                      alt={`${title} ${record.signedAt} 第 ${index + 1} 張`}
                      width={320}
                      height={240}
                      className="h-32 w-full rounded-lg object-cover bg-white"
                      unoptimized
                    />
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}

function SignedDocumentUploadForm({
  documentType,
  title,
  yearlyRenewal,
  actionLabel,
  uploadAction,
}: {
  documentType: SignedDocumentType;
  title: string;
  yearlyRenewal: boolean;
  actionLabel?: string;
  uploadAction: (
    state: SignedDocumentUploadState,
    formData: FormData
  ) => Promise<SignedDocumentUploadState>;
}) {
  const [uploadState, formAction] = useActionState(uploadAction, initialSignedDocumentUploadState);
  const [legacyPhotos, setLegacyPhotos] = useState<string[]>([]);
  const [isProcessingPhotos, setIsProcessingPhotos] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);

  async function handleLegacyFiles(event: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files || []);
    if (files.length === 0) return;

    setIsProcessingPhotos(true);
    setPhotoError(null);
    try {
      const nextEntries: string[] = [];
      for (const file of files.slice(0, 2)) {
        nextEntries.push(
          await compressImageToDataUrl(file, {
            maxEdge: 1200,
            quality: 0.72,
          })
        );
      }
      setLegacyPhotos((current) => [...current, ...nextEntries].slice(0, 2));
    } catch {
      setPhotoError('簽名文件處理失敗，請重新拍照或改用較清楚的照片。');
    } finally {
      setIsProcessingPhotos(false);
      event.target.value = '';
    }
  }

  return (
    <form action={formAction} className="space-y-3">
      <input type="hidden" name="signedDocumentType" value={documentType} />
      {legacyPhotos.map((photo, index) => (
        <input key={`${photo.slice(0, 24)}-${index}`} type="hidden" name="signedDocumentPhoto" value={photo} />
      ))}

      <div className="grid gap-3 md:grid-cols-[auto_1fr] md:items-end">
        <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700">
          <Upload className="h-4 w-4" />
          {isProcessingPhotos ? '處理照片中…' : '選擇簽名照片'}
          <input
            type="file"
            accept="image/*"
            capture="environment"
            multiple
            onChange={handleLegacyFiles}
            className="hidden"
            disabled={isProcessingPhotos || legacyPhotos.length >= 2}
          />
        </label>
        <p className="text-xs text-emerald-700">
          最多 2 張，建議一頁拍一張；系統會自動壓縮後儲存。
          {actionLabel ? ` ${title} 也可直接從上方開啟簽名版。` : ''}
        </p>
      </div>

      <div className="grid gap-3 md:grid-cols-2">
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-gray-500">簽署日期</span>
          <input
            type="date"
            name="signedDocumentSignedAt"
            defaultValue={todayTW()}
            className="min-h-11 w-full rounded-xl border border-gray-300 px-3 py-2 text-sm"
            required
          />
        </label>
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-gray-500">備註（選填）</span>
          <input
            type="text"
            name="signedDocumentNote"
            placeholder={yearlyRenewal ? '例如 115 年度重簽' : '例如 已簽紙本補登'}
            className="min-h-11 w-full rounded-xl border border-gray-300 px-3 py-2 text-sm"
          />
        </label>
      </div>

      {photoError ? (
        <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          {photoError}
        </div>
      ) : null}

      {uploadState.message ? (
        <div
          className={`rounded-lg border px-3 py-2 text-sm ${
            uploadState.status === 'error'
              ? 'border-red-200 bg-red-50 text-red-700'
              : 'border-emerald-200 bg-emerald-50 text-emerald-700'
          }`}
        >
          {uploadState.message}
        </div>
      ) : null}

      {legacyPhotos.length > 0 ? (
        <div className="grid gap-3 sm:grid-cols-2">
          {legacyPhotos.map((photo, index) => (
            <div key={`${photo.slice(0, 24)}-${index}`} className="overflow-hidden rounded-xl border border-gray-200 bg-white">
              <Image
                src={photo}
                alt={`${title} 照片 ${index + 1}`}
                width={420}
                height={300}
                className="h-40 w-full object-cover bg-gray-100"
                unoptimized
              />
              <div className="flex items-center justify-between px-3 py-2">
                <span className="text-xs text-gray-500">第 {index + 1} 張</span>
                <button
                  type="button"
                  onClick={() => setLegacyPhotos((current) => current.filter((_, itemIndex) => itemIndex !== index))}
                  className="rounded p-1 text-red-500 hover:bg-red-50"
                  aria-label={`刪除第 ${index + 1} 張 ${title} 照片`}
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="rounded-lg border border-dashed border-emerald-200 bg-emerald-50/50 px-4 py-5 text-center text-sm text-emerald-700">
          尚未選擇 {title} 照片
        </div>
      )}

      <SubmitButton
        pendingText="上傳中…"
        className="w-full rounded-xl bg-slate-800 py-3 text-sm font-semibold text-white hover:bg-slate-900 disabled:opacity-60"
        disabled={legacyPhotos.length === 0}
      >
        上傳舊案已簽文件
      </SubmitButton>
    </form>
  );
}

function SignedDocumentCard({
  title,
  description,
  href,
  icon,
  actionLabel,
  children,
}: {
  title: string;
  description: string;
  href: string | null;
  icon: ReactNode;
  actionLabel?: string;
  children?: ReactNode;
}) {
  return (
    <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-4">
      <div className="mb-2 flex items-center gap-2 text-sm font-semibold text-emerald-900">
        {icon}
        {title}
      </div>
      <p className="text-sm text-emerald-800">{description}</p>
      <div className="mt-3">
        {href && actionLabel ? (
          <Link
            href={href}
            className="inline-flex rounded-lg border border-emerald-200 bg-white px-3 py-2 text-xs font-medium text-emerald-700 hover:bg-emerald-100"
          >
            {actionLabel}
          </Link>
        ) : children ? (
          <span className="inline-flex rounded-lg border border-emerald-200 bg-white px-3 py-2 text-xs font-medium text-emerald-700">
            可直接拍照補登
          </span>
        ) : (
          <span className="inline-flex rounded-lg border border-emerald-200 bg-white px-3 py-2 text-xs font-medium text-emerald-700">
            建立長者後可開啟
          </span>
        )}
      </div>
      {children}
    </div>
  );
}
