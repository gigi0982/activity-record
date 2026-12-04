import Link from 'next/link';
import {
  Heart,
  AlertTriangle,
  Trash2,
  CheckCircle2,
  ClipboardCheck,
  TabletSmartphone,
} from 'lucide-react';
import { prisma } from '@/lib/prisma';
import { BackLink } from '@/components/BackLink';
import { calculateBmi, hasHealthMeasurement, normalizeHealthHistoryElderId, toHealthValues } from '@/lib/health-metrics';
import { returnFormError } from '@/lib/form-error';
import { ActionForm } from '@/components/ActionForm';
import { getCheckedInElderIds } from '@/lib/quick-registration';
import { todayTW } from '@/lib/utils';
import { SubmitButton } from '@/components/SubmitButton';
import { createHealthRecord, deleteHealthRecord } from './actions';
import { HealthBodyMetricsFields } from './HealthBodyMetricsFields';
import { HealthTimeControls } from './HealthTimeControls';
import { requirePageUser } from '@/lib/session';

function parseDateInput(dateText: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateText)) return null;
  const [year, month, day] = dateText.split('-').map(Number);
  const candidate = new Date(Date.UTC(year, month - 1, day));
  if (
    candidate.getUTCFullYear() !== year ||
    candidate.getUTCMonth() !== month - 1 ||
    candidate.getUTCDate() !== day
  ) {
    return null;
  }
  return candidate;
}

function hasAbnormal(record?: {
  bpStatus: string | null;
  tempStatus: string | null;
}) {
  return !!(
    record &&
    ((record.bpStatus && record.bpStatus !== '正常') ||
      (record.tempStatus && record.tempStatus !== '正常'))
  );
}

const HEALTH_GUIDE_STEPS = [
  '依名單逐位量測',
  '輸入血壓、體重與身高',
  'BMI 自動計算',
  '儲存後自動跳下一位',
] as const;

