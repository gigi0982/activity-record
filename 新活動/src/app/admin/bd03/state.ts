export type Bd03QuotaActionState = {
  status: 'idle' | 'success' | 'error';
  message: string | null;
  savedQuota: number | null;
  formQuotaText: string;
};

export const initialBd03QuotaActionState: Bd03QuotaActionState = {
  status: 'idle',
  message: null,
  savedQuota: null,
  formQuotaText: '',
};
