import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  AM_LABEL,
  PM_LABEL,
  QUICK_AUTO_CREATED_BY,
  QUICK_AUTO_DRIVER_NOTE,
  buildLunchReconciliation,
  buildQuickTransportSelectionSets,
  countQuickElderTripsBefore,
  findOrphanTransportIncome,
  isAttendedParticipant,
  isPlainQuickParticipant,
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
  resolveQuickActivitySyncTarget,
  stripQuickSystemMarkers,
  shouldCreateQuickTransportTrips,
  quickRatingFingerprint,
  quickAttendanceKey,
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
        ratingBaseAM: '[]',
        ratingBasePM: '[]',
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

  it('treats a duplicate quick activity as non-empty when a participant has ratings or notes', () => {
    const empty = { leader: null, coLeader: null, recorder: null, materials: null, notes: null, photoCount: 0, purposes: [] };
    const plain = { notes: quickParticipantStatusMarker('regular') };
    const rated = { notes: `${quickParticipantStatusMarker('regular')} 今天很專心`, focusScore: 4 };

    const [onlyPlain, withRating] = [
      { id: 'a', createdBy: QUICK_AUTO_CREATED_BY, ...empty, participants: [plain] },
      { id: 'b', createdBy: QUICK_AUTO_CREATED_BY, ...empty, participants: [plain, rated] },
    ].map((activity) => resolveQuickActivitySyncTarget([{ id: 'newest', createdBy: QUICK_AUTO_CREATED_BY }, activity]).safeDuplicateIds);

    assert.deepEqual(onlyPlain, ['a']);
    assert.deepEqual(withRating, []);
    assert.equal(isPlainQuickParticipant(plain), true);
    assert.equal(isPlainQuickParticipant(rated), false);
    assert.equal(isPlainQuickParticipant({ notes: '備註', level: null }), false);
  });

  it('counts 實到, 欠卡 and unmarked manual participants but not 待確認 as attendance', () => {
    const notes = [quickParticipantStatusMarker('regular'), quickParticipantStatusMarker('unpaid'), quickParticipantStatusMarker('pending'), null];

    assert.deepEqual(notes.map(isAttendedParticipant), [true, true, false, true]);
  });

  it('counts only elder BD03 trips dated before the selected day', () => {
    const trip = (date: string, notes: string) => ({ elderId: 'elder-1', direction: 'pickup', notes, date: new Date(`${date}T00:00:00Z`) });

    const counts = countQuickElderTripsBefore(
      [
        trip('2026-05-01', quickMarker('elder-1', 'pickup')),
        trip('2026-05-01', `外傭去程 ${quickMarker('elder-1', 'caregiverPickup')}`),
        trip('2026-05-02', quickMarker('elder-1', 'pickup')),
        trip('2026-05-03', quickMarker('elder-1', 'pickup')),
      ],
      '2026-05-02'
    );

    assert.equal(counts.get('elder-1'), 1);
  });
});

describe('findOrphanTransportIncome', () => {
  const date = new Date('2026-11-10T00:00:00.000Z');
  const record = (kind: 'pickup' | 'caregiverPickup' | 'caregiverDropoff' | 'meal') => ({
    date,
    description: `接送 ${quickMarker('e1', kind)}`,
  });
  const trip = (direction: string, notes: string) => ({ date, elderId: 'e1', direction, notes });

  it('flags transport income whose trip was removed, keeping elder and caregiver apart', () => {
    const records = [record('pickup'), record('caregiverPickup'), record('caregiverDropoff'), record('meal')];
    const trips = [trip('pickup', `${QUICK_AUTO_DRIVER_NOTE}：甲 去程 ${quickMarker('e1', 'pickup')}`), trip('dropoff', '舊資料 外傭回程')];
    assert.deepEqual(findOrphanTransportIncome(records, trips), [record('caregiverPickup')]);
    assert.equal(findOrphanTransportIncome(records, []).length, 3);
  });
});

describe('quickRatingFingerprint', () => {
  const day = (row: object, createdBy = QUICK_AUTO_CREATED_BY) => [
    { time: AM_LABEL, createdBy, participants: [{ elderId: 'a', notes: '[quickStatus:regular]', ...row }] },
  ];

  it('ignores attendance-only rows and manual activities, and changes when a score or note appears', () => {
    assert.equal(quickRatingFingerprint(day({}), AM_LABEL, 'a'), '[]');
    assert.equal(quickRatingFingerprint(day({ focusScore: 3 }, '王社工'), AM_LABEL, 'a'), '[]');
    assert.equal(quickRatingFingerprint(day({ focusScore: 3 }), PM_LABEL, 'a'), '[]');
    const scored = quickRatingFingerprint(day({ focusScore: 3 }), AM_LABEL, 'a');
    assert.notEqual(scored, '[]');
    assert.notEqual(quickRatingFingerprint(day({ focusScore: 3, notes: '[quickStatus:regular] 很專心' }), AM_LABEL, 'a'), scored);
  });
});

describe('quick activity label and attendance guards', () => {
  const activity = (id: string, topic: string, activityName: string | null) => ({
    id,
    createdBy: QUICK_AUTO_CREATED_BY,
    topic,
    activityName,
    participants: [],
  });

  it('keeps duplicates whose topic or name was typed in separately', () => {
    const { safeDuplicateIds } = resolveQuickActivitySyncTarget([
      activity('keep', '園藝', '園藝'),
      activity('renamed', '快速活動', '懷舊歌唱'),
      activity('default', '快速活動', '快速活動'),
      activity('same', '園藝', '園藝'),
    ]);
    assert.deepEqual(safeDuplicateIds, ['default', 'same']);
  });

  it('changes the attendance key only when who attended or their status changes', () => {
    const base = quickAttendanceKey([{ elderId: 'a', notes: null }, { elderId: 'b', notes: '[quickStatus:pending]' }]);
    assert.equal(base, quickAttendanceKey([{ elderId: 'b', notes: '補充 [quickStatus:pending]' }, { elderId: 'a', notes: '[quickStatus:regular] 很投入' }]));
    assert.notEqual(base, quickAttendanceKey([{ elderId: 'a', notes: null }]));
    assert.notEqual(base, quickAttendanceKey([{ elderId: 'a', notes: null }, { elderId: 'b', notes: null }]));
  });
});
