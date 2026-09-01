// 以 Supabase Storage REST API 存放活動照片與 PDF。
// 不引入 @supabase/supabase-js：這裡只需要上傳/刪除兩個動作，用 fetch 就夠了。
//
// 為什麼要搬離資料庫：照片以 base64 存在 Postgres 欄位時，每次頁面查詢都會把整包
// 影像重新傳出一次（無法快取），這是 egress 爆量的主因。改放 Storage 後，圖片以
// URL 提供，瀏覽器與 CDN 會快取，同一張圖不會重複消耗流量。

export const ACTIVITY_PHOTO_BUCKET = 'activity-photos';

export class SupabaseStorageError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SupabaseStorageError';
  }
}

function getStorageConfig() {
  const url = process.env.SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) {
    throw new SupabaseStorageError('尚未設定 SUPABASE_URL 或 SUPABASE_SERVICE_ROLE_KEY，無法上傳檔案。');
  }
  return { url: url.replace(/\/$/, ''), serviceKey };
}

export function isSupabaseStorageConfigured() {
  return Boolean(process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY);
}

/** 由 data URL 取出 MIME 與二進位內容。 */
export function parseDataUrl(dataUrl: string) {
  const match = /^data:([a-z0-9.+/-]+);base64,(.+)$/i.exec(dataUrl.trim());
  if (!match) return null;
  return { contentType: match[1], bytes: Buffer.from(match[2], 'base64') };
}

function extensionForContentType(contentType: string) {
  if (contentType === 'image/webp') return 'webp';
  if (contentType === 'image/png') return 'png';
  if (contentType === 'application/pdf') return 'pdf';
  return 'jpg';
}

export function buildStorageObjectPath(prefix: string, contentType: string) {
  const stamp = new Date().toISOString().slice(0, 10);
  const random = Math.random().toString(36).slice(2, 10);
  return `${prefix}/${stamp}/${Date.now()}-${random}.${extensionForContentType(contentType)}`;
}

export function buildPublicUrl(bucket: string, objectPath: string) {
  const { url } = getStorageConfig();
  return `${url}/storage/v1/object/public/${bucket}/${objectPath}`;
}

export async function uploadToSupabaseStorage({
  bucket,
  objectPath,
  bytes,
  contentType,
}: {
  bucket: string;
  objectPath: string;
  bytes: Buffer;
  contentType: string;
}) {
  const { url, serviceKey } = getStorageConfig();
  const response = await fetch(`${url}/storage/v1/object/${bucket}/${objectPath}`, {
    method: 'POST',
    headers: {
      // 新格式金鑰(sb_secret_…)需要 apikey 標頭；舊的 JWT 金鑰兩種都接受。
      apikey: serviceKey,
      Authorization: `Bearer ${serviceKey}`,
      'Content-Type': contentType,
      // 一年快取：檔名帶時間戳與亂數，內容不會被覆寫，因此可以長時間快取。
      'Cache-Control': 'public, max-age=31536000, immutable',
    },
    body: new Uint8Array(bytes),
  });

  if (!response.ok) {
    const detail = await response.text().catch(() => '');
    if (response.status === 404) {
      throw new SupabaseStorageError(
        `Storage bucket「${bucket}」不存在，請先在 Supabase 後台建立並設為 Public。`
      );
    }
    throw new SupabaseStorageError(`上傳失敗（${response.status}）：${detail.slice(0, 200)}`);
  }

  return buildPublicUrl(bucket, objectPath);
}

export async function deleteFromSupabaseStorage(bucket: string, objectPath: string) {
  const { url, serviceKey } = getStorageConfig();
  const response = await fetch(`${url}/storage/v1/object/${bucket}/${objectPath}`, {
    method: 'DELETE',
    headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` },
  });
  return response.ok;
}

/** 從公開 URL 還原出 bucket 內的物件路徑；不是本專案 Storage URL 時回傳 null。 */
export function extractStorageObjectPath(publicUrl: string, bucket: string) {
  const marker = `/storage/v1/object/public/${bucket}/`;
  const index = publicUrl.indexOf(marker);
  return index === -1 ? null : publicUrl.slice(index + marker.length);
}

// 簽名文件含個人簽名與個資，放私有 bucket，讀取時才產生有效期限的簽名連結，
// 避免像公開 bucket 那樣「拿到網址就能永久看」。
export const ELDER_DOCUMENT_BUCKET = 'elder-documents';

/** 資料庫中以此前綴保存私有物件路徑，與 data URL / 公開網址區分。 */
export const STORAGE_PATH_PREFIX = 'storage://';

export function toStorageRef(bucket: string, objectPath: string) {
  return `${STORAGE_PATH_PREFIX}${bucket}/${objectPath}`;
}

export function parseStorageRef(value: string) {
  if (!value.startsWith(STORAGE_PATH_PREFIX)) return null;
  const rest = value.slice(STORAGE_PATH_PREFIX.length);
  const slash = rest.indexOf('/');
  if (slash <= 0) return null;
  return { bucket: rest.slice(0, slash), objectPath: rest.slice(slash + 1) };
}

/** 產生有效期限內可讀的簽名連結；失敗時回傳 null，由呼叫端決定如何呈現。 */
export async function createSignedUrl(bucket: string, objectPath: string, expiresInSeconds = 600) {
  try {
    const { url, serviceKey } = getStorageConfig();
    const response = await fetch(`${url}/storage/v1/object/sign/${bucket}/${objectPath}`, {
      method: 'POST',
      headers: {
        apikey: serviceKey,
        Authorization: `Bearer ${serviceKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ expiresIn: expiresInSeconds }),
    });
    if (!response.ok) return null;
    const data = (await response.json()) as { signedURL?: string };
    return data.signedURL ? `${url}/storage/v1${data.signedURL}` : null;
  } catch {
    return null;
  }
}

/** 把紀錄中的儲存參照換成可顯示的連結；data URL 與一般網址原樣保留。 */
export async function resolvePhotoForDisplay(value: string) {
  const ref = parseStorageRef(value);
  if (!ref) return value;
  return (await createSignedUrl(ref.bucket, ref.objectPath)) ?? '';
}
