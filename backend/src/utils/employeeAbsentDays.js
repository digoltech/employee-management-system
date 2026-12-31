import { resolveAttendanceCredit } from './attendancePolicy.js';
import { getIstDayKey, getIstDayOfWeek } from './timezoneUtils.js';

export const buildEmployeeAbsentDays = ({
  start,
  end,
  attendanceByDate = new Map(),
  holidayDates = new Set(),
  settings = {},
  asOf = new Date(),
}) => {
  const todayKey = getIstDayKey(asOf);
  const days = [];
  const cursor = new Date(start);
  while (cursor <= end) {
    const dateKey = getIstDayKey(cursor);
    if (dateKey > todayKey) break;
    if (getIstDayOfWeek(cursor) !== 0 && !holidayDates.has(dateKey)) {
      const record = attendanceByDate.get(dateKey);
      const checkoutPending =
        record?.checkInTime && !record?.checkOutTime && record?.manualPayrollStatus !== 'absent';
      if (!checkoutPending && resolveAttendanceCredit(record, settings) === 'absent') {
        days.push({
          date: new Date(cursor),
          dateKey,
          status: dateKey === todayKey ? 'current-day' : 'absent',
        });
      }
    }
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return {
    absentDays: days,
    totalAbsents: days.filter((day) => day.status === 'absent').length,
  };
};
