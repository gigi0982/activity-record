import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { buildMonthlyLunchSummary } from './lunch-summary';

const elders = [
  { id: 'elder-1', name: '王小明' },
  { id: 'elder-2', name: '陳小華' },
];

describe('buildMonthlyLunchSummary', () => {
  it('counts elder and caregiver meals together for the monthly total', () => {
    const summary = buildMonthlyLunchSummary(
      [
        { date: '2026-05-04', category: '餐費收入', description: '王小明 用餐 [quick:elder-1:meal]' },
        { date: '2026-05-04', category: '外傭餐費收入', description: '王小明 外傭用餐 [quick:elder-1:caregiverMeal]' },
        { date: '2026-05-05', category: '餐費收入', description: '陳小華 用餐 [quick:elder-2:meal]' },
      ],
      elders
    );

    assert.equal(summary.total, 3);
  });

  it('groups days into ISO weeks and sorts weeks/days ascending', () => {
    const summary = buildMonthlyLunchSummary(
      [
        { date: '2026-05-11', category: '餐費收入', description: '[quick:elder-1:meal]' },
        { date: '2026-05-04', category: '餐費收入', description: '[quick:elder-2:meal]' },
        { date: '2026-05-05', category: '餐費收入', description: '[quick:elder-1:meal]' },
      ],
      elders
    );

    assert.equal(summary.weeks.length, 2);
    assert.deepEqual(
      summary.weeks.map((week) => week.days.map((day) => day.date)),
      [['2026-05-04', '2026-05-05'], ['2026-05-11']]
    );
    assert.equal(summary.weeks[0].total, 2);
    assert.equal(summary.weeks[1].total, 1);
  });

  it('sorts elder details within a day alphabetically and tags meal type', () => {
    const summary = buildMonthlyLunchSummary(
      [
        { date: '2026-05-04', category: '外傭餐費收入', description: '[quick:elder-1:caregiverMeal]' },
        { date: '2026-05-04', category: '餐費收入', description: '[quick:elder-2:meal]' },
      ],
      elders
    );

    const [day] = summary.weeks[0].days;
    assert.deepEqual(
      day.details.map((detail) => [detail.elderName, detail.mealType]),
      [
        ['王小明', 'caregiver'],
        ['陳小華', 'elder'],
      ]
    );
  });

  it('breaks the month down by vendor, most ordered first', () => {
    const summary = buildMonthlyLunchSummary(
      [
        { date: '2026-05-04', category: '餐費收入', description: '[quick:elder-1:meal] [mealSource:v1]' },
        { date: '2026-05-04', category: '餐費收入', description: '[quick:elder-2:meal] [mealSource:v2]' },
        { date: '2026-05-05', category: '餐費收入', description: '[quick:elder-1:meal] [mealSource:v1]' },
        { date: '2026-05-05', category: '外傭餐費收入', description: '[quick:elder-2:caregiverMeal] [mealSource:v1]' },
      ],
      elders,
      { v1: '慈心便當', v2: '庭香便當' }
    );

    assert.deepEqual(
      summary.vendors.map((vendor) => [vendor.label, vendor.count]),
      [
        ['慈心便當', 3],
        ['庭香便當', 1],
      ]
    );
    // 每日份數要能直接照著訂餐（份數相同時順序不具意義，故排序後比對）
    const [firstDay] = summary.weeks[0].days;
    assert.deepEqual(
      firstDay.vendors.map((vendor) => `${vendor.label}:${vendor.count}`).sort(),
      ['慈心便當:1', '庭香便當:1'].sort()
    );
    assert.equal(summary.weeks[0].total, 4);
  });

  it('resolves legacy vendorA/vendorB codes and flags records with no source', () => {
    const summary = buildMonthlyLunchSummary(
      [
        { date: '2026-05-04', category: '餐費收入', description: '[quick:elder-1:meal] [mealSource:vendorA]' },
        { date: '2026-05-04', category: '餐費收入', description: '[quick:elder-2:meal]' },
      ],
      elders,
      { vendorA: '慈心便當' }
    );

    assert.deepEqual(
      summary.vendors.map((vendor) => `${vendor.label}:${vendor.count}`).sort(),
      ['慈心便當:1', '未指定來源:1'].sort()
    );
  });

  it('ignores records without a quick-registration meal marker', () => {
    const summary = buildMonthlyLunchSummary(
      [
        { date: '2026-05-04', category: '餐費收入', description: '手動補登餐費，無標記' },
        { date: '2026-05-04', category: '零用金', description: '[quick:elder-1:meal]' },
      ],
      elders
    );

    assert.equal(summary.total, 0);
    assert.equal(summary.weeks.length, 0);
  });

  it('falls back to a placeholder name for an unknown elder id', () => {
    const summary = buildMonthlyLunchSummary(
      [{ date: '2026-05-04', category: '餐費收入', description: '[quick:elder-missing:meal]' }],
      elders
    );

    assert.equal(summary.weeks[0].days[0].details[0].elderName, '未知長者');
  });
});
