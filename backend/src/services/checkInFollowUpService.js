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
    { $set: { 'checkInFollowUp.lockedUntil': new Date(Date.now() + 300000) } }
  );
  if (!lease) return;
  try {
    await CheckInSession.updateOne(
      { _id: attendance.checkInEvidence.sessionId },
      { $set: { state: 'consumed' } }
    );
    if (attendance.lateCheckIn) {
      await LateCheckIn.updateOne(
        { employee: attendance.employee, date: attendance.date },
        {
          $setOnInsert: {
            employee: attendance.employee,
            employeeEmail: attendance.employeeEmail,
            date: attendance.date,
            lateByMinutes: details.lateByMinutes,
            predefinedCheckInTime: details.predefinedTime.toISOString(),
            actualCheckInTime: attendance.checkInTime,
          },
        },
        { upsert: true }
      );
    }
    const { syncSundayCompensationForAttendanceChange } = await import(
      '../controllers/payrollController.js'
    );
    const date = toIstDate(attendance.date);
    await syncSundayCompensationForAttendanceChange({
      employeeId: attendance.employee,
      month: date.getUTCMonth() + 1,
      year: date.getUTCFullYear(),
      processedBy: attendance.employee,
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
