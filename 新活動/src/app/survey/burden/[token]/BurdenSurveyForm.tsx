'use client';

import { useState } from 'react';
import { calcBurdenLevel, burdenLevelBadgeClass } from '@/lib/caregiver-burden';

type Props = {
  token: string;
  elderName: string;
  questions: string[];
  options: { value: number; label: string }[];
  lastOptions: { value: number; label: string }[];
};

export function BurdenSurveyForm({ token, elderName, questions, options, lastOptions }: Props) {
  const [answers, setAnswers] = useState<(number | null)[]>(Array(questions.length).fill(null));
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [finalScore, setFinalScore] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const allAnswered = answers.every((a) => a !== null);
  const totalScore = answers.every((a) => a !== null)
    ? (answers as number[]).reduce((sum, a) => sum + a, 0)
    : null;

  function setAnswer(index: number, value: number) {
    setAnswers((prev) => {
      const next = [...prev];
      next[index] = value;
      return next;
    });
  }

  async function handleSubmit() {
    if (!allAnswered) return;
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch('/api/survey/burden/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, answers, note }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.message || '送出失敗，請重試');
      }
      const data = await res.json();
      setFinalScore(data.totalScore);
      setSubmitted(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : '送出失敗，請重試');
    } finally {
      setSubmitting(false);
    }
  }

  if (submitted && finalScore !== null) {
    const level = calcBurdenLevel(finalScore);
    return (
      <div className="rounded-2xl bg-white p-8 shadow-sm text-center">
        <div className="mb-4 text-5xl">✅</div>
        <h2 className="mb-2 text-xl font-bold text-gray-800">填寫完成，感謝您！</h2>
        <p className="text-sm text-gray-500 mb-6">
          您的量表結果已送出，工作人員將會查看並提供後續支持。
        </p>
        <div className="rounded-xl bg-orange-50 border border-orange-200 p-5 text-left">
          <div className="flex items-center justify-between mb-3">
            <span className="text-sm font-medium text-gray-600">您的總分</span>
            <span className="text-3xl font-bold text-orange-700">{finalScore} 分</span>
          </div>
          <div className="flex items-center gap-2 mb-3">
            <span className={`rounded-full border px-3 py-1 text-sm font-semibold ${burdenLevelBadgeClass(level.color)}`}>
              {level.level}（{level.range}）
            </span>
          </div>
          <p className="text-sm text-gray-700 mb-1">{level.description}</p>
          <p className="text-xs text-gray-500 mt-2">建議：{level.suggestion}</p>
        </div>
        <p className="mt-5 text-xs text-gray-400">
          填寫對象：{elderName}。若有問題請聯繫您的據點工作人員。
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {questions.map((question, index) => {
        const opts = index === questions.length - 1 ? lastOptions : options;
        const answered = answers[index] !== null;
        return (
          <div
            key={index}
            className={`rounded-2xl bg-white p-5 shadow-sm border-l-4 ${
              answered ? 'border-orange-400' : 'border-gray-200'
            }`}
          >
            <div className="mb-3 flex items-start gap-2">
              <span className="shrink-0 rounded-full bg-orange-100 px-2 py-0.5 text-xs font-bold text-orange-700">
                {index + 1}
              </span>
              <p className="text-sm font-medium text-gray-800">{question}</p>
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
              {opts.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setAnswer(index, opt.value)}
                  className={`rounded-lg border px-3 py-2 text-xs font-medium transition-colors ${
                    answers[index] === opt.value
                      ? 'border-orange-400 bg-orange-500 text-white'
                      : 'border-gray-200 bg-gray-50 text-gray-700 hover:bg-orange-50 hover:border-orange-300'
                  }`}
                >
                  <span className="block text-center font-bold">{opt.value}</span>
                  <span className="block text-center">{opt.label}</span>
                </button>
              ))}
            </div>
          </div>
        );
      })}

      {/* Progress indicator */}
      <div className="rounded-xl bg-white p-4 shadow-sm">
        <div className="mb-2 flex items-center justify-between text-sm">
          <span className="text-gray-600">
            已作答 {answers.filter((a) => a !== null).length} / {questions.length} 題
          </span>
          {totalScore !== null && (
            <span className="font-semibold text-orange-700">目前總分：{totalScore} 分</span>
          )}
        </div>
        <div className="h-2 rounded-full bg-gray-100">
          <div
            className="h-2 rounded-full bg-orange-400 transition-all"
            style={{
              width: `${(answers.filter((a) => a !== null).length / questions.length) * 100}%`,
            }}
          />
        </div>
      </div>

      {/* Optional note */}
      <div className="rounded-xl bg-white p-4 shadow-sm">
        <label className="mb-1 block text-sm font-medium text-gray-700">
          補充說明（選填）
        </label>
        <textarea
          value={note}
          onChange={(e) => setNote(e.target.value)}
          rows={3}
          placeholder="如有想補充的照顧情形或心聲，歡迎填寫..."
          className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-orange-300"
        />
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          ⚠️ {error}
        </div>
      )}

      <button
        type="button"
        onClick={handleSubmit}
        disabled={!allAnswered || submitting}
        className="w-full rounded-xl bg-orange-500 py-4 text-base font-bold text-white shadow hover:bg-orange-600 disabled:opacity-50 transition-colors"
      >
        {submitting ? '送出中…' : allAnswered ? '送出量表' : `還有 ${answers.filter((a) => a === null).length} 題未作答`}
      </button>
    </div>
  );
}
