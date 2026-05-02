import type { ElderImportRow } from '@/lib/elder-import';

export type ImportPreviewRow = ElderImportRow & {
  action: 'create' | 'update';
  warning: string | null;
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
  };
};

export const initialImportState: ImportState = {
  status: 'idle',
  message: null,
  rows: [],
  summary: { total: 0, create: 0, update: 0 },
};