export default async function HealthPage({
  params,
  searchParams,
}: {
  params: Promise<{ site: string }>;
  searchParams: Promise<{
    elder?: string;
    historyElder?: string;
    date?: string;
    slot?: string;
    saved?: string;
    empty?: string;
  }>;
}) {
  await requirePageUser();
  const { site: siteId } = await params;
  const sp = await searchParams;
  const selectedDate = parseDateInput(sp.date || '') ? sp.date || todayTW() : todayTW();
  const selectedSlot = sp.slot === '下午' ? '下午' : '上午';
  const selectedDateValue = parseDateInput(selectedDate);
  const requestedHistoryElderId = normalizeHealthHistoryElderId(sp.historyElder);
  if (!selectedDateValue) throw new Error('日期格式錯誤');

  const [attendanceActivities, slotRecords, records, allSiteElders] = await Promise.all([
    prisma.activity.findMany({
      where: { siteId, date: selectedDateValue, time: selectedSlot },
      select: {
        time: true,
        createdBy: true,
        participants: { select: { elderId: true, notes: true } },
      },
    }),
    prisma.healthRecord.findMany({
      where: { siteId, date: selectedDateValue, time: selectedSlot },
      select: {
        id: true,
        elderId: true,
        systolic: true,
        diastolic: true,
        pulse: true,
        temperature: true,
        weight: true,
        height: true,
        bpStatus: true,
        tempStatus: true,
        notes: true,
      },
      orderBy: { createdAt: 'desc' },
    }),
    prisma.healthRecord.findMany({
      where: { siteId, ...(requestedHistoryElderId ? { elderId: requestedHistoryElderId } : {}) },
      select: {
        id: true,
        date: true,
        time: true,
        systolic: true,
        diastolic: true,
        pulse: true,
        temperature: true,
        weight: true,
        height: true,
        bpStatus: true,
        tempStatus: true,
        notes: true,
        elder: { select: { name: true } },
      },
      orderBy: [{ date: 'desc' }, { time: 'desc' }],
      take: 51,
    }),
    prisma.elder.findMany({
      where: { siteId },
      select: { id: true, name: true, isActive: true },
      orderBy: { name: 'asc' },
    }),
  ]);

  const attendeeIds = new Set(getCheckedInElderIds(attendanceActivities, selectedSlot));
  const allActiveElders = allSiteElders.filter((elder) => elder.isActive);
  const elders = allActiveElders.filter((elder) => attendeeIds.has(elder.id));
  // 歷史上的全空紀錄不算已登記。slotRecords 由新到舊，同一長者有重複列時取最新那筆，
  // 與儲存動作更新的是同一列（Map 直接建構會讓最舊的蓋掉最新的）。
  const recordByElderId = new Map<string, (typeof slotRecords)[number]>();
  for (const record of slotRecords) {
    if (hasHealthMeasurement(record) && !recordByElderId.has(record.elderId)) recordByElderId.set(record.elderId, record);
  }
  const firstUnrecorded = elders.find((elder) => !recordByElderId.has(elder.id));
  const selectedElder =
    elders.find((elder) => elder.id === sp.elder) || firstUnrecorded || elders[0] || null;
  const currentRecord = selectedElder ? recordByElderId.get(selectedElder.id) : undefined;
  const nextUnrecorded = elders.find(
    (elder) => elder.id !== selectedElder?.id && !recordByElderId.has(elder.id)
  );
  const selectedIndex = selectedElder
    ? elders.findIndex((elder) => elder.id === selectedElder.id)
    : -1;
  const nextByOrder =
    selectedIndex >= 0 && elders.length > 0 ? elders[(selectedIndex + 1) % elders.length] : null;
  const nextElder = nextUnrecorded || nextByOrder;
  const completedCount = elders.filter((elder) => recordByElderId.has(elder.id)).length;
  const abnormalCount = slotRecords.filter((record) => hasAbnormal(record)).length;
  const allComplete = elders.length > 0 && completedCount === elders.length;
  const hasMoreHistory = records.length > 50;
  const visibleRecords = records.slice(0, 50);
  const historyElderId = allSiteElders.some((elder) => elder.id === requestedHistoryElderId)
    ? requestedHistoryElderId
    : undefined;
  const historyElderName = allSiteElders.find((elder) => elder.id === historyElderId)?.name;
  const historyElderQuery = historyElderId ? `&historyElder=${encodeURIComponent(historyElderId)}` : '';

  async function addAction(formData: FormData) {
    'use server';
    return returnFormError(() => createHealthRecord(siteId, formData));
  }
  // 儲存時用來分辨哪些欄位是這次真的改過的。
  const shownValues = toHealthValues(currentRecord);

  return (
    <div className="safe-area-x mx-auto max-w-5xl py-4 sm:py-5">
      <BackLink href={`/${siteId}`} className="mb-4">返回</BackLink>

      <h1 className="mb-4 flex items-center gap-2 text-xl font-bold text-gray-800">
        <Heart className="h-5 w-5 text-rose-500" />
        健康紀錄
      </h1>

      {sp.empty === '1' && (
        <div role="alert" className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm font-medium text-amber-800">
          沒有輸入任何量測值或備註，這次沒有儲存。
        </div>
      )}

      {sp.saved === '1' && (
        <div className="mb-4 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-700">
          <CheckCircle2 className="h-4 w-4" />
          已儲存 {selectedDate} {selectedSlot} 健康量測，{allComplete ? '本時段已全部完成。' : '已切到下一位。'}
        </div>
      )}

      <section className="relative mb-4 overflow-hidden rounded-3xl bg-gradient-to-br from-rose-500 via-orange-500 to-amber-400 p-5 text-white shadow-lg shadow-rose-100 md:p-6">
        <div className="absolute -right-8 -top-10 h-32 w-32 rounded-full bg-white/15" />
        <div className="absolute -bottom-16 right-16 h-40 w-40 rounded-full bg-white/10" />
        <div className="relative grid gap-5 md:grid-cols-[1fr_auto] md:items-center">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full bg-white/20 px-3 py-1 text-sm font-semibold text-white ring-1 ring-white/25">
              <TabletSmartphone className="h-4 w-4" />
              {selectedDate} {selectedSlot}
            </div>
            <h2 className="mt-4 text-3xl font-black tracking-tight md:text-4xl">健康量測助手</h2>
            <p className="mt-3 max-w-2xl text-base font-medium leading-7 text-rose-50 md:text-lg">
              現場照著長者名單逐位紀錄血壓、脈搏、體溫、體重與身高；BMI 會即時計算，完成後自動帶到下一位未登記長者。
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              {HEALTH_GUIDE_STEPS.map((step, index) => (
                <span
                  key={step}
                  className="inline-flex items-center gap-2 rounded-full bg-white px-3 py-1.5 text-sm font-bold text-rose-700 shadow-sm"
                >
                  <span className="flex h-5 w-5 items-center justify-center rounded-full bg-rose-100 text-xs">
                    {index + 1}
                  </span>
                  {step}
                </span>
              ))}
            </div>
          </div>
          <div className="hidden rounded-3xl bg-white/18 p-5 ring-1 ring-white/25 backdrop-blur-sm md:block">
            <div className="flex h-28 w-28 items-center justify-center rounded-2xl bg-white text-rose-500 shadow-md">
              <ClipboardCheck className="h-14 w-14" />
            </div>
            <div className="mt-3 text-center text-sm font-bold text-white">快速、清楚、不漏登</div>
          </div>
        </div>
      </section>

      <HealthTimeControls
        siteId={siteId}
        selectedDate={selectedDate}
        selectedSlot={selectedSlot}
        historyElderId={historyElderId}
      />

      <div className="mb-4 grid grid-cols-3 gap-3">
        <Stat label="報到人數" value={`${elders.length} 位`} />
        <Stat label="已登記" value={`${completedCount} 位`} />
        <Stat label="異常提醒" value={`${abnormalCount} 筆`} highlight={abnormalCount > 0} />
      </div>

      {allComplete ? (
        <div role="status" className="mb-4 flex items-start gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-5 text-emerald-800 shadow-sm">
          <CheckCircle2 className="mt-0.5 h-6 w-6 shrink-0" />
          <div>
            <h2 className="text-lg font-bold">本時段健康量測已全部完成</h2>
            <p className="mt-1 text-sm">共 {completedCount} 位，異常提醒 {abnormalCount} 筆；仍可點選下方姓名檢查或修正。</p>
          </div>
        </div>
      ) : null}

      {selectedElder ? (
        <ActionForm
          // 換人或資料庫內容變了就重建欄位，不沿用前一次打在輸入框裡的值。
          key={`${selectedDate}:${selectedSlot}:${selectedElder.id}:${JSON.stringify(shownValues)}`}
          action={addAction}
          className="mb-4 rounded-2xl bg-white p-5 shadow-sm"
        >
          {Object.entries(shownValues).map(([field, value]) => (
            <input key={field} type="hidden" name={`base_${field}`} value={value ?? ''} />
          ))}
          <input type="hidden" name="elderId" value={selectedElder.id} />
          <input type="hidden" name="date" value={selectedDate} />
          <input type="hidden" name="time" value={selectedSlot} />
          <input type="hidden" name="nextElderId" value={nextElder?.id || selectedElder.id} />
          <input type="hidden" name="historyElder" value={historyElderId || ''} />

          <div className="mb-4 flex items-start justify-between gap-3">
            <div>
              <div className="text-xs font-medium text-gray-500">目前量測</div>
              <h2 className="mt-1 text-3xl font-bold text-gray-900">{selectedElder.name}</h2>
              <p className="mt-1 text-sm text-gray-500">
                {currentRecord ? '此時段已有紀錄，儲存會更新資料。' : '尚未登記，請輸入本次量測值。'}
              </p>
            </div>
            <StatusBadge record={currentRecord} />
          </div>

          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <VitalInput
              label="收縮壓"
              name="systolic"
              defaultValue={currentRecord?.systolic}
              placeholder="120"
            />
            <VitalInput
              label="舒張壓"
              name="diastolic"
              defaultValue={currentRecord?.diastolic}
              placeholder="80"
            />
            <VitalInput label="脈搏" name="pulse" defaultValue={currentRecord?.pulse} placeholder="72" />
            <VitalInput
              label="體溫 °C"
              name="temperature"
              defaultValue={currentRecord?.temperature ? String(currentRecord.temperature) : undefined}
              placeholder="36.5"
              step="0.1"
            />
          </div>

          <HealthBodyMetricsFields
            defaultHeight={currentRecord?.height ? String(currentRecord.height) : undefined}
            defaultWeight={currentRecord?.weight ? String(currentRecord.weight) : undefined}
          />

          <div className="mt-3">
            <label htmlFor="notes" className="mb-1 block text-sm font-medium text-gray-700">
              備註
            </label>
            <input
              id="notes"
              name="notes"
              defaultValue={currentRecord?.notes || ''}
              placeholder="例如：飯後量測、今日精神較差"
              className="min-h-11 w-full rounded-xl border border-gray-300 px-4 py-3 text-lg focus:border-rose-500 focus-visible:ring-2 focus-visible:ring-rose-500/30"
            />
          </div>

          <SubmitButton
            pendingText="儲存中…"
            className="mt-5 w-full rounded-xl bg-rose-500 py-4 text-lg font-bold text-white shadow-sm hover:bg-rose-600 disabled:opacity-60"
          >
            儲存並前往下一位
          </SubmitButton>
        </ActionForm>
      ) : (
        <div className="mb-4 rounded-xl bg-white p-8 text-center text-sm text-gray-500 shadow-sm">
          {selectedDate} {selectedSlot}尚無報到的長者，請先到「快速登記」完成報到後再回來量測。
        </div>
      )}

      <div className="mb-4 rounded-xl bg-white p-4 shadow-sm">
        <h3 className="mb-3 text-sm font-semibold text-gray-700">今日量測進度</h3>
        <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
          {elders.map((elder) => {
            const record = recordByElderId.get(elder.id);
            const active = elder.id === selectedElder?.id;
            return (
              <Link
                key={elder.id}
                href={`/${siteId}/health?date=${encodeURIComponent(selectedDate)}&slot=${encodeURIComponent(
                  selectedSlot
                )}&elder=${elder.id}${historyElderQuery}`}
                className={`rounded-xl border p-3 text-left text-sm transition ${
                  active
                    ? 'border-rose-300 bg-rose-50'
                    : record
                      ? 'border-emerald-200 bg-emerald-50'
                      : 'border-gray-200 bg-white hover:bg-gray-50'
                }`}
              >
                <div className="font-semibold text-gray-800">{elder.name}</div>
                <div className={`mt-1 text-xs ${record ? 'text-emerald-700' : 'text-gray-400'}`}>
                  {record ? (hasAbnormal(record) ? '需留意' : '已完成') : '未登記'}
                </div>
              </Link>
            );
          })}
        </div>
      </div>

      <form className="mb-3 grid gap-2 sm:grid-cols-[1fr_auto]">
        <input type="hidden" name="date" value={selectedDate} />
        <input type="hidden" name="slot" value={selectedSlot} />
        <input type="hidden" name="elder" value={selectedElder?.id || ''} />
        <label htmlFor="history-elder" className="sr-only">選擇要查看健康監測歷程的長者</label>
        <select
          id="history-elder"
          name="historyElder"
          defaultValue={historyElderId || ''}
          className="min-h-11 w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm"
        >
          <option value="">全部長者歷史紀錄</option>
          {allSiteElders.map((elder) => (
            <option key={elder.id} value={elder.id}>
              {elder.name}{elder.isActive ? '' : '（已停用）'}
            </option>
          ))}
        </select>
        <button type="submit" className="min-h-11 rounded-lg bg-gray-800 px-4 py-2 text-sm font-medium text-white hover:bg-gray-700">
          篩選歷史紀錄
        </button>
      </form>

      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-gray-700">
            健康監測歷程{historyElderName ? `：${historyElderName}` : ''}
          </h3>
          <p className="mt-0.5 text-xs text-gray-500">查看血壓、體重與 BMI 紀錄</p>
        </div>
        {hasMoreHistory ? (
          <span className="text-xs text-gray-500">僅顯示最近 50 筆，可用上方長者篩選縮小範圍。</span>
        ) : null}
      </div>

      <div className="divide-y rounded-xl bg-white shadow-sm">
        {visibleRecords.length === 0 ? (
          <p className="p-8 text-center text-sm text-gray-400">尚無紀錄</p>
        ) : (
          visibleRecords.map((record) => {
            const abnormal = hasAbnormal(record);
            const seen = JSON.stringify(toHealthValues(record));
            const recordDate = record.date.toISOString().split('T')[0];
            const bmi = calculateBmi(
              record.weight === null ? null : Number(record.weight),
              record.height === null ? null : Number(record.height)
            );
            return (
              <div key={record.id} className="flex items-start justify-between gap-3 p-4">
                <div className="min-w-0 text-sm">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="font-semibold">{record.elder.name}</span>
                    <span className="text-xs text-gray-500">
                      {recordDate} {record.time || ''}
                    </span>
                    {abnormal && <AlertTriangle className="h-3.5 w-3.5 text-orange-500" />}
                  </div>
                  <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs text-gray-600">
                    {record.systolic && record.diastolic && (
                      <span>
                        血壓 {record.systolic}/{record.diastolic}{' '}
                        {record.bpStatus && (
                          <span
                            className={record.bpStatus === '正常' ? 'text-green-600' : 'text-orange-600'}
                          >
                            ({record.bpStatus})
                          </span>
                        )}
                      </span>
                    )}
                    {record.pulse && <span>脈 {record.pulse}</span>}
                    {record.temperature && (
                      <span>
                        溫 {String(record.temperature)}°C{' '}
                        {record.tempStatus && record.tempStatus !== '正常' && (
                          <span className="text-orange-600">({record.tempStatus})</span>
                        )}
                      </span>
                    )}
                    {record.height !== null && <span>高 {String(record.height)}cm</span>}
                    {record.weight !== null && <span>重 {String(record.weight)}kg</span>}
                    {bmi !== null && <span className="font-semibold text-rose-700">BMI {bmi.toFixed(1)}</span>}
                  </div>
                  {record.notes && <div className="mt-1 text-xs text-gray-500">{record.notes}</div>}
                </div>
                <ActionForm
                  action={async () => {
                    'use server';
                    return returnFormError(() => deleteHealthRecord(siteId, record.id, seen));
                  }}
                >
                  <button
                    type="submit"
                    aria-label={`刪除 ${record.elder.name} ${recordDate} 的健康紀錄`}
                    className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg text-red-500 hover:bg-red-50 hover:text-red-700"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </ActionForm>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}

function VitalInput({
  label,
  name,
  defaultValue,
  placeholder,
  step,
}: {
  label: string;
  name: string;
  defaultValue?: number | string | null;
  placeholder?: string;
  step?: string;
}) {
  return (
    <div>
      <label htmlFor={name} className="mb-1 block text-sm font-medium text-gray-700">
        {label}
      </label>
      <input
        id={name}
        type="number"
        name={name}
        step={step}
        defaultValue={defaultValue ?? ''}
        placeholder={placeholder}
        className="w-full rounded-xl border border-gray-300 px-4 py-3 text-2xl font-semibold focus:border-rose-500 focus-visible:ring-2 focus-visible:ring-rose-500/30"
      />
    </div>
  );
}

function StatusBadge({
  record,
}: {
  record?: { bpStatus: string | null; tempStatus: string | null };
}) {
  if (!record) {
    return <span className="rounded-full bg-gray-100 px-3 py-1 text-xs font-semibold text-gray-500">未登記</span>;
  }
  if (hasAbnormal(record)) {
    return <span className="rounded-full bg-orange-100 px-3 py-1 text-xs font-semibold text-orange-700">需留意</span>;
  }
  return <span className="rounded-full bg-emerald-100 px-3 py-1 text-xs font-semibold text-emerald-700">已完成</span>;
}

function Stat({
  label,
  value,
  highlight,
}: {
  label: string;
  value: string;
  highlight?: boolean;
}) {
  return (
    <div className="rounded-xl bg-white p-3 shadow-sm">
      <div className="text-xs text-gray-500">{label}</div>
      <div className={`mt-1 text-xl font-bold ${highlight ? 'text-orange-600' : 'text-gray-800'}`}>
        {value}
      </div>
    </div>
  );
}
