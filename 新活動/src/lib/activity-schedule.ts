export type ActivityScheduleHint = {
  weekday: number;
  timeSlot: string;
  topic: string;
  leader: string | null;
};

export function getWeekdayFromDateInput(dateInput: string) {
  const match = dateInput.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return null;

  const [, year, month, day] = match;
  const date = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)));
  if (Number.isNaN(date.getTime())) return null;

  return date.getUTCDay();
}

export function isMorningTimeSlot(timeSlot: string) {
  if (timeSlot === '上午') return true;
  if (timeSlot === '下午') return false;

  const match = timeSlot.match(/^(\d{1,2}):/);
  return match ? Number(match[1]) < 12 : true;
}

export function getActivityPeriodFromTime(time: string) {
  return isMorningTimeSlot(time) ? 'am' : 'pm';
}

export function findScheduleHintForActivity({
  date,
  time,
  schedules,
}: {
  date: string;
  time: string;
  schedules: ActivityScheduleHint[];
}) {
  const weekday = getWeekdayFromDateInput(date);
  if (weekday === null) return null;

  const period = getActivityPeriodFromTime(time);
  return (
    schedules.find((schedule) => {
      if (schedule.weekday !== weekday) return false;
      return getActivityPeriodFromTime(schedule.timeSlot) === period;
    }) ?? null
  );
}

export function weekdayLabel(weekday: number | null) {
  if (weekday === null) return '';
  return ['週日', '週一', '週二', '週三', '週四', '週五', '週六'][weekday] ?? '';
}
