import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  BD03_TRANSPORT_UNIT_FEE,
  calculateBd03FullFareAmount,
  calculateBd03FullFareTripCount,
  calculateBd03QuotaUsage,
  calculateBd03RemainingQuota,
  calculateBd03UsableQuota,
  calculateTransportChargeForTrip,
  calculateTransportChargeTotal,
  calculateTransportCopay,
  buildTransportChargeLine,
  getBd03SubsidizedTripLimit,
  recalcLaterTransportCharges,
  isBd03OverQuota,
  dateToDayKey,
  normalizeWelfareStatusHistory,
  resolveWelfareStatusAsOf,
  calculateTransportChargeTotalByTrip,
  type WelfareStatusChange,
} from './transport-billing';

describe('transport billing copay', () => {
  it('floors the general copay amount', () => {
    assert.equal(calculateTransportCopay('general', BD03_TRANSPORT_UNIT_FEE), 18);
  });

  it('floors the mid-low copay amount to 5 dollars', () => {
    assert.equal(calculateTransportCopay('mid_low', BD03_TRANSPORT_UNIT_FEE), 5);
  });

  it('keeps low-income copay at zero', () => {
    assert.equal(calculateTransportCopay('low_income', BD03_TRANSPORT_UNIT_FEE), 0);
  });
});

describe('BD03 quota transport charges', () => {
  it('counts only full 115-dollar trips as subsidized quota trips', () => {
    assert.equal(getBd03SubsidizedTripLimit(4638, BD03_TRANSPORT_UNIT_FEE), 40);
    assert.equal(calculateBd03UsableQuota(4638, BD03_TRANSPORT_UNIT_FEE), 4600);
  });

  it('charges full fare once the next trip is not fully covered by quota', () => {
    assert.equal(calculateTransportChargeForTrip('general', 4638, 39, BD03_TRANSPORT_UNIT_FEE), 18);
    assert.equal(calculateTransportChargeForTrip('general', 4638, 40, BD03_TRANSPORT_UNIT_FEE), 115);
  });

  it('calculates mixed monthly charges across the quota boundary', () => {
    assert.equal(calculateTransportChargeTotal('general', 4638, 41, 0, BD03_TRANSPORT_UNIT_FEE), 835);
  });

  it('reports full-fare trips and amount after quota is exhausted', () => {
    assert.equal(calculateBd03FullFareTripCount(2990, 40, BD03_TRANSPORT_UNIT_FEE), 14);
    assert.equal(calculateBd03FullFareAmount(2990, 40, BD03_TRANSPORT_UNIT_FEE), 1610);
    assert.equal(calculateBd03FullFareTripCount(4638, 40, BD03_TRANSPORT_UNIT_FEE), 0);
    assert.equal(calculateBd03FullFareAmount(4638, 41, BD03_TRANSPORT_UNIT_FEE), 115);
  });

  it('does not report unusable quota remainders as remaining balance', () => {
    assert.equal(calculateBd03QuotaUsage(4638, 40, BD03_TRANSPORT_UNIT_FEE), 4600);
    assert.equal(calculateBd03RemainingQuota(4638, 40, BD03_TRANSPORT_UNIT_FEE), 0);
    assert.equal(isBd03OverQuota(4638, 40, BD03_TRANSPORT_UNIT_FEE), false);
    assert.equal(isBd03OverQuota(4638, 41, BD03_TRANSPORT_UNIT_FEE), true);
  });

  it('caps quota usage at the usable quota when trips exceed the limit', () => {
    assert.equal(calculateBd03QuotaUsage(2990, 40, BD03_TRANSPORT_UNIT_FEE), 2990);
    assert.equal(calculateBd03RemainingQuota(2990, 40, BD03_TRANSPORT_UNIT_FEE), 0);
  });

  it('treats missing BD03 quota as fully subsidized by welfare status', () => {
    assert.equal(calculateTransportChargeForTrip('general', null, 0, BD03_TRANSPORT_UNIT_FEE), 18);
    assert.equal(calculateTransportChargeTotal('general', null, 3, 0, BD03_TRANSPORT_UNIT_FEE), 54);
    assert.equal(calculateTransportChargeTotal('mid_low', null, 3, 0, BD03_TRANSPORT_UNIT_FEE), 15);
    assert.equal(calculateTransportChargeTotal('low_income', null, 3, 0, BD03_TRANSPORT_UNIT_FEE), 0);
    assert.equal(calculateBd03FullFareTripCount(null, 3, BD03_TRANSPORT_UNIT_FEE), 0);
    assert.equal(calculateBd03FullFareAmount(null, 3, BD03_TRANSPORT_UNIT_FEE), 0);
    assert.equal(isBd03OverQuota(null, 3, BD03_TRANSPORT_UNIT_FEE), false);
  });
});

