'use client';

import { useState, useTransition } from 'react';
import { Link2, CheckCircle2, Clock, Copy, ExternalLink } from 'lucide-react';
import { generateBurdenSurveyLink } from '../actions';

export function GenerateLinkButton({
  siteId,
  elderId,
  elderName,
}: {
  siteId: string;
  elderId: string;
  elderName: string;
}) {
  const [link, setLink] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function generate() {
    setError(null);
    startTransition(async () => {
      try {
        const { token } = await generateBurdenSurveyLink(siteId, elderId);
        const url = `${window.location.origin}/survey/burden/${token}`;
        setLink(url);
      } catch (e) {
        setError(e instanceof Error ? e.message : '產生連結失敗');
      }
    });
  }

  async function copyLink() {
    if (!link) return;
    await navigator.clipboard.writeText(link);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  if (link) {
    return (
      <div className="mt-2 space-y-2">
        <div className="rounded-lg border border-orange-200 bg-orange-50 p-3">
          <p className="mb-1 text-xs font-medium text-orange-800">量表連結（請複製後傳送給照顧者）</p>
          <div className="flex items-center gap-2">
            <input
              readOnly
              value={link}
              className="min-w-0 flex-1 rounded border border-orange-200 bg-white px-2 py-1 text-xs text-gray-700"
            />
            <button
              type="button"
              onClick={copyLink}
              className="shrink-0 rounded-lg border border-orange-300 bg-white px-2 py-1 text-xs font-medium text-orange-700 hover:bg-orange-100"
            >
              {copied ? <CheckCircle2 className="h-3.5 w-3.5 text-green-600" /> : <Copy className="h-3.5 w-3.5" />}
            </button>
            <a
              href={link}
              target="_blank"
              rel="noreferrer"
              className="shrink-0 rounded-lg border border-orange-300 bg-white px-2 py-1 text-xs font-medium text-orange-700 hover:bg-orange-100"
            >
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          </div>
        </div>
        <button
          type="button"
          onClick={generate}
          className="text-xs text-gray-500 underline hover:text-gray-700"
        >
          再產生一個新連結
        </button>
      </div>
    );
  }

  return (
    <div className="mt-2">
      {error && <p className="mb-1 text-xs text-red-600">⚠️ {error}</p>}
      <button
        type="button"
        onClick={generate}
        disabled={isPending}
        className="inline-flex items-center gap-1.5 rounded-lg border border-orange-200 bg-orange-50 px-3 py-1.5 text-xs font-medium text-orange-700 hover:bg-orange-100 disabled:opacity-50"
      >
        {isPending ? (
          <Clock className="h-3.5 w-3.5 animate-spin" />
        ) : (
          <Link2 className="h-3.5 w-3.5" />
        )}
        {isPending ? '產生中…' : `產生量表連結（${elderName}）`}
      </button>
    </div>
  );
}
