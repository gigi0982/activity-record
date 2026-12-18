import type { ElderImportRow } from '@/lib/elder-import';

export type ImportPreviewRow = ElderImportRow & {
  action: 'create' | 'update' | 'skip';
  warning: string | null;
  /** 這一列會讓結案或停用中的長者變回在案時的說明 */
  reopen: string | null;
};

export type ImportState = {
  status: 'idle' | 'preview' | 'success' | 'error';
  message: string | null;
  sheetName?: string;
  rows: ImportPreviewRow[];
  summary: {
    total: number;
    create: number;
    update: number;
    skip: number;
  };
};

export const initialImportState: ImportState = {
  status: 'idle',
  message: null,
  rows: [],
  summary: { total: 0, create: 0, update: 0, skip: 0 },
};
