'use client';

import NextImage from 'next/image';
import Link from 'next/link';
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { ExternalLink, RotateCcw, Save, Signature, Trash2 } from 'lucide-react';
import {
  type ElderApplicationSeed,
  type ServiceApplicationDraftState,
  createDefaultServiceApplicationDraft,
  mergeServiceApplicationDraft,
  SERVICE_APPLICATION_OVERLAY,
  SERVICE_APPLICATION_PAGE_IMAGES,
} from '@/lib/service-application';

function storageKey(siteId: string, elderId: string) {
  return `service-application:${siteId}:${elderId}`;
}

function readStoredDraft(localKey: string, fallback: ServiceApplicationDraftState) {
  if (typeof window === 'undefined') return fallback;

  const raw = window.localStorage.getItem(localKey);
  if (!raw) return fallback;

  try {
    return mergeServiceApplicationDraft(fallback, JSON.parse(raw));
  } catch {
    return fallback;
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
  const [draft, setDraft] = useState<ServiceApplicationDraftState>(() =>
    readStoredDraft(localKey, defaultDraft)
  );
  const isClient = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false
  );

  useEffect(() => {
    if (!isClient) return;
    window.localStorage.setItem(localKey, JSON.stringify(draft));
  }, [draft, isClient, localKey]);

  function updateField<K extends keyof ServiceApplicationDraftState>(
    key: K,
    value: ServiceApplicationDraftState[K]
  ) {
    setDraft((current) => ({ ...current, [key]: value }));
  }

  function resetDraft() {
    if (!window.confirm('要清除這位長者目前裝置上的申請表草稿嗎？')) return;
    window.localStorage.removeItem(localKey);
    setDraft(defaultDraft);
  }

  const displayDraft = isClient ? draft : defaultDraft;
  const rocDate = formatRocDateParts(displayDraft.signatureDate);

  return (
    <div className="space-y-6 px-5 py-5 sm:px-6">
      <div className="print:hidden rounded-xl border border-emerald-100 bg-emerald-50/70 px-4 py-3 text-sm text-emerald-900">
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

      <section className="print:hidden rounded-2xl border border-sky-200 bg-sky-50/50 px-4 py-4 sm:px-5">
        <h2 className="mb-3 text-base font-semibold text-sky-900">{siteName} 服務申請表</h2>
        <div className="flex flex-wrap gap-2">
          <Link
            href={pdfUrl}
            target="_blank"
            className="inline-flex items-center gap-1 rounded-lg bg-sky-600 px-3 py-2 text-xs font-medium text-white hover:bg-sky-700"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            開啟第 1、2 頁 PDF
          </Link>
          <a
            href={pdfUrl}
            download
            className="inline-flex items-center gap-1 rounded-lg border border-sky-200 bg-white px-3 py-2 text-xs font-medium text-sky-700 hover:bg-sky-100"
          >
            下載 PDF
          </a>
        </div>
      </section>

      <section className="print:hidden rounded-2xl border border-emerald-200 bg-emerald-50/40 px-4 py-4 sm:px-5">
        <div className="grid gap-3 md:grid-cols-2">
          <InputField
            label="簽名人姓名"
            value={displayDraft.signatureName}
            onChange={(value) => updateField('signatureName', value)}
          />
          <InputField
            label="簽署日期"
            type="date"
            value={displayDraft.signatureDate}
            onChange={(value) => updateField('signatureDate', value)}
          />
        </div>

        <div className="mt-4">
          <div className="mb-2 flex items-center gap-2 text-sm font-medium text-gray-700">
            <Signature className="h-4 w-4 text-emerald-700" />
            家屬 / 申請人簽名
          </div>
          <SignaturePad
            value={displayDraft.signatureDataUrl}
            onChange={(value) => updateField('signatureDataUrl', value)}
          />
        </div>
      </section>

      <section className="space-y-6">
        <PdfPagePreview imageUrl={SERVICE_APPLICATION_PAGE_IMAGES[0]} alt="服務申請表第一頁" />
        <PdfPagePreview
          imageUrl={SERVICE_APPLICATION_PAGE_IMAGES[1]}
          alt="服務申請表第二頁"
          signatureDataUrl={displayDraft.signatureDataUrl}
          signatureName={displayDraft.signatureName}
          rocDate={rocDate}
        />
      </section>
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
      <span className="mb-1 block text-sm font-medium text-gray-700">{label}</span>
      <input
        type={type}
        value={value}
        onChange={(event) => onChange(event.currentTarget.value)}
        className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm"
      />
    </label>
  );
}

