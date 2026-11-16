import {
  calculateWorkingMinutes,
  getWorkedDayStatus,
  getTimeOnDay,
  DEFAULT_CHECK_IN_TIME,
} from './attendanceTimeUtils.js';
import { getStartOfIstDay, getIstDayKey } from './timezoneUtils.js';

export function resolveAttendanceCredit(record, settings = {}) {
  if (!record) return 'absent';
  if (record.manualPayrollStatus) return record.manualPayrollStatus;
  if (!record.checkInTime) return 'absent';
  if (!record.checkOutTime) return 'full-day';
  if (record.halfDay) return 'half-day';
  const status = getWorkedDayStatus(Number(record.totalWorkingTime || 0), settings);
  return status === 'absent' ? 'short-day' : status;
}

export function attendanceLateness(record, employee, settings = {}, payrollSettings = {}) {
  const scheduled = getTimeOnDay(
    getStartOfIstDay(record.date),
    employee.predefinedCheckInTime,
    DEFAULT_CHECK_IN_TIME
  );
  const graceText = payrollSettings.penalties?.graceTime;
  const grace =
    typeof graceText === 'string' && /^\d+:\d{2}$/.test(graceText)
      ? graceText.split(':').reduce((hours, minutes) => Number(hours) * 60 + Number(minutes))
      : Number(settings.lateByMinutes ?? 15);
  const delay = Math.floor((new Date(record.checkInTime) - scheduled) / 60000);
  return { lateCheckIn: delay > grace, lateByMinutes: Math.max(0, delay), scheduled };
}

export function attendanceSnapshot(
  record,
  settings = {},
  { asOf = new Date(), holiday = false, recalculate = false } = {}
) {
  if (!record)
    return { presenceStatus: 'Absent', payrollCreditStatus: holiday ? 'holiday' : 'absent', asOf };
  if (typeof record.toObject === 'function') record = record.toObject();
  const end = record.checkOutTime || asOf;
  const activeBreak =
    record.isRecess && record.recessStartTime
      ? Math.max(0, new Date(end) - new Date(record.recessStartTime))
      : 0;
  const calculated = calculateWorkingMinutes({
    dayStart: getStartOfIstDay(record.date),
    checkInTime: record.checkInTime,
    checkOutTime: end,
    totalRecessDuration: Number(record.totalRecessDuration || 0) + activeBreak,
    breakStartTime: settings.breakStartTime,
    breakEndTime: settings.breakEndTime,
    useScheduledBreak: !record.recessSessions?.length,
  });
  const isLive = !record.checkOutTime && getIstDayKey(record.date) === getIstDayKey(asOf);
  const totalWorkingTime =
    recalculate || isLive ? calculated : Number(record.totalWorkingTime || 0);
  const creditRecord = { ...record, totalWorkingTime };
  return {
    totalWorkingTime,
    presenceStatus:
      record.manualPayrollStatus === 'leave'
        ? 'Leave'
        : record.checkOutTime
          ? 'Checked Out'
          : !isLive
            ? 'Checkout Pending'
            : record.isRecess
              ? 'In Recess'
              : 'Checked In',
    payrollCreditStatus: holiday ? 'holiday' : resolveAttendanceCredit(creditRecord, settings),
    asOf,
  };
}
