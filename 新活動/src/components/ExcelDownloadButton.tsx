'use client';

import { FileDown } from 'lucide-react';

export type ExcelSheet = {
  name: string;
  headers: string[];
  rows: string[][];
  rawRows?: string[][];
  headerRowIndexes?: number[];
};

function escapeXml(value: string) {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function safeSheetName(name: string) {
  return name.replace(/[:\\/?*\[\]]/g, '').slice(0, 31) || 'Sheet1';
}

function buildWorksheet(sheet: ExcelSheet) {
  const sourceRows = sheet.rawRows ?? [sheet.headers, ...sheet.rows];
  const headerRowIndexes = new Set(sheet.headerRowIndexes ?? [0]);
  const rows = sourceRows
    .map(
      (row, rowIndex) =>
        `<Row>${row
          .map((cell) => {
            const style = headerRowIndexes.has(rowIndex) ? ' ss:StyleID="Header"' : '';
            return `<Cell${style}><Data ss:Type="String">${escapeXml(cell || '')}</Data></Cell>`;
          })
          .join('')}</Row>`
    )
    .join('');
  return `<Worksheet ss:Name="${escapeXml(safeSheetName(sheet.name))}"><Table>${rows}</Table></Worksheet>`;
}

function buildWorkbook(sheets: ExcelSheet[]) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
 xmlns:o="urn:schemas-microsoft-com:office:office"
 xmlns:x="urn:schemas-microsoft-com:office:excel"
 xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
 <Styles>
  <Style ss:ID="Header">
   <Font ss:Bold="1"/>
   <Interior ss:Color="#E5E7EB" ss:Pattern="Solid"/>
  </Style>
 </Styles>
 ${sheets.map(buildWorksheet).join('')}
</Workbook>`;
}

export function ExcelDownloadButton({
  filename,
  sheets,
  disabled = false,
  disabledReason,
  buttonText = '下載 Excel',
}: {
  filename: string;
  sheets: ExcelSheet[];
  disabled?: boolean;
  disabledReason?: string;
  buttonText?: string;
}) {
  function handleDownload() {
    if (disabled) return;
    const workbook = buildWorkbook(sheets);
    const blob = new Blob([workbook], {
      type: 'application/vnd.ms-excel;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename.endsWith('.xls') ? filename : `${filename}.xls`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  return (
    <button
      type="button"
      onClick={handleDownload}
      disabled={disabled}
      title={disabled ? disabledReason : undefined}
      className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:bg-gray-300 print:hidden"
    >
      <FileDown className="h-4 w-4" />
      {buttonText}
    </button>
  );
}
