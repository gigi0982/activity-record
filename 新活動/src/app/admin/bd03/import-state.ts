import type { Bd03UnmatchedReason } from '@/lib/bd03-allocation';

export type Bd03ImportPreviewRow = {
  elderName: string;
  siteId: string;
  periodLabel: string;
  rocLabel: string;
  quotaType: string;
  price: number;
  matchedBy: 'caseNumber' | 'name';
  isClosed: boolean;
};

export type Bd03ImportUnmatchedRow = {
  name: string;
  periodLabel: string;
  quotaType: string;
  price: number;
  reason: Bd03UnmatchedReason;
};

export type Bd03ImportActionState = {
  status: 'idle' | 'preview' | 'success' | 'error';
  message: string | null;
  jsonText: string;
  preview: Bd03ImportPreviewRow[];
  unmatched: Bd03ImportUnmatchedRow[];
  skipped: number;
  importedCount: number;
  updatedElderCount: number;
};

export const initialBd03ImportActionState: Bd03ImportActionState = {
  status: 'idle',
  message: null,
  jsonText: '',
  preview: [],
  unmatched: [],
  skipped: 0,
  importedCount: 0,
  updatedElderCount: 0,
};
