import { readdir } from 'node:fs/promises';
import path from 'node:path';
import { Prisma, PrismaClient } from '@prisma/client';
import readXlsxFile from 'read-excel-file/node';
import { SITES } from '../src/config/sites';
import { parseElderSheets, type ElderImportRow } from '../src/lib/elder-import';

type SiteImportTarget = {
  siteId: keyof typeof SITES;
  keywords: string[];
};

const prisma = new PrismaClient();
type ExistingElder = Awaited<ReturnType<typeof prisma.elder.findFirst>>;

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
  };

  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];
    if (arg === '--dry-run') options.dryRun = true;
    if (arg === '--allow-missing') options.allowMissing = true;
    if (arg === '--dir') {
      const value = args[index + 1];
      if (!value) throw new Error('--dir 需要指定資料夾路徑');
      options.dir = path.resolve(value);
      index += 1;
    }
  }

  return options;
}

function toDate(value: string | null) {
  return value ? new Date(`${value}T00:00:00.000Z`) : null;
}

function mergeUnique(current: string[], incoming: string[]) {
  return Array.from(new Set([...current, ...incoming].map((item) => item.trim()).filter(Boolean)));
}

function mergeNotes(current: string | null, incoming: string | null) {
  if (!incoming) return current;
  if (!current) return incoming;
  if (current.includes(incoming)) return current;
  return `${current}\n\n匯入補充：\n${incoming}`;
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

async function findExistingElder(siteId: string, row: ElderImportRow) {
  return prisma.elder.findFirst({
    where: {
      siteId,
      OR: [
        ...(row.caseNumber ? [{ caseNumber: row.caseNumber }] : []),
        ...(row.birthDate ? [{ name: row.name, birthDate: toDate(row.birthDate) }] : []),
        ...(!row.caseNumber && !row.birthDate ? [{ name: row.name }] : []),
      ],
    },
  });
}

async function importRow(siteId: string, row: ElderImportRow, existing: ExistingElder) {
  if (existing) {
    await prisma.elder.update({
      where: { id: existing.id },
      data: {
        caseNumber: row.caseNumber || existing.caseNumber,
        intakeDate: toDate(row.intakeDate) || existing.intakeDate,
        closureDate: toDate(row.closureDate),
        closureReason: row.closureReason || null,
        birthDate: toDate(row.birthDate) || existing.birthDate,
        cmsLevel: row.cmsLevel || existing.cmsLevel,
        cdrLevel: row.cdrLevel || existing.cdrLevel,
        caseSource: row.caseSource || existing.caseSource,
        followUpHospital: row.followUpHospital || existing.followUpHospital,
        dynamicInterests: mergeUnique(existing.dynamicInterests, row.dynamicInterests),
        staticInterests: mergeUnique(existing.staticInterests, row.staticInterests),
        notes: mergeNotes(existing.notes, row.notes),
        isActive: !row.closureDate,
      },
    });
    return 'update' as const;
  }

  await prisma.elder.create({
    data: {
      siteId,
      name: row.name,
      caseNumber: row.caseNumber,
      intakeDate: toDate(row.intakeDate),
      closureDate: toDate(row.closureDate),
      closureReason: row.closureReason,
      birthDate: toDate(row.birthDate),
      cmsLevel: row.cmsLevel,
      cdrLevel: row.cdrLevel,
      caseSource: row.caseSource,
      followUpHospital: row.followUpHospital,
      dynamicInterests: row.dynamicInterests,
      staticInterests: row.staticInterests,
      notes: row.notes,
      isActive: !row.closureDate,
      emergencyContact: Prisma.JsonNull,
    },
  });
  return 'create' as const;
}

async function importSiteWorkbook(siteId: string, filePath: string, dryRun: boolean) {
  const sheets = await readXlsxFile(filePath);
  const parsed = parseElderSheets(sheets, siteId);
  let create = 0;
  let update = 0;

  for (const row of parsed.rows) {
    const existing = await findExistingElder(siteId, row);
    if (existing) {
      update += 1;
    } else {
      create += 1;
    }

    if (!dryRun) {
      await importRow(siteId, row, existing);
    }
  }

  return { sheetName: parsed.sheetName, total: parsed.rows.length, create, update };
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
    const result = await importSiteWorkbook(target.siteId, filePath, options.dryRun);
    console.log(
      `✓ ${site.name}：${file} / ${result.sheetName}，共 ${result.total} 筆，新增 ${result.create} 筆、更新 ${result.update} 筆`
    );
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
