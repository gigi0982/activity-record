import { readdir } from 'node:fs/promises';
import path from 'node:path';
import { Prisma, PrismaClient } from '@prisma/client';
import readXlsxFile from 'read-excel-file/node';
import { SITES } from '../src/config/sites';
import { applyElderImport, parseElderSheets, reviewElderImport } from '../src/lib/elder-import';

type SiteImportTarget = {
  siteId: keyof typeof SITES;
  keywords: string[];
};

const prisma = new PrismaClient();

const TARGETS: SiteImportTarget[] = [
  { siteId: 'jiaoxi', keywords: ['礁溪'] },
  { siteId: 'luodong', keywords: ['羅東'] },
  { siteId: 'dongguashan', keywords: ['冬瓜山'] },
];

function parseArgs() {
  const args = process.argv.slice(2);
  const options = {
    dir: process.env.ELDER_ROSTER_DIR || path.resolve(process.cwd(), '..'),
    dryRun: false,
    allowMissing: false,
    allowReopen: false,
  };

  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];
    if (arg === '--dry-run') options.dryRun = true;
    if (arg === '--allow-missing') options.allowMissing = true;
    if (arg === '--allow-reopen') options.allowReopen = true;
    if (arg === '--dir') {
      const value = args[index + 1];
      if (!value) throw new Error('--dir 需要指定資料夾路徑');
      options.dir = path.resolve(value);
      index += 1;
    }
  }

  return options;
}

async function listWorkbookFiles(dir: string) {
  const entries = await readdir(dir, { withFileTypes: true });
  return entries
    .filter((entry) => entry.isFile())
    .map((entry) => entry.name)
    .filter((name) => /\.xlsx$/i.test(name) && !name.startsWith('~$'));
}

function findWorkbookForSite(files: string[], target: SiteImportTarget) {
  const matches = files.filter((file) => target.keywords.every((keyword) => file.includes(keyword)));
  if (matches.length === 0) return null;
  return matches.sort((left, right) => {
    const leftScore = Number(/個案清冊|清冊/.test(left));
    const rightScore = Number(/個案清冊|清冊/.test(right));
    return rightScore - leftScore || left.localeCompare(right, 'zh-Hant');
  })[0];
}

async function importSiteWorkbook(siteId: string, filePath: string, options: { dryRun: boolean; allowReopen: boolean }) {
  const sheets = await readXlsxFile(filePath);
  const parsed = parseElderSheets(sheets, siteId);
  // 比對、日期錯誤、返案與結案原因的規則都和網頁匯入共用。
  const elders = await prisma.elder.findMany({ where: { siteId } });
  const review = reviewElderImport(parsed.rows, elders, !options.allowReopen);
  const label = (index: number) => {
    const row = parsed.rows[index];
    return `${row.name}${row.caseNumber ? `（${row.caseNumber}）` : ''}`;
  };
  // 命令列沒有確認畫面：會讓結案或停用長者返案的列，要加 --allow-reopen 才寫入。
  const held = new Set(options.allowReopen ? [] : review.flatMap((item, index) => (item.reopen ? [index] : [])));
  const notes: string[] = [];
  let create = 0;
  let update = 0;
  let skip = 0;

  review.forEach(({ resolution, reopen }, index) => {
    if (resolution.kind === 'invalid') notes.push(`略過 ${label(index)}：${parsed.rows[index].rowError}`);
    else if (resolution.kind === 'ambiguous') {
      notes.push(`略過 ${label(index)}：${resolution.reason ?? '無法唯一辨識（同名，或個案編號與姓名指向不同人）'}，請核對清冊的姓名、個案編號與出生日期`);
    } else if (held.has(index)) notes.push(`略過 ${label(index)}：${reopen}（確定要返案請加 --allow-reopen）`);
    else {
      if (reopen) notes.push(`返案 ${label(index)}：${reopen}`);
      if (resolution.kind === 'create') create += 1;
      else update += 1;
      return;
    }
    skip += 1;
  });

  if (!options.dryRun) {
    await applyElderImport(
      parsed.rows,
      elders,
      {
        create: (name, data) =>
          prisma.elder.create({ data: { ...data, siteId, name, emergencyContact: Prisma.JsonNull } }),
        update: (id, data) => prisma.elder.update({ where: { id }, data }),
      },
      held
    );
  }

  return { sheetName: parsed.sheetName, total: parsed.rows.length, create, update, skip, notes };
}

async function main() {
  const options = parseArgs();
  const files = await listWorkbookFiles(options.dir);
  let missing = 0;

  console.log(`清冊資料夾：${options.dir}`);
  if (options.dryRun) console.log('模式：dry-run，只預覽不寫入資料庫');

  for (const target of TARGETS) {
    const site = SITES[target.siteId];
    const file = findWorkbookForSite(files, target);
    if (!file) {
      missing += 1;
      console.warn(`⚠️  找不到 ${site.name} 清冊，檔名需包含：${target.keywords.join('、')}`);
      continue;
    }

    const filePath = path.join(options.dir, file);
    const result = await importSiteWorkbook(target.siteId, filePath, options);
    console.log(
      `✓ ${site.name}：${file} / ${result.sheetName}，共 ${result.total} 筆，新增 ${result.create} 筆、更新 ${result.update} 筆、略過 ${result.skip} 筆`
    );
    for (const note of result.notes) console.log(`  ⚠️  ${note}`);
  }

  if (missing > 0 && !options.allowMissing) {
    throw new Error(`缺少 ${missing} 份清冊，請確認檔案已放入清冊資料夾`);
  }
}

main()
  .catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
