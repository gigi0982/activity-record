import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { ImportElderForm } from './ImportElderForm';
import { commitElderImport, previewElderImport } from './actions';
import { initialImportState } from './state';

export default async function ImportEldersPage({ params }: { params: Promise<{ site: string }> }) {
  const { site: siteId } = await params;
  const previewAction = previewElderImport.bind(null, siteId);
  const commitAction = commitElderImport.bind(null, siteId);

  return (
    <div className="safe-area-x mx-auto max-w-6xl py-4 sm:py-5">
      <Link
        href={`/${siteId}/elders`}
        className="mb-4 inline-flex items-center gap-1 text-sm text-gray-600 hover:text-gray-800"
      >
        <ArrowLeft className="h-4 w-4" />
        返回長者名單
      </Link>
      <div className="mb-5">
        <h1 className="text-xl font-bold text-gray-800">批次匯入長者名單</h1>
        <p className="mt-1 text-sm text-gray-500">
          上傳 Excel 後先預覽，確認無誤再寫入長者名單；身分證字號不會被匯入。
        </p>
      </div>
      <ImportElderForm
        siteId={siteId}
        initialState={initialImportState}
        previewAction={previewAction}
        commitAction={commitAction}
      />
    </div>
  );
}
