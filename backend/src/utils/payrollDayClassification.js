import {
  getIstDayKey,
  getIstDayOfWeek,
  getIstMonthRange,
  getStartOfIstDay,
} from './timezoneUtils.js';
import { resolveAttendanceCredit } from './attendancePolicy.js';

const roundDays = (value) => Math.round(value * 10000) / 10000;

export const classifyPayrollDays = ({
  month,
  year,
  attendance = [],
  paidLeaveEntries = [],
  holidayDays = new Set(),
  attendanceSettings = {},
  employee = {},
  asOf = new Date(),
}) => {
  const byDate = new Map(attendance.map((record) => [getIstDayKey(record.date), record]));
  const joinedDateKey = employee.joinedDate ? getIstDayKey(employee.joinedDate) : null;
  const leavesByDate = new Map();
  for (const allocation of paidLeaveEntries) {
    const dates = allocation.eligibleDateKeys || [];
    const paidFraction = dates.length
      ? Math.min(1, Number(allocation.days || 0) / dates.length)
      : 0;
    for (const date of dates) {
      if (!leavesByDate.has(date))
        leavesByDate.set(date, { paidFraction, leave: allocation.leave });
    }
  }
  const [checkInHours = 9, checkInMinutes = 30] = String(employee.predefinedCheckInTime || '09:30')
    .split(':')
    .map(Number);
  const requiredMinutes = Number(attendanceSettings?.totalWorkingHours || 420);
  const [breakStartHour = 13, breakStartMinute = 0] = String(
    attendanceSettings?.breakStartTime || '13:00'
  )
    .split(':')
    .map(Number);
  const [breakEndHour = 14, breakEndMinute = 0] = String(
    attendanceSettings?.breakEndTime || '14:00'
  )
    .split(':')
    .map(Number);
  const breakMinutes = Math.max(
    0,
    breakEndHour * 60 + breakEndMinute - breakStartHour * 60 - breakStartMinute
  );
  const dayEndMinutes = checkInHours * 60 + checkInMinutes + requiredMinutes + breakMinutes;
  const { start, end } = getIstMonthRange(month, year);
  const days = [];
  for (let cursor = new Date(start); cursor <= end; cursor.setUTCDate(cursor.getUTCDate() + 1)) {
    const date = getIstDayKey(cursor);
    if (getIstDayOfWeek(cursor) === 0 || holidayDays.has(date)) continue;
    const record = byDate.get(date);
    const status = record ? resolveAttendanceCredit(record, attendanceSettings) : null;
    const leave = leavesByDate.get(date);
    let kind,
      paidFraction = 0,
      unpaidFraction = 0;
    if (record?.manualPayrollStatus === 'absent') kind = 'absent';
    else if (status === 'full-day' || status === 'half-day' || status === 'short-day') {
      kind = status;
    } else if (status === 'leave' && !record?.leaveId) {
      kind = 'paid-leave';
      paidFraction = 1;
    } else if (joinedDateKey && date < joinedDateKey) {
      kind = 'before-joining';
    } else if (leave) {
      kind = leave.paidFraction > 0 ? 'paid-leave' : 'unpaid-leave';
      paidFraction = leave.paidFraction;
      unpaidFraction = 1 - paidFraction;
    } else if (record?.checkInTime) {
      kind = 'full-day';
    } else if (asOf.getTime() < getStartOfIstDay(cursor).getTime() + dayEndMinutes * 60000) {
      kind = 'pending';
    } else {
      kind = 'absent';
    }
    days.push({
      date,
      kind,
      paidFraction,
      unpaidFraction,
      sourceId: record?._id || leave?.leave?._id,
      checkoutPending: kind === 'full-day' && Boolean(record?.checkInTime && !record?.checkOutTime),
      manual: Boolean(record?.manualPayrollStatus),
    });
  }
  return {
    days,
    workingDays: days.length,
    fullDays: days.filter((day) => day.kind === 'full-day').length,
    halfDays: days.filter((day) => day.kind === 'half-day').length,
    paidLeaves: roundDays(days.reduce((sum, day) => sum + day.paidFraction, 0)),
    unpaidLeaveDays: roundDays(days.reduce((sum, day) => sum + day.unpaidFraction, 0)),
    shortDays: days.filter((day) => day.kind === 'short-day').length,
    absentDays: days.filter((day) => day.kind === 'absent').length,
    pendingDays: days.filter((day) => day.kind === 'pending').length,
    beforeJoiningDays: days.filter((day) => day.kind === 'before-joining').length,
    checkoutPendingDays: days.filter((day) => day.checkoutPending).length,
  };
};
