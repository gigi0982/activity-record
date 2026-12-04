import { prisma } from '@/lib/prisma';
import {
  normalizeSignedDocumentRecords,
  normalizeSignedDocumentSummaries,
  type SignedDocumentRecord,
  type SignedDocumentSummary,
} from '@/lib/elder-signed-documents';

const SIGNED_TARGET_TYPES = ['elder.service_application_photo_upload', 'elder.signed_document_upload'];

/** 每種文件畫面最多展示幾筆歷次補登（含照片）。 */
export const SIGNED_DOCUMENT_DISPLAY_LIMIT = 3;

// 單筆上傳存成物件、舊資料可能是陣列，兩種都要能展開成單筆紀錄。
const ELEMENTS_SQL = `
  jsonb_array_elements(
    CASE jsonb_typeof(metadata)
      WHEN 'array' THEN metadata
      WHEN 'object' THEN jsonb_build_array(metadata)
      ELSE '[]'::jsonb
    END
  )`;

/**
 * 讀取一位長者的簽名文件：
 * - summaries：所有紀錄的「型別＋簽署日」，照片完全留在資料庫端，用來判斷各類文件今年是否已補登。
 * - records：每種文件各取最新幾筆（含照片），只用來展示歷次補登。
 *
 * 年度狀態不能從 records 推，否則別種文件上傳得多時，舊的那一種會被擠出清單而誤判成「待補登」。
 */
export async function loadElderSignedDocuments(siteId: string, elderId: string) {
  const [summaryRows, recordRows] = await Promise.all([
    prisma.$queryRawUnsafe<{ summary: unknown }[]>(
      `SELECT jsonb_build_object(
                'documentType', elem->'documentType',
                'signedAt',     elem->'signedAt',
                'photoCount',   jsonb_array_length(COALESCE(elem->'photos', '[]'::jsonb))
              ) AS summary
         FROM audit_logs, ${ELEMENTS_SQL} AS elem
        WHERE site_id = $1 AND target_id = $2::text AND target_type = ANY($3::text[])`,
      siteId,
      elderId,
      SIGNED_TARGET_TYPES
    ),
    prisma.$queryRawUnsafe<{ record: unknown }[]>(
      `SELECT record FROM (
         SELECT elem AS record,
                row_number() OVER (
                  PARTITION BY elem->>'documentType'
                  ORDER BY elem->>'signedAt' DESC, elem->>'uploadedAt' DESC
                ) AS rn
           FROM audit_logs, ${ELEMENTS_SQL} AS elem
          WHERE site_id = $1 AND target_id = $2::text AND target_type = ANY($3::text[])
            AND jsonb_array_length(COALESCE(elem->'photos', '[]'::jsonb)) > 0
       ) ranked
       WHERE rn <= $4`,
      siteId,
      elderId,
      SIGNED_TARGET_TYPES,
      SIGNED_DOCUMENT_DISPLAY_LIMIT
    ),
  ]);

  const summaries: SignedDocumentSummary[] = normalizeSignedDocumentSummaries(summaryRows.map((row) => row.summary));
  const records: SignedDocumentRecord[] = normalizeSignedDocumentRecords(recordRows.map((row) => row.record));
  return { summaries, records };
}
