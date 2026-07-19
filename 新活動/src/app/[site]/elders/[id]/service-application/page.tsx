import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft, FileSignature } from 'lucide-react';
import { getSiteConfig } from '@/config/sites';
import { PrintButton } from '@/components/PrintButton';
import { formatDateInput } from '@/lib/date-utils';
import { prisma } from '@/lib/prisma';
import {
  SERVICE_APPLICATION_PDF_URL,
} from '@/lib/service-application';
import { ServiceApplicationForm } from './ServiceApplicationForm';

export default async function ServiceApplicationPage({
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
      gender: true,
      birthDate: true,
      caseNumber: true,
      intakeDate: true,
      diagnosisDate: true,
      followUpHospital: true,
      emergencyContact: true,
    },
  });

  if (!elder || elder.siteId !== siteId) notFound();
  const elderId = elder.id;

  const emergency = (elder.emergencyContact as { name?: string; phone?: string; relation?: string } | null) || {};
  const elderSeed = {
    name: elder.name,
    gender: elder.gender || '',
    birthDate: formatDateInput(elder.birthDate),
    caseNumber: elder.caseNumber || '',
    intakeDate: formatDateInput(elder.intakeDate),
    diagnosisDate: formatDateInput(elder.diagnosisDate),
    followUpHospital: elder.followUpHospital || '',
    emergencyName: emergency.name || '',
    emergencyPhone: emergency.phone || '',
    emergencyRelation: emergency.relation || '',
  };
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
        <PrintButton label="匯出 PDF" />
      </div>

      <section className="rounded-2xl border border-gray-100 bg-white shadow-sm print:rounded-none print:border-0 print:shadow-none">
        <div className="border-b border-gray-100 px-5 py-5 sm:px-6">
          <div className="flex items-start gap-3">
            <div className="rounded-xl bg-emerald-50 p-3 text-emerald-700">
              <FileSignature className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-2xl font-bold text-gray-900">{siteConfig.name}服務使用規範暨服務申請表</h1>
              <p className="mt-1 text-sm text-gray-500">
                現場可直接拿平板給家屬閱讀與簽名，完成後一鍵匯出 PDF，方便夾附到紙本病歷本。
              </p>
            </div>
          </div>
        </div>

        <ServiceApplicationForm
          siteId={siteId}
          elderId={elderId}
          siteName={siteConfig.name}
          elder={elderSeed}
          pdfUrl={SERVICE_APPLICATION_PDF_URL}
        />
      </section>
    </div>
  );
}
