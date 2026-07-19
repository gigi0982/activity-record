import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  findScheduleHintForActivity,
  getActivityPeriodFromTime,
  getWeekdayFromDateInput,
  isMorningTimeSlot,
  weekdayLabel,
} from './activity-schedule';

describe('activity schedule helpers', () => {
  it('gets weekday from a date input using Taiwan calendar date semantics', () => {
    assert.equal(getWeekdayFromDateInput('2026-05-11'), 1);
    assert.equal(weekdayLabel(getWeekdayFromDateInput('2026-05-11')), '週一');
    assert.equal(getWeekdayFromDateInput('bad-date'), null);
  });

  it('detects morning and afternoon slots', () => {
    assert.equal(isMorningTimeSlot('上午'), true);
    assert.equal(isMorningTimeSlot('下午'), false);
    assert.equal(isMorningTimeSlot('09:30-11:30'), true);
    assert.equal(isMorningTimeSlot('14:00-16:00'), false);
    assert.equal(getActivityPeriodFromTime('上午'), 'am');
    assert.equal(getActivityPeriodFromTime('下午'), 'pm');
  });

  it('finds the scheduled topic by selected date and activity period', () => {
    const schedules = [
      { weekday: 1, timeSlot: '上午', topic: '認知促進', leader: '王老師' },
      { weekday: 1, timeSlot: '下午', topic: '音樂治療', leader: null },
      { weekday: 2, timeSlot: '上午', topic: '園藝療法', leader: null },
    ];

    assert.deepEqual(findScheduleHintForActivity({ date: '2026-05-11', time: '上午', schedules }), {
      weekday: 1,
      timeSlot: '上午',
      topic: '認知促進',
      leader: '王老師',
    });
    assert.deepEqual(findScheduleHintForActivity({ date: '2026-05-11', time: '14:00-16:00', schedules }), {
      weekday: 1,
      timeSlot: '下午',
      topic: '音樂治療',
      leader: null,
    });
    assert.equal(findScheduleHintForActivity({ date: '2026-05-13', time: '上午', schedules }), null);
  });
});
