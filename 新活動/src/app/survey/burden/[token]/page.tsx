import { prisma } from '@/lib/prisma';
import { notFound } from 'next/navigation';
import { ZBI_QUESTIONS, ZBI_OPTIONS, ZBI_LAST_OPTIONS } from '@/lib/caregiver-burden';
import { BurdenSurveyForm } from './BurdenSurveyForm';

export default async function BurdenSurveyPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const survey = await prisma.caregiverBurdenSurvey.findUnique({ where: { token } });
  if (!survey) notFound();

  if (survey.submittedAt) {
    const answers = Array.isArray(survey.answers) ? (survey.answers as number[]) : [];
    const score = survey.totalScore ?? answers.reduce((a, b) => a + b, 0);
    return (
      <div className="min-h-screen bg-gradient-to-br from-orange-50 to-amber-50 py-10 px-4">
        <div className="mx-auto max-w-lg rounded-2xl bg-white p-8 shadow-sm text-center">
          <div className="mb-4 text-5xl">✅</div>
          <h1 className="mb-2 text-xl font-bold text-gray-800">量表已填寫完成</h1>
          <p className="text-gray-600 mb-4">感謝您完成照顧者負荷量表，您的填寫結果已送出。</p>
          <div className="rounded-xl bg-orange-50 border border-orange-200 p-4 text-orange-800">
            <div className="text-sm font-medium">填寫日期</div>
            <div className="text-lg font-bold">
              {survey.submittedAt.toLocaleDateString('zh-TW', { timeZone: 'Asia/Taipei' })}
            </div>
            <div className="mt-2 text-sm font-medium">總分</div>
            <div className="text-2xl font-bold">{score} 分</div>
          </div>
          <p className="mt-4 text-xs text-gray-500">若有任何問題，請聯繫您的據點工作人員。</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-orange-50 to-amber-50 py-10 px-4">
      <div className="mx-auto max-w-2xl">
        <div className="mb-6 rounded-2xl bg-white p-6 shadow-sm">
          <div className="mb-1 flex items-center gap-2">
            <span className="text-2xl">📋</span>
            <h1 className="text-xl font-bold text-gray-800">照顧者負荷量表</h1>
          </div>
          <p className="text-sm text-gray-500">
            本量表為「Zarit 照顧者負荷量表」（ZBI）22 題版，用於了解照顧者的負荷程度。
            填寫約需 5–10 分鐘，請依照您<strong>最近一個月</strong>的實際感受作答。
          </p>
          <div className="mt-3 rounded-lg bg-orange-50 border border-orange-100 px-4 py-2 text-xs text-orange-800">
            填寫對象：<strong>{survey.elderName}</strong> 的照顧者
          </div>
        </div>

        <BurdenSurveyForm
          token={token}
          elderName={survey.elderName}
          questions={ZBI_QUESTIONS as unknown as string[]}
          options={ZBI_OPTIONS as unknown as { value: number; label: string }[]}
          lastOptions={ZBI_LAST_OPTIONS as unknown as { value: number; label: string }[]}
        />
      </div>
    </div>
  );
}