describe('補登較早車趟後重排後續自付額', () => {
  // 一般戶、11 月額度 115 元＝只有第 1 趟有補助（自付 18），之後收全額 115
  const base = { elderName: '甲', welfareStatus: 'general', quota: 115, markerFor: (d: string) => `[quick:e:${d}]` };
  const amounts = (rows: { amount: number }[]) => rows.map((row) => row.amount);

  it('先登 11/3 再補 11/2：兩天合計仍是 133，11/3 變成全額', () => {
    // 補登 11/2 後，11/2 之前 0 趟；後續只有 11/3 一趟
    const later = recalcLaterTransportCharges({ ...base, tripsBefore: 1, trips: [{ date: '2026-11-03', direction: 'pickup' }] });
    const first = buildTransportChargeLine({ dateText: '2026-11-02', elderName: '甲', direction: 'pickup', marker: 'm', welfareStatus: 'general', quota: 115, previousTripCount: 0 });

    assert.equal(first.amount, 18);
    assert.deepEqual(amounts(later), [115]);
    assert.equal(first.amount + later[0].amount, 133);
  });

  it('取消 11/2 後，11/3 回到 18 元', () => {
    const later = recalcLaterTransportCharges({ ...base, tripsBefore: 0, trips: [{ date: '2026-11-03', direction: 'pickup' }] });
    assert.deepEqual(amounts(later), [18]);
  });

  it('同日去程排在回程前，並依日期重新排序', () => {
    const later = recalcLaterTransportCharges({
      ...base,
      tripsBefore: 0,
      trips: [
        { date: '2026-11-04', direction: 'dropoff' },
        { date: '2026-11-04', direction: 'pickup' },
        { date: '2026-11-03', direction: 'pickup' },
      ],
    });
    assert.deepEqual(later.map((row) => `${row.date}:${row.direction}`), ['2026-11-03:pickup', '2026-11-04:pickup', '2026-11-04:dropoff']);
    assert.deepEqual(amounts(later), [18, 115, 115]);
  });

  it('說明文字格式與原本快速登記相同', () => {
    const line = buildTransportChargeLine({ dateText: '2026-11-02', elderName: '甲', direction: 'dropoff', marker: '[m]', welfareStatus: 'general', quota: null, previousTripCount: 0 });
    assert.equal(line.description, '2026-11-02 甲 回程交通自付額：BD03 $115 × 一般戶 16% = $18；本月已扣 $0，BD03額度未設定 [m]');
  });
});

