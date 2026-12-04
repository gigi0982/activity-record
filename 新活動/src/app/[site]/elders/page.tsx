import Link from 'next/link';
import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { normalizePage } from '@/lib/pagination';
import { Pagination } from '@/components/Pagination';
import {
  normalizeAdlAssessmentRecords,
  normalizeCdrAssessmentRecords,
  normalizeIadlAssessmentRecords,
} from '@/lib/elder-assessment';
import {
  hasSignedDocumentSummaryForYear,
  latestSignedDocumentSummary,
  normalizeSignedDocumentSummaries,
  type SignedDocumentSummary,
  SERVICE_APPLICATION_DOCUMENT_TYPE,
} from '@/lib/elder-signed-documents';
import { FileSpreadsheet, Search, SlidersHorizontal, UserPlus, Users } from 'lucide-react';
import { ElderList, type ElderListItem } from './ElderList';
import { requirePageUser } from '@/lib/session';
import { todayTW } from '@/lib/utils';

const PAGE_SIZE = 10;
const SIGNED_TARGET_TYPES = [
  'elder.service_application_signed_pdf',
  'elder.service_application_photo_upload',
  'elder.signed_document_upload',
];
const FILTERS = new Set([
  'all', 'selfFunded', 'foreign', 'bd03', 'welfare', 'lineBound',
  'customFee', 'familyMissing', 'signaturePending', 'signatureDone',
]);

