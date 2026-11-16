import Attendance from '../models/attendanceSchema.js';
import Employee from '../models/employeeSchema.js';
import AttendanceAudit from '../models/attendanceAuditSchema.js';
import AttendancePeriod from '../models/attendancePeriodSchema.js';
import AdminAttendanceSettings from '../models/adminAttendanceSettingsSchema.js';
import PayrollSettings from '../models/payrollSettingsSchema.js';
import LateCheckIn from '../models/lateCheckInSchema.js';
import { getIstDayKey } from '../utils/timezoneUtils.js';
import { attendanceSnapshot, attendanceLateness } from '../utils/attendancePolicy.js';
import { isEmployeeEligible } from '../utils/employeeEligibility.js';
import {
  attendanceError,
  periodFor,
  withAttendancePeriod,
} from './attendanceTransactionService.js';

export function requireReason(reason) {
  if (typeof reason !== 'string' || reason.trim().length < 10 || reason.trim().length > 1000)
    throw attendanceError('Provide a reason between 10 and 1000 characters.');
  return reason.trim();
}
export function requireRevision(value) {
  if (!Number.isInteger(value) || value < 0)
    throw attendanceError('A valid expected revision is required.');
  return value;
}
export function parseAttendanceDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value))
    throw attendanceError('Use an IST date in YYYY-MM-DD format.');
  const date = new Date(`${value}T00:00:00+05:30`);
  if (!Number.isFinite(date.getTime()) || getIstDayKey(date) !== value)
    throw attendanceError('Invalid attendance date.');
  return date;
}
export async function findAttendanceDay(employee, date) {
  const records = await Attendance.find({
    employee,
    date: { $gte: date, $lt: new Date(date.getTime() + 86400000) },
  }).limit(2);
  if (records.length > 1)
    throw attendanceError(
      'Duplicate attendance records exist for this date. Resolve them before making changes.',
      409,
      'DUPLICATE_ATTENDANCE'
    );
  return records[0] || null;
}
export const punchSnapshot = (record) =>
  record
    ? Object.fromEntries(
        [
          'checkInTime',
          'checkOutTime',
          'totalRecessDuration',
          'totalWorkingTime',
          'manualPayrollStatus',
          'lateCheckIn',
          'halfDay',
          'currentStatus',
          'source',
          'revision',
        ].map((key) => [key, record[key] ?? null])
      )
    : null;

export function validateAttendanceInterval(
  record,
  { employeeRequest = false, now = new Date() } = {}
) {
  const start = new Date(record.checkInTime).getTime();
  const end = record.checkOutTime == null ? null : new Date(record.checkOutTime).getTime();
  const recess = Number(record.totalRecessDuration || 0);
  if (!Number.isFinite(start) || (end !== null && (!Number.isFinite(end) || end < start)))
    throw attendanceError('Checkout must be on or after check-in.');
  if (!Number.isFinite(recess) || recess < 0 || (end !== null && recess > end - start))
    throw attendanceError('Break duration cannot exceed the attendance interval.');
  if (
    getIstDayKey(record.checkInTime) !== getIstDayKey(record.date) ||
    (end !== null && getIstDayKey(record.checkOutTime) !== getIstDayKey(record.date))
  )
    throw attendanceError('Punch times must belong to the selected IST date.');
  if (employeeRequest && (start > now.getTime() || (end !== null && end > now.getTime())))
    throw attendanceError('Requested punch times cannot be in the future.');
  if (record.isRecess)
    throw attendanceError('End the active break before changing attendance.', 409);
}

export function reconcileRecessDuration(record) {
  const start = new Date(record.checkInTime).getTime();
  const end = record.checkOutTime ? new Date(record.checkOutTime).getTime() : Date.now();
  if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) return record;
  const sessions = record.recessSessions || [];
  record.totalRecessDuration = sessions.length
    ? sessions.reduce((total, session) => {
        if (!session.startTime || !session.endTime) return total;
        return (
          total +
          Math.max(
            0,
            Math.min(end, new Date(session.endTime).getTime()) -
              Math.max(start, new Date(session.startTime).getTime())
          )
        );
      }, 0)
    : Math.min(Number(record.totalRecessDuration || 0), end - start);
  return record;
}

