'use client';

import {
  ACTIVITY_PHOTO_TARGET_DATA_URL_LENGTH,
  validateActivityPhotoSource,
} from '@/lib/activity-photos';

export async function compressImageToDataUrl(
  file: File,
  options: {
    maxEdge?: number;
    quality?: number;
    maxDataUrlLength?: number;
  } = {}
) {
  validateActivityPhotoSource(file);
  const source = URL.createObjectURL(file);
  const image = await loadImage(source).finally(() => URL.revokeObjectURL(source));
  const maxEdge = options.maxEdge ?? 1024;
  const maxDataUrlLength = options.maxDataUrlLength ?? ACTIVITY_PHOTO_TARGET_DATA_URL_LENGTH;
  const scale = Math.min(1, maxEdge / Math.max(image.width, image.height));
  let width = Math.max(1, Math.round(image.width * scale));
  let height = Math.max(1, Math.round(image.height * scale));
  let quality = options.quality ?? 0.62;

  const canvas = document.createElement('canvas');
  // WebP 在相同畫質下比 JPEG 再小約 25–35%；舊瀏覽器不支援時自動退回 JPEG。
  const mimeType = supportsWebp(canvas) ? 'image/webp' : 'image/jpeg';

  for (let attempt = 0; attempt < 6; attempt += 1) {
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('瀏覽器無法處理照片，請換一個瀏覽器再試。');

    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, width, height);
    context.drawImage(image, 0, 0, width, height);
    const dataUrl = canvas.toDataURL(mimeType, quality);
    if (dataUrl.length <= maxDataUrlLength) return dataUrl;

    width = Math.max(1, Math.round(width * 0.82));
    height = Math.max(1, Math.round(height * 0.82));
    quality = Math.max(0.45, quality - 0.05);
  }

  throw new Error('照片壓縮後仍過大，請改用較小的照片。');
}

function supportsWebp(canvas: HTMLCanvasElement) {
  return canvas.toDataURL('image/webp').startsWith('data:image/webp');
}

function loadImage(src: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('image load failed'));
    image.src = src;
  });
}
