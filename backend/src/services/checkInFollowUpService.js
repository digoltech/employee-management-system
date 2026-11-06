import Attendance from '../models/attendanceSchema.js';
import LateCheckIn from '../models/lateCheckInSchema.js';
import CheckInSession from '../models/checkInSessionSchema.js';
import { toIstDate } from '../utils/timezoneUtils.js';

/** Durable follow-ups can retry after a crash without rejecting a saved check-in. */
export async function completeCheckInFollowUp(attendance) {
  const details = attendance.checkInFollowUp;
  if (!details?.pending) return;
  const lease = await Attendance.findOneAndUpdate(
    {
      _id: attendance._id,
      'checkInFollowUp.pending': true,
      $or: [
        { 'checkInFollowUp.lockedUntil': { $exists: false } },
        { 'checkInFollowUp.lockedUntil': { $lte: new Date() } },
      ],
    },
    { $set: { 'checkInFollowUp.lockedUntil': new Date(Date.now() + 300000) } },
    { new: true }
  );
  if (!lease) return;
  try {
    await CheckInSession.updateOne(
      { _id: lease.checkInEvidence.sessionId },
      { $set: { state: 'consumed' } }
    );
    if (lease.lateCheckIn) {
      await LateCheckIn.updateOne(
        { employee: lease.employee, date: lease.date },
        {
          $set: {
            employee: lease.employee,
            employeeEmail: lease.employeeEmail,
            date: lease.date,
            lateByMinutes: Math.max(
              0,
              Math.floor((lease.checkInTime - details.predefinedTime) / 60000)
            ),
            predefinedCheckInTime: details.predefinedTime.toISOString(),
            actualCheckInTime: lease.checkInTime,
          },
        },
        { upsert: true }
      );
    } else await LateCheckIn.deleteMany({ employee: lease.employee, date: lease.date });
    const { syncSundayCompensationForAttendanceChange } = await import(
      '../services/payrollEngine.js'
    );
    const date = toIstDate(lease.date);
    await syncSundayCompensationForAttendanceChange({
      employeeId: lease.employee,
      month: date.getUTCMonth() + 1,
      year: date.getUTCFullYear(),
      processedBy: lease.employee,
    });
    await Attendance.updateOne(
      { _id: attendance._id },
      { $set: { 'checkInFollowUp.pending': false }, $unset: { 'checkInFollowUp.lockedUntil': 1 } }
    );
  } catch (error) {
    await Attendance.updateOne(
      { _id: attendance._id },
      { $unset: { 'checkInFollowUp.lockedUntil': 1 } }
    ).catch(() => {});
    throw error;
  }
}

let running = false;
export async function retryCheckInFollowUps() {
  if (running) return;
  running = true;
  try {
    for await (const attendance of Attendance.find({ 'checkInFollowUp.pending': true }).cursor()) {
      try {
        await completeCheckInFollowUp(attendance);
      } catch (error) {
        console.error('[check-in follow-up]', attendance._id, error.message);
      }
    }
  } finally {
    running = false;
  }
}