/** Called inside the period transaction by corrections and existing admin endpoints. */
export async function applyAttendanceChange({
  employeeId,
  date,
  expectedRevision,
  actor,
  reason,
  changes,
  buildChanges,
  requestId,
  source = 'admin_edit',
  employeeRequest = false,
  skipPayrollRecalculation = false,
}) {
  requireRevision(expectedRevision);
  requireReason(reason);
  const employee = await Employee.findById(employeeId);
  if (!isEmployeeEligible(employee)) throw attendanceError('Employee account is inactive.', 403);
  let record = await findAttendanceDay(employeeId, date);
  const revision = Number(record?.revision || 0);
  if (revision !== expectedRevision)
    throw attendanceError(
      'Attendance changed. Refresh and review before retrying.',
      409,
      'STALE_ATTENDANCE'
    );
  const before = punchSnapshot(record);
  const settings = (await AdminAttendanceSettings.findOne().lean()) || {};
  const payrollSettings = (await PayrollSettings.findOne().lean()) || {};
  const wasMissing = !record;
  if (!record)
    record = new Attendance({
      employee: employeeId,
      employeeEmail: employee.email,
      date,
      source: 'admin_manual',
      totalRecessDuration: 0,
    });
  if (!record.originalPunches)
    record.originalPunches = {
      baseline: before,
      savedAt: new Date(),
      description: wasMissing
        ? 'No original punches; created manually'
        : 'Baseline preserved at first correction',
    };
  const proposed = buildChanges ? await buildChanges(record, employee, settings) : changes;
  Object.assign(record, proposed);
  if (
    (proposed.checkInTime !== undefined || proposed.checkOutTime !== undefined) &&
    proposed.manualPayrollStatus === undefined
  )
    record.manualPayrollStatus = null;
  if (proposed.checkInTime !== undefined || proposed.checkOutTime !== undefined)
    reconcileRecessDuration(record);
  // A corrected leave-generated row now carries independently approved attendance history.
  if (record.generatedForLeave) record.generatedForLeave = false;
  validateAttendanceInterval(record, { employeeRequest });
  if (wasMissing && !record.checkOutTime)
    throw attendanceError('A missed day requires both check-in and checkout.');
  const snapshot = attendanceSnapshot({ ...record.toObject(), halfDay: false }, settings, {
    recalculate: true,
  });
  record.totalWorkingTime = snapshot.totalWorkingTime;
  record.halfDay = snapshot.payrollCreditStatus === 'half-day';
  record.currentStatus = snapshot.presenceStatus;
  const late = attendanceLateness(record, employee, settings, payrollSettings);
  record.lateCheckIn = late.lateCheckIn;
  record.revision = revision + 1;
  if (wasMissing) await record.save();
  else {
    const update = record.getChanges();
    update.$inc = { ...update.$inc, __v: 1 };
    const saved = await Attendance.updateOne(
      {
        _id: record._id,
        $or: [{ revision }, ...(revision === 0 ? [{ revision: { $exists: false } }] : [])],
      },
      update
    );
    if (saved.matchedCount !== 1)
      throw attendanceError('Attendance changed. Refresh and retry.', 409, 'STALE_ATTENDANCE');
  }
  await LateCheckIn.deleteMany({
    employee: employeeId,
    date: { $gte: date, $lt: new Date(date.getTime() + 86400000) },
  });
  if (late.lateCheckIn)
    await LateCheckIn.create({
      employee: employeeId,
      date,
      employeeEmail: employee.email,
      lateByMinutes: late.lateByMinutes,
      predefinedCheckInTime: late.scheduled.toISOString(),
      actualCheckInTime: record.checkInTime,
    });
  await AttendanceAudit.create({
    attendance: record._id,
    employee: employeeId,
    date,
    actor: actor._id,
    actorRole: actor.role,
    action: 'attendance_changed',
    source,
    request: requestId,
    reason: reason.trim(),
    before,
    after: punchSnapshot(record),
  });
  if (!skipPayrollRecalculation) {
    await AttendancePeriod.updateOne(periodFor(employeeId, date), {
      $set: {
        payrollPending: true,
        processedBy: actor._id,
      },
    });
  }
  return record;
}

export async function mutateAttendance(options) {
  return withAttendancePeriod(periodFor(options.employeeId, options.date), () =>
    applyAttendanceChange(options)
  );
}
