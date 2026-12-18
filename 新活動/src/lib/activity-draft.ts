/** 活動表單的本機草稿（localStorage）。純函式、儲存空間由呼叫端傳入，方便測試。 */
export type DraftStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export type ActivityDraft<P = unknown> = {
  version: 1;
  savedAt: number;
  values: Record<string, string>;
  participants: P[];
  photos: string[];
  /**
   * 空間不足、草稿只能保留文字時為 true：此時 photos 是空的，但不代表使用者刪光了照片。
   * 使用者真的把照片全刪掉則是 false（photos 也是空的）。
   * 舊版草稿沒有這個欄位，空照片清單分不出是哪一種，一律當成「未暫存」。
   */
  photosOmitted?: boolean;
};

export const ACTIVITY_DRAFT_TTL_MS = 14 * 24 * 60 * 60 * 1000;

function isStringRecord(value: unknown): value is Record<string, string> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  return Object.values(value).every((entry) => typeof entry === 'string');
}

export function readActivityDraft<P = unknown>(
  storage: DraftStorage | null,
  storageKey: string | undefined,
  now = Date.now()
): ActivityDraft<P> | null {
  if (!storage || !storageKey) return null;

  try {
    const raw = storage.getItem(storageKey);
    if (!raw) return null;

    const draft = JSON.parse(raw) as Partial<ActivityDraft<P>>;
    if (draft.version !== 1 || typeof draft.savedAt !== 'number') {
      storage.removeItem(storageKey);
      return null;
    }
    if (now - draft.savedAt > ACTIVITY_DRAFT_TTL_MS) {
      storage.removeItem(storageKey);
      return null;
    }

    return {
      version: 1,
      savedAt: draft.savedAt,
      values: isStringRecord(draft.values) ? draft.values : {},
      participants: Array.isArray(draft.participants) ? draft.participants : [],
      photos: Array.isArray(draft.photos) ? draft.photos.filter((photo): photo is string => typeof photo === 'string') : [],
      photosOmitted: typeof draft.photosOmitted === 'boolean' ? draft.photosOmitted : undefined,
    };
  } catch {
    return null;
  }
}

/** 寫入草稿；照片太大放不下就退而只存文字並標記 photosOmitted。 */
export function writeActivityDraft<P>(
  storage: DraftStorage,
  storageKey: string,
  draft: ActivityDraft<P>,
  now = Date.now()
): 'full' | 'photos-omitted' | 'failed' {
  const nextDraft = { ...draft, savedAt: now };
  try {
    storage.setItem(storageKey, JSON.stringify(nextDraft));
    return 'full';
  } catch {
    try {
      storage.setItem(
        storageKey,
        JSON.stringify({ ...nextDraft, photos: [], photosOmitted: true, values: { ...nextDraft.values, photos: '' } })
      );
      return 'photos-omitted';
    } catch {
      return 'failed';
    }
  }
}

/** 還原草稿時照片要用哪一份：草稿沒存到照片，就沿用活動已保存的，不能當成使用者刪光了。 */
export function resolveDraftPhotos<P>(draft: ActivityDraft<P> | null, savedPhotos: string[]): string[] {
  if (!draft) return savedPhotos;
  if (draft.photosOmitted === true) return savedPhotos;
  if (draft.photosOmitted === undefined && draft.photos.length === 0) return savedPhotos;
  return draft.photos;
}
