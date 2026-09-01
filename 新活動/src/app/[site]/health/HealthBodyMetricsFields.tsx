'use client';

import { useState } from 'react';
import { calculateBmi } from '@/lib/health-metrics';

export function HealthBodyMetricsFields({
  defaultHeight,
  defaultWeight,
}: {
  defaultHeight?: string;
  defaultWeight?: string;
}) {
  const [height, setHeight] = useState(defaultHeight || '');
  const [weight, setWeight] = useState(defaultWeight || '');
  const bmi = calculateBmi(Number(weight), Number(height));

  return (
    <div className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-3">
      <label htmlFor="height" className="block">
        <span className="mb-1 block text-sm font-medium text-gray-700">身高 cm（選填）</span>
        <input
          id="height"
          name="height"
          type="number"
          min="0.1"
          max="9999.9"
          step="0.1"
          inputMode="decimal"
          value={height}
          onChange={(event) => setHeight(event.currentTarget.value)}
          placeholder="例如 160"
          className="min-h-11 w-full rounded-xl border border-gray-300 px-4 py-3 text-xl font-semibold text-gray-900 focus:border-rose-500 focus-visible:ring-2 focus-visible:ring-rose-500/30"
        />
      </label>
      <label htmlFor="weight" className="block">
        <span className="mb-1 block text-sm font-medium text-gray-700">體重 kg（選填）</span>
        <input
          id="weight"
          name="weight"
          type="number"
          min="0.1"
          max="9999.9"
          step="0.1"
          inputMode="decimal"
          value={weight}
          onChange={(event) => setWeight(event.currentTarget.value)}
          placeholder="例如 60"
          className="min-h-11 w-full rounded-xl border border-gray-300 px-4 py-3 text-xl font-semibold text-gray-900 focus:border-rose-500 focus-visible:ring-2 focus-visible:ring-rose-500/30"
        />
      </label>
      <div className="col-span-2 rounded-xl border border-rose-100 bg-rose-50 px-4 py-3 md:col-span-1">
        <div className="text-sm font-medium text-rose-800">BMI（自動計算）</div>
        <output
          htmlFor="height weight"
          aria-live="polite"
          aria-label={bmi === null ? 'BMI 尚未計算' : `BMI ${bmi.toFixed(1)}`}
          className="mt-1 block text-2xl font-bold tabular-nums text-rose-700"
        >
          {bmi === null ? '—' : bmi.toFixed(1)}
        </output>
        <p className="mt-1 text-xs text-rose-700">{bmi === null ? '請輸入身高與體重' : '依本次量測值計算'}</p>
      </div>
    </div>
  );
}
