import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft, FileSignature } from 'lucide-react';
import { getSiteConfig } from '@/config/sites';
import { prisma } from '@/lib/prisma';
import { AttachmentPdf2Form } from './AttachmentPdf2Form';

export default async function AttachmentPdf2Page({
  params,
}: {
  params: Promise<{ site: string; id: string }>;
}) {
  const { site: siteId, id } = await params;
  const siteConfig = getSiteConfig(siteId);
  if (!siteConfig) notFound();

  const elder = await prisma.elder.findUnique({
    where: { id },
    select: {
      id: true,
      siteId: true,
      name: true,
      emergencyContact: true,
    },
  });

  if (!elder || elder.siteId !== siteId) notFound();
  const emergency = (elder.emergencyContact as { name?: string; relation?: string } | null) || {};

  return (
    <div className="safe-area-x mx-auto max-w-5xl py-4 sm:py-5 print:max-w-none print:bg-white print:p-0">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link
          href={`/${siteId}/elders/${id}`}
          className="inline-flex items-center gap-1 text-sm text-gray-600 hover:text-gray-800"
        >
          <ArrowLeft className="h-4 w-4" />
          返回長者資料
        </Link>
      </div>

      <section className="rounded-2xl border border-gray-100 bg-white shadow-sm print:rounded-none print:border-0 print:shadow-none">
        <div className="border-b border-gray-100 px-5 py-5 sm:px-6">
          <div className="flex items-start gap-3">
            <div className="rounded-xl bg-emerald-50 p-3 text-emerald-700">
              <FileSignature className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-2xl font-bold text-gray-900">{siteConfig.name}服務使用說明暨同意書</h1>
              <p className="mt-1 text-sm text-gray-500">
                家屬可直接在平板簽名，完成後一鍵匯出 PDF，方便夾附到紙本病歷本。
              </p>
            </div>
          </div>
        </div>

        <AttachmentPdf2Form
          siteId={siteId}
          elderId={elder.id}
          elderName={elder.name}
          defaultSignerName={emergency.name || elder.name}
          defaultSignerRelation={emergency.relation || ''}
        />
      </section>
    </div>
  );
}
