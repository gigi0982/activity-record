'use client';

import { Printer } from 'lucide-react';
import type { DownloadAuditPayload } from './ExcelDownloadButton';

async function logPrint(audit?: DownloadAuditPayload) {
  if (!audit) return;
  try {
    await fetch('/api/audit/file-download', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...audit, metadata: { ...audit.metadata, output: 'print_or_save_pdf' } }),
      keepalive: true,
    });
  } catch {
    // 稽核紀錄失敗不阻擋列印；伺服器會保留錯誤紀錄。
  }
}

export function PrintButton({
  label = '列印 / 另存 PDF',
  className,
  disabled = false,
  audit,
}: {
  label?: string;
  className?: string;
  disabled?: boolean;
  audit?: DownloadAuditPayload;
}) {
  function handlePrint() {
    if (disabled) return;
    // 稽核在背景送出、不等回應：等的空檔改了欄位，印出來的就不是稽核記下的那一份。
    void logPrint(audit);
    window.print();
  }

  return (
    <button
      type="button"
      onClick={handlePrint}
      disabled={disabled}
      className={
        className ??
        'inline-flex min-h-10 items-center gap-2 rounded-lg bg-slate-800 px-4 py-2 text-sm font-medium text-white hover:bg-slate-900 disabled:cursor-not-allowed disabled:bg-slate-300 print:hidden'
      }
    >
      <Printer className="h-4 w-4" />
      {label}
    </button>
  );
}