function PdfPagePreview({
  imageUrl,
  alt,
  signatureDataUrl,
  signatureName,
  rocDate,
}: {
  imageUrl: string;
  alt: string;
  signatureDataUrl?: string;
  signatureName?: string;
  rocDate?: { year: string; month: string; day: string };
}) {
  return (
    <div className="mx-auto w-full max-w-[860px] bg-white shadow print:max-w-none print:shadow-none">
      <div className="relative aspect-[1240/1754] w-full">
        <NextImage src={imageUrl} alt={alt} fill priority unoptimized className="object-contain" />

        {signatureDataUrl ? (
          <div
            className="absolute"
            style={{
              left: `${SERVICE_APPLICATION_OVERLAY.familySignature.left}%`,
              top: `${SERVICE_APPLICATION_OVERLAY.familySignature.top}%`,
              width: `${SERVICE_APPLICATION_OVERLAY.familySignature.width}%`,
              height: `${SERVICE_APPLICATION_OVERLAY.familySignature.height}%`,
            }}
          >
            <NextImage
              src={signatureDataUrl}
              alt="家屬簽名"
              fill
              unoptimized
              className="object-contain"
            />
          </div>
        ) : null}

        {signatureName ? (
          <div
            className="absolute text-[clamp(10px,1.2vw,20px)] text-gray-900"
            style={{
              left: `${SERVICE_APPLICATION_OVERLAY.familySignature.left}%`,
              top: `${SERVICE_APPLICATION_OVERLAY.familySignature.top - 2.3}%`,
              width: `${SERVICE_APPLICATION_OVERLAY.familySignature.width}%`,
            }}
          >
            {signatureName}
          </div>
        ) : null}

        {rocDate?.year ? (
          <div
            className="absolute text-center text-[clamp(11px,1.25vw,20px)] tracking-[0.2em] text-gray-900"
            style={{
              left: `${SERVICE_APPLICATION_OVERLAY.dateYear.left}%`,
              top: `${SERVICE_APPLICATION_OVERLAY.dateYear.top}%`,
              width: `${SERVICE_APPLICATION_OVERLAY.dateYear.width}%`,
            }}
          >
            {rocDate.year}
          </div>
        ) : null}
        {rocDate?.month ? (
          <div
            className="absolute text-center text-[clamp(11px,1.25vw,20px)] tracking-[0.2em] text-gray-900"
            style={{
              left: `${SERVICE_APPLICATION_OVERLAY.dateMonth.left}%`,
              top: `${SERVICE_APPLICATION_OVERLAY.dateMonth.top}%`,
              width: `${SERVICE_APPLICATION_OVERLAY.dateMonth.width}%`,
            }}
          >
            {rocDate.month}
          </div>
        ) : null}
        {rocDate?.day ? (
          <div
            className="absolute text-center text-[clamp(11px,1.25vw,20px)] tracking-[0.2em] text-gray-900"
            style={{
              left: `${SERVICE_APPLICATION_OVERLAY.dateDay.left}%`,
              top: `${SERVICE_APPLICATION_OVERLAY.dateDay.top}%`,
              width: `${SERVICE_APPLICATION_OVERLAY.dateDay.width}%`,
            }}
          >
            {rocDate.day}
          </div>
        ) : null}
      </div>
    </div>
  );
}

function SignaturePad({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawingRef = useRef(false);
  const lastPointRef = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const context = canvas.getContext('2d');
    if (!context) return;

    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.lineCap = 'round';
    context.lineJoin = 'round';
    context.lineWidth = 2.5;
    context.strokeStyle = '#111827';
    context.fillStyle = '#111827';

    if (!value) return;

    const image = new window.Image();
    image.onload = () => {
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
    };
    image.src = value;
  }, [value]);

  function getPoint(event: ReactPointerEvent<HTMLCanvasElement>) {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((event.clientX - rect.left) / rect.width) * canvas.width,
      y: ((event.clientY - rect.top) / rect.height) * canvas.height,
    };
  }

  function startDrawing(event: ReactPointerEvent<HTMLCanvasElement>) {
    const canvas = canvasRef.current;
    const context = canvas?.getContext('2d');
    const point = getPoint(event);
    if (!canvas || !context || !point) return;

    drawingRef.current = true;
    lastPointRef.current = point;
    canvas.setPointerCapture(event.pointerId);

    context.beginPath();
    context.arc(point.x, point.y, 1.5, 0, Math.PI * 2);
    context.fill();
  }

  function draw(event: ReactPointerEvent<HTMLCanvasElement>) {
    if (!drawingRef.current) return;
    const canvas = canvasRef.current;
    const context = canvas?.getContext('2d');
    const point = getPoint(event);
    const lastPoint = lastPointRef.current;
    if (!canvas || !context || !point || !lastPoint) return;

    context.beginPath();
    context.moveTo(lastPoint.x, lastPoint.y);
    context.lineTo(point.x, point.y);
    context.stroke();
    lastPointRef.current = point;
  }

  function stopDrawing(event: ReactPointerEvent<HTMLCanvasElement>) {
    if (!drawingRef.current) return;
    const canvas = canvasRef.current;
    if (!canvas) return;

    drawingRef.current = false;
    lastPointRef.current = null;
    canvas.releasePointerCapture(event.pointerId);
    onChange(canvas.toDataURL('image/png'));
  }

  function clearSignature() {
    onChange('');
  }

  return (
    <div className="rounded-2xl border border-gray-200 bg-white p-3">
      <div className="print:hidden">
        <canvas
          ref={canvasRef}
          width={960}
          height={240}
          onPointerDown={startDrawing}
          onPointerMove={draw}
          onPointerUp={stopDrawing}
          onPointerLeave={stopDrawing}
          className="h-44 w-full rounded-xl border border-dashed border-gray-300 bg-white touch-none"
          style={{ touchAction: 'none' }}
          aria-label="簽名區"
        />
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs text-gray-500">請直接用手指或觸控筆簽名；下方第二頁會即時套到家屬簽名欄位。</p>
          <button
            type="button"
            onClick={clearSignature}
            className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-white px-3 py-2 text-xs font-medium text-red-600 hover:bg-red-50"
          >
            <Trash2 className="h-3.5 w-3.5" />
            清除簽名
          </button>
        </div>
      </div>

      <div className="mt-4 print:hidden">
        <div className="mb-2 text-xs font-medium text-gray-500">簽名預覽</div>
        {value ? (
          <NextImage
            src={value}
            alt="家屬簽名"
            width={960}
            height={240}
            unoptimized
            className="h-28 w-full rounded-xl border border-gray-200 object-contain"
          />
        ) : (
          <div className="flex h-28 items-end rounded-xl border border-dashed border-gray-200 px-4 pb-3 text-sm text-gray-400">
            請先簽名
          </div>
        )}
      </div>
    </div>
  );
}
