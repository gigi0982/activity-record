export type SignedDocumentUploadState = {
  status: 'idle' | 'success' | 'error';
  message: string | null;
};

export const initialSignedDocumentUploadState: SignedDocumentUploadState = {
  status: 'idle',
  message: null,
};