export default async function EldersPage({
  params,
  searchParams,
}: {
  params: Promise<{ site: string }>;
  searchParams: Promise<{ q?: string; filter?: string; page?: string }>;
}) {
  await requirePageUser();
  const { site: siteId } = await params;
  const sp = await searchParams;
  const query = String(sp.q || '').trim().slice(0, 100);
  const filter = FILTERS.has(String(sp.filter)) ? String(sp.filter) : 'all';
  const requestedPage = normalizePage(sp.page);
  const and: Prisma.ElderWhereInput[] = [];

  if (query) {
    and.push({
      OR: [
        { name: { contains: query, mode: 'insensitive' } },
        { caseNumber: { contains: query, mode: 'insensitive' } },
        { gender: { contains: query, mode: 'insensitive' } },
        { welfareStatus: { contains: query, mode: 'insensitive' } },
        { caseSource: { contains: query, mode: 'insensitive' } },
        { followUpHospital: { contains: query, mode: 'insensitive' } },
        { emergencyContact: { path: ['name'], string_contains: query, mode: 'insensitive' } },
        { emergencyContact: { path: ['phone'], string_contains: query, mode: 'insensitive' } },
        { staticInterests: { has: query } },
        { dynamicInterests: { has: query } },
      ],
    });
  }

  if (filter === 'selfFunded') and.push({ isSelfFunded: true });
  if (filter === 'foreign') and.push({ isForeign: true });
  if (filter === 'bd03') and.push({ bd03Quota: { not: null } });
  if (filter === 'welfare') and.push({ welfareStatus: { not: null } });
  if (filter === 'lineBound') and.push({ lineBindings: { some: { isActive: true } } });
  if (filter === 'customFee') {
    and.push({ feeOverrides: { not: Prisma.AnyNull } }, { NOT: { feeOverrides: { equals: {} } } });
  }
  if (filter === 'familyMissing') {
    and.push({
      OR: [
        { emergencyContact: { equals: Prisma.AnyNull } },
        { emergencyContact: { path: ['name'], equals: Prisma.AnyNull } },
        { emergencyContact: { path: ['name'], equals: '' } },
      ],
    });
  }

  if (filter === 'signaturePending' || filter === 'signatureDone') {
    const signedRows = await prisma.auditLog.findMany({
      where: { siteId, targetType: { in: SIGNED_TARGET_TYPES }, targetId: { not: null } },
      select: { targetId: true },
      distinct: ['targetId'],
    });
    const signedIds = signedRows.flatMap((row) => row.targetId ? [row.targetId] : []);
    and.push({ id: filter === 'signatureDone' ? { in: signedIds } : { notIn: signedIds } });
  }

  const where: Prisma.ElderWhereInput = {
    siteId,
    isActive: true,
    ...(and.length > 0 ? { AND: and } : {}),
  };
  const total = await prisma.elder.count({ where });
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const page = Math.min(requestedPage, totalPages);
  const elders = await prisma.elder.findMany({
    where,
      select: {
        id: true,
        name: true,
        gender: true,
        caseNumber: true,
        intakeDate: true,
        diagnosisDate: true,
        welfareStatus: true,
        bd03Quota: true,
        staticInterests: true,
        dynamicInterests: true,
        caseSource: true,
        followUpHospital: true,
        emergencyContact: true,
        feeOverrides: true,
        isSelfFunded: true,
        isForeign: true,
        isLivingAlone: true,
        cdrAssessmentRecords: true,
        adlAssessmentRecords: true,
        iadlAssessmentRecords: true,
        lineBindings: {
          where: { isActive: true },
          select: {
            id: true,
          },
          take: 1,
        },
      },
      orderBy: { name: 'asc' },
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
    });
  const currentYear = Number(todayTW().slice(0, 4));
  const elderIds = elders.map((elder) => elder.id);
  const signedApplicationLogs =
    elderIds.length > 0
      ? // 簽名照片(base64)存在 metadata 內，清單只需要「型別/簽名日期」，
        // 因此在 SQL 端就把照片剝除，只回傳輕量摘要，避免整包影像傳出。
        await prisma.$queryRaw<
          { targetType: string; targetId: string; createdAt: Date; summary: unknown }[]
        >`
          SELECT
            target_type AS "targetType",
            target_id   AS "targetId",
            created_at  AS "createdAt",
            (
              SELECT jsonb_agg(jsonb_build_object(
                'documentType', elem->'documentType',
                'signedAt',     elem->'signedAt',
                'photoCount',   jsonb_array_length(COALESCE(elem->'photos', '[]'::jsonb))
              ))
              FROM jsonb_array_elements(
                -- 單筆上傳存成物件、舊資料可能是陣列，兩種都要能解析。
                CASE jsonb_typeof(metadata)
                  WHEN 'array' THEN metadata
                  WHEN 'object' THEN jsonb_build_array(metadata)
                  ELSE '[]'::jsonb
                END
              ) elem
            ) AS summary
          FROM audit_logs
          WHERE site_id = ${siteId}
            AND target_type = ANY(${SIGNED_TARGET_TYPES}::text[])
            AND target_id = ANY(${elderIds}::text[])
          ORDER BY created_at DESC
        `
      : [];
  const signedPdfDateByElderId = new Map<string, string>();
  const uploadedSignedRecordsByElderId = new Map<string, SignedDocumentSummary[]>();
  for (const log of signedApplicationLogs) {
    if (!log.targetId) continue;
    if (log.targetType === 'elder.service_application_signed_pdf') {
      if (signedPdfDateByElderId.has(log.targetId)) continue;
      signedPdfDateByElderId.set(log.targetId, todayTW(log.createdAt));
      continue;
    }
    const current = uploadedSignedRecordsByElderId.get(log.targetId) || [];
    uploadedSignedRecordsByElderId.set(log.targetId, [
      ...current,
      ...normalizeSignedDocumentSummaries(log.summary),
    ]);
  }
  const elderItems: ElderListItem[] = elders.map((elder) => {
    const emergency =
      (elder.emergencyContact as { name?: string; phone?: string; relation?: string } | null) || {};
    const feeOverrides =
      (elder.feeOverrides as Record<string, unknown> | null) || {};
    const latestCdr = normalizeCdrAssessmentRecords(elder.cdrAssessmentRecords)[0] || null;
    const latestAdl = normalizeAdlAssessmentRecords(elder.adlAssessmentRecords)[0] || null;
    const latestIadl = normalizeIadlAssessmentRecords(elder.iadlAssessmentRecords)[0] || null;
    const signedDocumentRecords = uploadedSignedRecordsByElderId.get(elder.id) || [];
    const latestUploadedSignedDocument =
      latestSignedDocumentSummary(signedDocumentRecords, SERVICE_APPLICATION_DOCUMENT_TYPE);
    const latestSignedPdfDate = signedPdfDateByElderId.get(elder.id) || null;
    const signedApplicationDate =
      latestUploadedSignedDocument && latestSignedPdfDate
        ? latestUploadedSignedDocument.signedAt > latestSignedPdfDate
          ? latestUploadedSignedDocument.signedAt
          : latestSignedPdfDate
        : latestUploadedSignedDocument?.signedAt || latestSignedPdfDate;
    const hasCurrentYearSignedDocument =
      Boolean(latestSignedPdfDate?.startsWith(`${currentYear}-`)) ||
      hasSignedDocumentSummaryForYear(signedDocumentRecords, SERVICE_APPLICATION_DOCUMENT_TYPE, currentYear);

    return {
      id: elder.id,
      name: elder.name,
      gender: elder.gender,
      caseNumber: elder.caseNumber,
      intakeDate: elder.intakeDate ? elder.intakeDate.toISOString().split('T')[0] : null,
      diagnosisDate: elder.diagnosisDate ? elder.diagnosisDate.toISOString().split('T')[0] : null,
      welfareStatus: elder.welfareStatus,
      bd03Quota: elder.bd03Quota === null ? null : Number(elder.bd03Quota),
      staticInterests: elder.staticInterests,
      dynamicInterests: elder.dynamicInterests,
      caseSource: elder.caseSource,
      followUpHospital: elder.followUpHospital,
      isSelfFunded: elder.isSelfFunded,
      isForeign: elder.isForeign,
      isLivingAlone: elder.isLivingAlone,
      emergencyName: emergency.name || null,
      emergencyPhone: emergency.phone || null,
      emergencyRelation: emergency.relation || null,
      hasFeeOverride: Object.keys(feeOverrides).length > 0,
      hasLineBinding: elder.lineBindings.length > 0,
      latestCdrLevel: latestCdr?.level || null,
      latestCdrDate: latestCdr?.assessedAt || null,
      latestAdlScore: latestAdl?.score ?? null,
      latestAdlDate: latestAdl?.assessedAt || null,
      latestIadlScore: latestIadl?.score ?? null,
      latestIadlDate: latestIadl?.assessedAt || null,
      hasSignedServiceApplication: hasCurrentYearSignedDocument,
      signedServiceApplicationDate: signedApplicationDate,
    };
  });

  return (
    <div className="safe-area-x mx-auto max-w-6xl py-4 sm:py-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 sm:mb-6">
        <h1 className="text-xl font-bold text-gray-800 flex items-center gap-2">
          <Users className="w-5 h-5 text-emerald-600" />
          長者名單・個案主檔
        </h1>
        <div className="flex flex-wrap gap-2">
          <Link
            href={`/${siteId}/elders/assessment-scales`}
            className="flex min-h-11 items-center gap-2 rounded-lg border border-emerald-200 bg-white px-4 py-2 text-sm font-medium text-emerald-700 transition hover:bg-emerald-50"
          >
            <FileSpreadsheet className="w-4 h-4" />
            據點評估
          </Link>
          <Link
            href={`/${siteId}/elders/import`}
            className="flex min-h-11 items-center gap-2 rounded-lg border border-emerald-200 bg-white px-4 py-2 text-sm font-medium text-emerald-700 transition hover:bg-emerald-50"
          >
            <FileSpreadsheet className="w-4 h-4" />
            匯入 Excel
          </Link>
          <Link
            href={`/${siteId}/elders/new`}
            className="flex min-h-11 items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-emerald-700"
          >
            <UserPlus className="w-4 h-4" />
            新增
          </Link>
        </div>
      </div>

      <div className="mb-4 rounded-2xl border border-emerald-100 bg-emerald-50/70 p-4 text-sm text-emerald-900">
        <div className="font-semibold">欄位重整原則</div>
        <p className="mt-1 text-emerald-800">
          長者名單只放新個案建檔、工作史、動靜態興趣與目前摘要；CDR、CMS、NPI、診斷書等定期評估改到「據點評估」集中查看。
        </p>
      </div>

      <form className="mb-4 grid gap-2 rounded-xl border border-gray-100 bg-white p-3 shadow-sm md:grid-cols-[1fr_auto_auto]">
        <label className="relative block">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
          <input
            type="search"
            name="q"
            defaultValue={query}
            placeholder="搜尋姓名、編號、身份、興趣或家屬聯絡..."
            aria-label="搜尋長者"
            className="min-h-11 w-full rounded-lg border border-gray-300 bg-white py-2 pl-9 pr-3 text-sm"
          />
        </label>
        <label className="relative block min-w-[11rem]">
          <SlidersHorizontal className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
          <select
            name="filter"
            defaultValue={filter}
            aria-label="篩選長者"
            className="min-h-11 w-full rounded-lg border border-gray-300 bg-white py-2 pl-9 pr-3 text-sm"
          >
            <option value="all">全部長者</option>
            <option value="bd03">已設定 BD03</option>
            <option value="welfare">已設定身份別</option>
            <option value="selfFunded">自費長者</option>
            <option value="foreign">外籍照顧者</option>
            <option value="lineBound">已綁定 LINE</option>
            <option value="customFee">有個別費率</option>
            <option value="familyMissing">未填緊急聯絡人</option>
            <option value="signaturePending">待家屬簽名</option>
            <option value="signatureDone">已完成簽名 PDF</option>
          </select>
        </label>
        <button type="submit" className="min-h-11 rounded-lg border bg-white px-4 py-2 text-sm hover:bg-gray-50">
          查詢
        </button>
      </form>

      {elders.length === 0 ? (
        <div className="bg-white rounded-xl p-12 text-center shadow-sm">
          <Users className="w-12 h-12 text-gray-300 mx-auto mb-3" />
          <p className="text-gray-500 text-sm">
            {query || filter !== 'all' ? '找不到符合條件的長者' : '尚無長者資料'}
          </p>
        </div>
      ) : (
        <ElderList siteId={siteId} elders={elderItems} />
      )}

      {total > 0 ? (
        <p className="mt-6 text-center text-xs text-gray-500">
          顯示第 {(page - 1) * PAGE_SIZE + 1}–{Math.min(page * PAGE_SIZE, total)} 位，共 {total} 位長者
        </p>
      ) : null}
      <Pagination
        pathname={`/${siteId}/elders`}
        params={{ ...(query ? { q: query } : {}), ...(filter !== 'all' ? { filter } : {}) }}
        page={page}
        totalPages={totalPages}
      />
    </div>
  );
}
