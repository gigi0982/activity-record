export const MAX_ACTIVITY_PHOTOS = 4;
// 照片以 base64 存在資料庫，尺寸直接反映每次讀取的 egress，因此壓得比一般網頁圖片更積極。
// 1024px / WebP 對「活動紀錄存證」用途已足夠清晰，實測單張約 60–150KB。
export const ACTIVITY_PHOTO_TARGET_DATA_URL_LENGTH = 240 * 1024;
export const MAX_ACTIVITY_PHOTO_DATA_URL_LENGTH = 400 * 1024;
export const MAX_ACTIVITY_PHOTO_SOURCE_SIZE = 20 * 1024 * 1024;
const MAX_ACTIVITY_PHOTOS_TOTAL_LENGTH = 1600 * 1024;

const ALLOWED_SOURCE_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/heic',
  'image/heif',
]);
const ALLOWED_SOURCE_EXTENSIONS = new Set(['jpg', 'jpeg', 'png', 'webp', 'heic', 'heif']);
const DATA_URL_PATTERN = /^data:image\/(?:jpeg|jpg|png|webp);base64,[a-z0-9+/]+={0,2}$/i;

export function validateActivityPhotoSource(file: { name: string; type: string; size: number }) {
  const extension = file.name.toLowerCase().match(/\.([a-z0-9]+)$/)?.[1] || '';
  if (!ALLOWED_SOURCE_TYPES.has(file.type.toLowerCase()) || !ALLOWED_SOURCE_EXTENSIONS.has(extension)) {
    throw new Error('只接受 JPG、PNG、WebP 或 HEIC 活動照片。');
  }
  if (file.size <= 0 || file.size > MAX_ACTIVITY_PHOTO_SOURCE_SIZE) {
    throw new Error('單張原始照片不可超過 20MB。');
  }
}

export function parseActivityPhotos(value: unknown) {
  const photos = String(value || '')
    .split('\n')
    .map((photo) => photo.trim())
    .filter(Boolean);

  if (photos.length > MAX_ACTIVITY_PHOTOS) {
    throw new Error(`活動照片最多 ${MAX_ACTIVITY_PHOTOS} 張。`);
  }
  if (photos.reduce((total, photo) => total + photo.length, 0) > MAX_ACTIVITY_PHOTOS_TOTAL_LENGTH) {
    throw new Error('活動照片總容量過大，請重新選擇照片。');
  }

  for (const photo of photos) {
    if (photo.startsWith('data:')) {
      if (photo.length > MAX_ACTIVITY_PHOTO_DATA_URL_LENGTH || !DATA_URL_PATTERN.test(photo)) {
        throw new Error('活動照片格式錯誤或容量過大，請重新選擇照片。');
      }
      continue;
    }

    try {
      const url = new URL(photo);
      if ((url.protocol !== 'https:' && url.protocol !== 'http:') || photo.length > 2048) {
        throw new Error('invalid photo URL');
      }
    } catch {
      throw new Error('照片網址必須是有效的 HTTP 或 HTTPS 網址。');
    }
  }

  return [...new Set(photos)];
}
