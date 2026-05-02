import Link from 'next/link';
import { ExternalLink, FileSignature, Printer } from 'lucide-react';
import { SERVICE_APPLICATION_PDF_URL } from '@/lib/service-application';

export function ServiceApplicationField({
  siteId,
  elderId,
}: {
  siteId: string;
  elderId?: string;
}) {
  const signedFormHref = elderId ? `/${siteId}/elders/${elderId}/service-application` : null;

  return (
    <div className="rounded-lg border border-emerald-200 bg-emerald-50/60 p-4">
      <div className="mb-2 flex items-center gap-2 text-sm font-medium text-emerald-900">
        <FileSignature className="h-4 w-4" />
        服務申請表
      </div>
      <p className="text-xs text-emerald-800">
        可查看原始 PDF；若已建立長者資料，另可開啟簽名版，供家屬簽名、儲存與列印。
      </p>

      <div className="mt-3 flex flex-wrap gap-2">
        {signedFormHref ? (
          <Link
            href={signedFormHref}
            className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-medium text-white hover:bg-emerald-700"
          >
            <FileSignature className="h-3.5 w-3.5" />
            開啟簽名版
          </Link>
        ) : (
          <span className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-white px-3 py-2 text-xs font-medium text-emerald-700">
            <FileSignature className="h-3.5 w-3.5" />
            建立後可開啟簽名版
          </span>
        )}
        <a
          href={SERVICE_APPLICATION_PDF_URL}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-white px-3 py-2 text-xs font-medium text-emerald-700 hover:bg-emerald-100"
        >
          <ExternalLink className="h-3.5 w-3.5" />
          查看原始 PDF
        </a>
        <a
          href={SERVICE_APPLICATION_PDF_URL}
          download
          className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-white px-3 py-2 text-xs font-medium text-emerald-700 hover:bg-emerald-100"
        >
          <Printer className="h-3.5 w-3.5" />
          下載 / 列印 PDF
        </a>
      </div>
    </div>
  );
}
