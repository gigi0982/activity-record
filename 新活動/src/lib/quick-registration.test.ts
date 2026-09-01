import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  AM_LABEL,
  PM_LABEL,
  QUICK_AUTO_CREATED_BY,
  QUICK_AUTO_DRIVER_NOTE,
  buildLunchReconciliation,
  buildQuickTransportSelectionSets,
  buildQuickSlotStatusMap,
  getCheckedInElderIds,
  buildQuickRegistrationRows,
  countQuickBillableTransportTrips,
  formatQuickMealSourceMarker,
  getQuickMealSourceLabels,
  inferLunchExpenseSource,
  parseExpenseLunchCount,
  parseQuickMealSource,
  quickMarker,
  quickParticipantStatusMarker,
  resolveQuickSelectedIds,
  resolveQuickActivitySyncTarget,
  resolveQuickSlotStatuses,
  stripQuickSystemMarkers,
  shouldCreateQuickTransportTrips,
} from './quick-registration';

const emptyTripSelection = {
  pickup: false,
  dropoff: false,
  caregiverPickup: false,
  caregiverDropoff: false,
};

describe('quick registration transport trip planning', () => {
  it('creates both pickup and dropoff for the same regular attendee in both morning and afternoon', () => {
    const trips = shouldCreateQuickTransportTrips({
      amStatus: 'regular',
      pmStatus: 'regular',
      pickup: true,
      dropoff: true,
      caregiverPickup: false,
      caregiverDropoff: false,
    });

    assert.deepEqual(trips, {
      pickup: true,
      dropoff: true,
      caregiverPickup: false,
      caregiverDropoff: false,
    });
    assert.equal(countQuickBillableTransportTrips(trips), 2);
  });

  it('creates both pickup and dropoff for an afternoon-only regular attendee', () => {
    const trips = shouldCreateQuickTransportTrips({
      amStatus: '',
      pmStatus: 'regular',
      pickup: true,
      dropoff: true,
      caregiverPickup: false,
      caregiverDropoff: false,
    });

    assert.deepEqual(trips, {
      pickup: true,
      dropoff: true,
      caregiverPickup: false,
      caregiverDropoff: false,
    });
    assert.equal(countQuickBillableTransportTrips(trips), 2);
  });

  it('creates elder and caregiver pickup trips when only the afternoon slot is regular', () => {
    const trips = shouldCreateQuickTransportTrips({
      amStatus: '',
      pmStatus: 'regular',
      pickup: true,
      dropoff: false,
      caregiverPickup: true,
      caregiverDropoff: false,
    });

    assert.deepEqual(trips, {
      pickup: true,
      dropoff: false,
      caregiverPickup: true,
      caregiverDropoff: false,
    });
    assert.equal(countQuickBillableTransportTrips(trips), 2);
  });

  it('does not create trips for unpaid or pending attendance', () => {
    assert.deepEqual(
      shouldCreateQuickTransportTrips({
        amStatus: 'unpaid',
        pmStatus: 'pending',
        pickup: true,
        dropoff: true,
        caregiverPickup: true,
        caregiverDropoff: true,
      }),
      emptyTripSelection
    );
  });
  
  describe('quick registration historical row defaults', () => {
    it('reconstructs prior quick registration data from activities, driver trips, and finance records', () => {
      const rows = buildQuickRegistrationRows({
        elders: [
          {
            id: 'elder-1',
            name: '王小明',
            isSelfFunded: true,
            isForeign: false,
            welfareStatus: 'low_income',
            bd03Quota: '1500',
          },
          {
            id: 'elder-2',
            name: '陳小華',
            isSelfFunded: false,
            isForeign: false,
            welfareStatus: null,
            bd03Quota: null,
          },
        ],
        activities: [
          {
            time: AM_LABEL,
            createdBy: QUICK_AUTO_CREATED_BY,
            participants: [
              { elderId: 'elder-1', notes: null },
              { elderId: 'elder-2', notes: quickParticipantStatusMarker('pending') },
            ],
          },
          {
            time: PM_LABEL,
            createdBy: QUICK_AUTO_CREATED_BY,
            participants: [
              { elderId: 'elder-1', notes: quickParticipantStatusMarker('unpaid') },
            ],
          },
        ],
        driverTrips: [
          {
            elderId: 'elder-1',
            direction: 'pickup',
            notes: `${QUICK_AUTO_DRIVER_NOTE}：王小明 去程 ${quickMarker('elder-1', 'pickup')}`,
          },
          {
            elderId: 'elder-1',
            direction: 'dropoff',
            notes: `${QUICK_AUTO_DRIVER_NOTE}：王小明 回程 ${quickMarker('elder-1', 'dropoff')}`,
          },
          {
            elderId: 'elder-1',
            direction: 'pickup',
            notes: `${QUICK_AUTO_DRIVER_NOTE}：王小明 外傭去程 ${quickMarker('elder-1', 'caregiverPickup')}`,
          },
        ],
        autoFinanceRecords: [
          { description: `2026-05-01 王小明 用餐 ${formatQuickMealSourceMarker('vendorA')} ${quickMarker('elder-1', 'meal')}` },
          { description: `2026-05-01 王小明 外傭用餐 ${formatQuickMealSourceMarker('vendorB')} ${quickMarker('elder-1', 'caregiverMeal')}` },
          { description: `2026-05-01 王小明 上午自費活動 ${quickMarker('elder-1', 'selfAM')}` },
        ],
        baseBd03UsedByElderId: new Map([['elder-1', 300]]),
      });
  
      assert.deepEqual(rows[0], {
        id: 'elder-1',
        name: '王小明',
        isSelfFunded: true,
        isForeign: false,
        welfareStatus: 'low_income',
        bd03Quota: 1500,
        baseBd03Used: 300,
        defaultAmStatus: 'regular',
        defaultPmStatus: 'unpaid',
        defaultPickup: true,
        defaultDropoff: true,
        defaultCaregiverPickup: true,
        defaultCaregiverDropoff: false,
        defaultMeal: true,
        defaultCaregiverMeal: true,
        defaultSelfAM: true,
        defaultSelfPM: false,
        defaultElderMealSource: 'vendorA',
        defaultCaregiverMealSource: 'vendorB',
      });
      assert.equal(rows[1].defaultAmStatus, 'pending');
      assert.equal(rows[1].defaultPmStatus, '');
    });

    it('does not treat unmarked manual activity participants as quick attendance', () => {
      const statuses = buildQuickSlotStatusMap(
        [
          {
            time: AM_LABEL,
            createdBy: '手動活動',
            participants: [
              { elderId: 'elder-1', notes: null },
              { elderId: 'elder-2', notes: '一般備註' },
              { elderId: 'elder-3', notes: quickParticipantStatusMarker('regular') },
            ],
          },
        ],
        AM_LABEL
      );

      assert.deepEqual([...statuses.entries()], [['elder-3', 'regular']]);
    });

    it('getCheckedInElderIds keeps 實到/欠卡 and drops 待確認(pending)', () => {
      const checkedIn = getCheckedInElderIds(
        [
          {
            time: AM_LABEL,
            createdBy: QUICK_AUTO_CREATED_BY,
            participants: [
              { elderId: 'elder-1', notes: quickParticipantStatusMarker('regular') },
              { elderId: 'elder-2', notes: quickParticipantStatusMarker('unpaid') },
              { elderId: 'elder-3', notes: quickParticipantStatusMarker('pending') },
            ],
          },
        ],
        AM_LABEL
      );

      assert.deepEqual(checkedIn.sort(), ['elder-1', 'elder-2']);
    });

    it('only targets quick-created activities during sync cleanup', () => {
      const resolved = resolveQuickActivitySyncTarget([
        {
          id: 'quick-new',
          createdBy: QUICK_AUTO_CREATED_BY,
          leader: null,
          coLeader: null,
          recorder: null,
          materials: null,
          notes: null,
          photoCount: 0,
          purposes: [],
        },
        {
          id: 'manual-course',
          createdBy: '王社工',
          leader: null,
          coLeader: null,
          recorder: null,
          materials: null,
          notes: null,
          photoCount: 0,
          purposes: [],
        },
        {
          id: 'quick-old',
          createdBy: QUICK_AUTO_CREATED_BY,
          leader: null,
          coLeader: null,
          recorder: null,
          materials: null,
          notes: null,
          photoCount: 0,
          purposes: [],
        },
      ]);

      assert.equal(resolved.existingActivity?.id, 'quick-new');
      assert.deepEqual(resolved.duplicateIds, ['quick-old']);
      assert.deepEqual(resolved.safeDuplicateIds, ['quick-old']);
    });
  });

  it('does not create trips when the person has no attendance status', () => {
    assert.deepEqual(
      shouldCreateQuickTransportTrips({
        amStatus: '',
        pmStatus: '',
        pickup: true,
        dropoff: true,
        caregiverPickup: true,
        caregiverDropoff: true,
      }),
      emptyTripSelection
    );
  });

  it('preserves existing slot statuses when the current submission is empty but the sibling slot is being updated', () => {
    const existing = new Map<string, 'regular' | 'pending'>([
      ['elder-1', 'regular'],
      ['elder-2', 'pending'],
    ]);

    const resolved = resolveQuickSlotStatuses(new Map(), existing, true);

    assert.deepEqual([...resolved.entries()], [...existing.entries()]);
    assert.notEqual(resolved, existing);
  });

  it('keeps the current submission when explicit slot statuses are present', () => {
    const submitted = new Map<string, 'unpaid'>([['elder-1', 'unpaid']]);
    const existing = new Map<string, 'regular'>([['elder-2', 'regular']]);

    const resolved = resolveQuickSlotStatuses(submitted, existing, true);

    assert.equal(resolved, submitted);
  });

  it('rebuilds transport checkbox defaults from existing driver trips', () => {
    const selections = buildQuickTransportSelectionSets([
      {
        elderId: 'elder-1',
        direction: 'pickup',
        notes: `${QUICK_AUTO_DRIVER_NOTE}：王小明 去程 ${quickMarker('elder-1', 'pickup')}`,
      },
      {
        elderId: 'elder-2',
        direction: 'dropoff',
        notes: `${QUICK_AUTO_DRIVER_NOTE}：陳小華 回程 ${quickMarker('elder-2', 'dropoff')}`,
      },
      {
        elderId: 'elder-3',
        direction: 'pickup',
        notes: `${QUICK_AUTO_DRIVER_NOTE}：林美如 外傭去程 ${quickMarker('elder-3', 'caregiverPickup')}`,
      },
    ]);

    assert.deepEqual([...selections.pickupElders], ['elder-1']);
    assert.deepEqual([...selections.dropoffElders], ['elder-2']);
    assert.deepEqual([...selections.caregiverPickupElders], ['elder-3']);
    assert.deepEqual([...selections.caregiverDropoffElders], []);
  });

  it('preserves existing transport selections when the sibling slot is being updated', () => {
    const existing = new Set(['elder-1', 'elder-2']);

    const resolved = resolveQuickSelectedIds(new Set(), existing, true);

    assert.deepEqual([...resolved], [...existing]);
    assert.notEqual(resolved, existing);
  });

  it('stores and strips quick meal source markers while keeping readable content', () => {
    assert.equal(formatQuickMealSourceMarker('vendorB'), '[mealSource:vendorB]');
    assert.equal(parseQuickMealSource('2026-05-13 游祥圳 用餐 [mealSource:selfPurchase] [quick:elder-1:meal]'), 'selfPurchase');
    assert.equal(parseQuickMealSource('2026-05-13 游祥圳 用餐 [quick:elder-1:meal]'), '');
    assert.equal(
      stripQuickSystemMarkers('2026-05-13 游祥圳 用餐 × $40 餐點來源：A便當 [mealSource:vendorA] [quick:elder-1:meal]'),
      '2026-05-13 游祥圳 用餐 × $40 餐點來源：A便當'
    );
    assert.equal(
      stripQuickSystemMarkers('外傭回程交通費 [quick:elder-1:caregiverDropoff]'),
      '外傭回程交通費'
    );
    assert.equal(stripQuickSystemMarkers('活動備註 [quickStatus:regular]'), '活動備註');
    assert.equal(stripQuickSystemMarkers(null), null);
  });

  it('parses vendor lunch counts from expense descriptions', () => {
    assert.equal(parseExpenseLunchCount('A便當 12份 × 70元'), 12);
    assert.equal(parseExpenseLunchCount('廠商B便當 8 個，每個70'), 8);
    assert.equal(parseExpenseLunchCount('便當店請款'), 0);
  });

  it('infers custom lunch vendors as other when marked by expense helper', () => {
    assert.equal(
      inferLunchExpenseSource(`幸福便當－長者餐，70元 × 12份 ${formatQuickMealSourceMarker('other')}`),
      'other'
    );
  });

  it('uses luodong-specific lunch vendor labels and still maps them to vendorA/vendorB', () => {
    const luodongLabels = getQuickMealSourceLabels('luodong');

    assert.equal(luodongLabels.vendorA, '慈心便當');
    assert.equal(luodongLabels.vendorB, '庭香便當');
    assert.equal(inferLunchExpenseSource('慈心便當 12份 × 70元', luodongLabels), 'vendorA');
    assert.equal(inferLunchExpenseSource('庭香便當 8份 × 70元', luodongLabels), 'vendorB');
  });

  it('builds lunch reconciliation warnings by day and meal source', () => {
    const rows = buildLunchReconciliation([
      {
        id: 'income-1',
        type: 'income',
        category: '餐費收入',
        amount: 40,
        date: new Date(Date.UTC(2026, 4, 1)),
        description: `王小明 用餐 ${formatQuickMealSourceMarker('vendorA')} ${quickMarker('elder-1', 'meal')}`,
      },
      {
        id: 'income-2',
        type: 'income',
        category: '外傭餐費收入',
        amount: 40,
        date: new Date(Date.UTC(2026, 4, 1)),
        description: `王小明 外傭用餐 ${formatQuickMealSourceMarker('vendorB')} ${quickMarker('elder-1', 'caregiverMeal')}`,
      },
      {
        id: 'income-3',
        type: 'income',
        category: '餐費收入',
        amount: 40,
        date: new Date(Date.UTC(2026, 4, 2)),
        description: `陳小華 用餐 ${formatQuickMealSourceMarker('selfPurchase')} ${quickMarker('elder-2', 'meal')}`,
      },
      {
        id: 'expense-1',
        type: 'expense',
        category: '便當餐費',
        amount: 840,
        date: new Date(Date.UTC(2026, 4, 1)),
        description: 'A便當 12份 × 70元',
      },
      {
        id: 'expense-2',
        type: 'expense',
        category: '零用金',
        amount: 120,
        date: new Date(Date.UTC(2026, 4, 2)),
        description: '據點自購午餐材料',
      },
    ]);

    assert.deepEqual(rows.map((row) => ({ date: row.date, source: row.source, quickCount: row.quickCount, expenseCount: row.expenseCount, status: row.status })), [
      { date: '2026-05-01', source: 'vendorA', quickCount: 1, expenseCount: 12, status: 'mismatch' },
      { date: '2026-05-01', source: 'vendorB', quickCount: 1, expenseCount: 0, status: 'mismatch' },
      { date: '2026-05-02', source: 'selfPurchase', quickCount: 1, expenseCount: 0, status: 'selfPurchase' },
    ]);
  });

  it('resolves 廠商管理 vendor ids (not just legacy vendorA/vendorB) to real names in reconciliation', () => {
    const vendorId = 'a1b2c3d4-0000-0000-0000-000000000001';
    const rows = buildLunchReconciliation(
      [
        {
          id: 'income-1',
          type: 'income',
          category: '餐費收入',
          amount: 40,
          date: new Date(Date.UTC(2026, 4, 1)),
          description: `王小明 用餐 ${formatQuickMealSourceMarker(vendorId)} ${quickMarker('elder-1', 'meal')}`,
        },
      ],
      { ...getQuickMealSourceLabels(), [vendorId]: '禾豐便當' }
    );

    assert.equal(rows.length, 1);
    assert.equal(rows[0].source, vendorId);
    assert.equal(rows[0].sourceLabel, '禾豐便當');
  });
});
