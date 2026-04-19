/**
 * 資料庫種子：建立預設據點 + 測試帳號
 * 執行：npx tsx prisma/seed.ts
 */
import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { SITES } from '../src/config/sites';

const prisma = new PrismaClient();

async function main() {
  console.log('🌱 開始建立種子資料...');

  // 建立據點
  for (const site of Object.values(SITES)) {
    await prisma.site.upsert({
      where: { id: site.id },
      update: { name: site.name, shortName: site.shortName, color: site.color },
      create: {
        id: site.id,
        name: site.name,
        shortName: site.shortName,
        color: site.color,
      },
    });
    console.log(`  ✓ 據點：${site.name}`);
  }

  // 預設帳號（密碼 = 帳號 + 2026）
  const accounts = [
    { name: 'admin', role: 'superAdmin' as const, siteId: 'sanxing', password: 'admin2026' },
    { name: 'sanxing', role: 'siteAdmin' as const, siteId: 'sanxing', password: 'sanxing2026' },
    { name: 'luodong', role: 'siteAdmin' as const, siteId: 'luodong', password: 'luodong2026' },
    { name: 'dongguashan', role: 'siteAdmin' as const, siteId: 'dongguashan', password: 'dongguashan2026' },
    { name: 'jiaoxi', role: 'siteAdmin' as const, siteId: 'jiaoxi', password: 'jiaoxi2026' },
  ];

  for (const acc of accounts) {
    const passwordHash = await bcrypt.hash(acc.password, 10);
    await prisma.user.upsert({
      where: { name: acc.name },
      update: {},
      create: {
        name: acc.name,
        role: acc.role,
        siteId: acc.siteId,
        passwordHash,
      },
    });
    console.log(`  ✓ 帳號：${acc.name}（密碼 ${acc.password}）`);
  }

  console.log('✅ 種子資料建立完成');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
