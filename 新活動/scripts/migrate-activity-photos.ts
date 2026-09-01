/**
 * 把既有活動照片從資料庫的 base64 欄位搬到 Supabase Storage，欄位只留下 URL。
 * 目的：降低 Database Size，並讓照片改由 CDN 快取提供，不再每次查詢都消耗 egress。
 *
 *   npx tsx scripts/migrate-activity-photos.ts --dry-run   # 先看會搬多少
 *   npx tsx scripts/migrate-activity-photos.ts             # 實際搬移
 *   npx tsx scripts/migrate-activity-photos.ts --limit 50  # 分批搬，避免一次吃掉太多 egress
 */
import { PrismaClient } from '@prisma/client';
import {
  ACTIVITY_PHOTO_BUCKET,
  buildStorageObjectPath,
  isSupabaseStorageConfigured,
  parseDataUrl,
  uploadToSupabaseStorage,
} from '../src/lib/supabase-storage';

const prisma = new PrismaClient();

function parseArgs() {
  const args = process.argv.slice(2);
  const limitIndex = args.indexOf('--limit');
  return {
    dryRun: args.includes('--dry-run'),
    limit: limitIndex >= 0 ? Number(args[limitIndex + 1]) || 100 : 100,
  };
}

async function main() {
  const { dryRun, limit } = parseArgs();
  if (!isSupabaseStorageConfigured()) {
    throw new Error('尚未設定 SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY。');
  }

  // 以 id 做 keyset 分批：一次只解壓少量列，避免大表掃描觸發 statement timeout，
  // 也讓每批的傳輸量維持在可控範圍。
  const BATCH = 8;
  const targets: { id: string; photos: string[] }[] = [];
  let cursor = '00000000-0000-0000-0000-000000000000';
  while (targets.length < limit) {
    const rows = await prisma.$queryRaw<{ id: string; photos: string[] }[]>`
      SELECT id, photos FROM activities
      WHERE id > ${cursor}::uuid
      ORDER BY id
      LIMIT ${BATCH}
    `;
    if (rows.length === 0) break;
    cursor = rows[rows.length - 1].id;
    for (const row of rows) {
      if (targets.length >= limit) break;
      if (row.photos?.some((photo) => photo.startsWith('data:'))) targets.push(row);
    }
  }

  console.log(`找到 ${targets.length} 則活動仍使用內嵌照片${dryRun ? '（試跑，不會寫入）' : ''}`);
  let movedPhotos = 0;
  let freedBytes = 0;
  let failed = 0;

  for (const activity of targets) {
    const nextPhotos: string[] = [];
    for (const photo of activity.photos) {
      if (!photo.startsWith('data:')) {
        nextPhotos.push(photo);
        continue;
      }
      const parsed = parseDataUrl(photo);
      if (!parsed) {
        nextPhotos.push(photo);
        continue;
      }
      if (dryRun) {
        movedPhotos += 1;
        freedBytes += photo.length;
        nextPhotos.push(photo);
        continue;
      }
      try {
        const url = await uploadToSupabaseStorage({
          bucket: ACTIVITY_PHOTO_BUCKET,
          objectPath: buildStorageObjectPath('activities', parsed.contentType),
          bytes: parsed.bytes,
          contentType: parsed.contentType,
        });
        nextPhotos.push(url);
        movedPhotos += 1;
        freedBytes += photo.length;
      } catch (error) {
        // 單張失敗就保留原本的 base64，資料不會遺失，之後可重跑。
        console.warn(`  ⚠️  活動 ${activity.id} 有一張照片上傳失敗，保留原內容：`, error instanceof Error ? error.message : error);
        nextPhotos.push(photo);
        failed += 1;
      }
    }

    if (!dryRun) {
      await prisma.activity.update({ where: { id: activity.id }, data: { photos: nextPhotos } });
    }
  }

  console.log(`✓ ${dryRun ? '預計搬移' : '已搬移'} ${movedPhotos} 張照片，資料庫可減少約 ${(freedBytes / 1024 / 1024).toFixed(1)} MB`);
  if (failed > 0) console.warn(`⚠️  ${failed} 張上傳失敗，已保留原內容，可重新執行本腳本`);
  if (targets.length === limit) console.log(`ℹ️  已達單次上限 ${limit}，請重複執行直到顯示 0 則。`);
}

main()
  .catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
