'use server';

import {
  ACTIVITY_PHOTO_BUCKET,
  buildStorageObjectPath,
  isSupabaseStorageConfigured,
  parseDataUrl,
  uploadToSupabaseStorage,
} from '@/lib/supabase-storage';
import { MAX_ACTIVITY_PHOTO_DATA_URL_LENGTH } from '@/lib/activity-photos';
import { requireUser } from '@/lib/session';

const ALLOWED_PHOTO_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

export type ActivityPhotoUploadResult = { ok: true; url: string } | { ok: false; error: string };

/**
 * 把壓縮後的照片存到 Supabase Storage，回傳公開 URL。
 * Storage 未設定時回傳失敗，呼叫端會沿用原本的 base64 內嵌流程，確保功能不中斷。
 */
export async function uploadActivityPhoto(dataUrl: string): Promise<ActivityPhotoUploadResult> {
  try {
    await requireUser();

    if (!isSupabaseStorageConfigured()) {
      return { ok: false, error: 'storage-not-configured' };
    }
    if (dataUrl.length > MAX_ACTIVITY_PHOTO_DATA_URL_LENGTH) {
      return { ok: false, error: '照片壓縮後仍過大，請改用較小的照片。' };
    }

    const parsed = parseDataUrl(dataUrl);
    if (!parsed || !ALLOWED_PHOTO_TYPES.has(parsed.contentType)) {
      return { ok: false, error: '照片格式錯誤，只接受 JPG、PNG 或 WebP。' };
    }

    const objectPath = buildStorageObjectPath('activities', parsed.contentType);
    const url = await uploadToSupabaseStorage({
      bucket: ACTIVITY_PHOTO_BUCKET,
      objectPath,
      bytes: parsed.bytes,
      contentType: parsed.contentType,
    });
    return { ok: true, url };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : '照片上傳失敗，請稍後再試。' };
  }
}