describe('身份別切換時間點（resolveWelfareStatusAsOf）', () => {
  const history: WelfareStatusChange[] = [
    { id: 'a', status: 'mid_low', effectiveFrom: '2026-12-10', note: '', recordedAt: '' },
    { id: 'b', status: 'low_income', effectiveFrom: '2026-12-20', note: '', recordedAt: '' },
  ];

  it('沒有任何紀錄時，一律用舊欄位（相容既有資料，行為不變）', () => {
    assert.equal(resolveWelfareStatusAsOf('mid_low', [], '2026-01-01'), 'mid_low');
    assert.equal(resolveWelfareStatusAsOf('mid_low', null, '2026-01-01'), 'mid_low');
    assert.equal(resolveWelfareStatusAsOf(null, undefined, '2026-01-01'), 'general');
  });

  it('切換日之前，用切換日之前最後生效的身份別（第一筆之前用舊欄位）', () => {
    assert.equal(resolveWelfareStatusAsOf('general', history, '2026-12-09'), 'general');
  });

  it('切換當天就生效', () => {
    assert.equal(resolveWelfareStatusAsOf('general', history, '2026-12-10'), 'mid_low');
    assert.equal(resolveWelfareStatusAsOf('general', history, '2026-12-19'), 'mid_low');
    assert.equal(resolveWelfareStatusAsOf('general', history, '2026-12-20'), 'low_income');
  });

  it('不管舊欄位現在是什麼，只要日期落在歷史紀錄區間內就不理會舊欄位', () => {
    // 舊欄位目前被改成 low_income（例如今天剛切換），但查 12/15 那天時仍是 mid_low。
    assert.equal(resolveWelfareStatusAsOf('low_income', history, '2026-12-15'), 'mid_low');
  });

  it('normalizeWelfareStatusHistory 會濾掉格式錯誤的項目並依生效日排序', () => {
    const parsed = normalizeWelfareStatusHistory([
      { id: 'y', status: 'low_income', effectiveFrom: '2026-12-20', note: '', recordedAt: '' },
      { id: 'x', status: 'mid_low', effectiveFrom: '2026-12-10', note: '社會局公文', recordedAt: '2026-12-18T00:00:00.000Z' },
      { id: 'z', status: 'not-a-status', effectiveFrom: '2026-12-01', note: '', recordedAt: '' }, // 身份別格式錯誤，濾掉
      { id: 'w', effectiveFrom: 'not-a-date', status: 'general', note: '', recordedAt: '' }, // 日期格式錯誤，濾掉
      'garbage',
      null,
    ]);
    assert.deepEqual(parsed.map((row) => row.id), ['x', 'y']);
    assert.equal(parsed[0].note, '社會局公文');
  });

  it('normalizeWelfareStatusHistory 遇到非陣列值回傳空陣列', () => {
    assert.deepEqual(normalizeWelfareStatusHistory(null), []);
    assert.deepEqual(normalizeWelfareStatusHistory('junk'), []);
  });

  it('dateToDayKey 用 UTC 欄位轉換，不受時區影響', () => {
    assert.equal(dateToDayKey(new Date('2026-12-01T00:00:00.000Z')), '2026-12-01');
    assert.equal(dateToDayKey(new Date('2026-01-05T23:00:00.000Z')), '2026-01-05');
  });

  it('recalcLaterTransportCharges 沒給 welfareStatusHistory 時行為不變', () => {
    const rows = recalcLaterTransportCharges({
      elderName: '甲',
      welfareStatus: 'general',
      quota: null,
      tripsBefore: 0,
      trips: [{ date: '2026-12-01', direction: 'pickup' }],
      markerFor: () => '[m]',
    });
    assert.deepEqual(rows.map((r) => r.amount), [18]);
  });

  it('recalcLaterTransportCharges 給了歷史紀錄時，同一批車趟依各自日期分別算', () => {
    const rows = recalcLaterTransportCharges({
      elderName: '甲',
      welfareStatus: 'general',
      welfareStatusHistory: history,
      quota: null,
      tripsBefore: 0,
      trips: [
        { date: '2026-12-09', direction: 'pickup' }, // 切換前：一般戶
        { date: '2026-12-10', direction: 'pickup' }, // 切換當天：中低收入戶
        { date: '2026-12-20', direction: 'pickup' }, // 第二次切換：低收入戶
      ],
      markerFor: () => '[m]',
    });
    assert.deepEqual(rows.map((r) => r.amount), [18, 5, 0]);
  });

  it('calculateTransportChargeTotalByTrip：同月切換身份別，每趟各算各的再加總', () => {
    const total = calculateTransportChargeTotalByTrip({
      welfareStatus: 'general',
      welfareStatusHistory: history,
      quota: null,
      tripDates: ['2026-12-09', '2026-12-10', '2026-12-19', '2026-12-20'],
    });
    // 18（切換前）+ 5 + 5（切換後，中低收入戶）+ 0（第二次切換，低收入戶）
    assert.equal(total, 18 + 5 + 5 + 0);
  });

  it('calculateTransportChargeTotalByTrip：和 calculateTransportChargeTotal 在沒有切換時結果一致', () => {
    const byTrip = calculateTransportChargeTotalByTrip({
      welfareStatus: 'mid_low',
      quota: 300,
      tripDates: ['2026-12-01', '2026-12-02', '2026-12-03'],
    });
    const bulk = calculateTransportChargeTotal('mid_low', 300, 3, 0, BD03_TRANSPORT_UNIT_FEE);
    assert.equal(byTrip, bulk);
  });
});
