import Attendance from '../models/attendanceSchema.js';
import Employee from '../models/employeeSchema.js';
import AdminAttendanceSettings from '../models/adminAttendanceSettingsSchema.js';
import PayrollSettings from '../models/payrollSettingsSchema.js';
import DailyReport from '../models/dailyReportSchema.js';
import CheckInSession from '../models/checkInSessionSchema.js';
import { completeCheckInFollowUp } from '../services/checkInFollowUpService.js';
import {
  deletePhoto,
  evidenceError,
  isEvidenceReady,
  saveStampedSelfie,
  validateFreshEvidence,
} from '../services/attendanceEvidenceService.js';
import { getStartOfIstDay, getEndOfIstDay, getIstDayKey } from '../utils/dailyReportUtils.js';
import { syncSundayCompensationForAttendanceChange } from './payrollController.js';
import {
  calculateWorkingMinutes,
  DEFAULT_CHECK_IN_TIME,
  getTimeOnDay,
  DEFAULT_BREAK_START_TIME,
  DEFAULT_BREAK_END_TIME,
  getWorkedDayStatus,
  getScheduledBreakDuration,
} from '../utils/attendanceTimeUtils.js';

const timeToMinutes = (time) => {
  if (!time) return null;
  const [hours = 0, minutes = 0] = String(time).split(':').map(Number);
  return hours * 60 + minutes;
};

const triggerPayrollRecomputeForDay = async (employeeId, dayStart, processedBy) => {
  if (!employeeId || !dayStart) return;

  await syncSundayCompensationForAttendanceChange({
    employeeId,
    month: Number(dayStart.getMonth() + 1),
    year: Number(dayStart.getFullYear()),
    processedBy,
  });
};

const parseLocation = ({ latitude, longitude }) => {
  if (
    latitude === undefined ||
    longitude === undefined ||
    latitude === null ||
    longitude === null
  ) {
    throw new Error('Latitude and longitude are required');
  }

  const lat = parseFloat(latitude);
  const lng = parseFloat(longitude);
  if (isNaN(lat) || isNaN(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
    throw new Error('Invalid latitude or longitude values');
  }

  return { latitude: lat, longitude: lng };
};

// Fetch Current Attendance Status
export const getCurrentStatus = async (req, res) => {
  try {
    const { _id: employeeId } = req.user;
    const dayStart = getStartOfIstDay();
    const dayEnd = getEndOfIstDay(dayStart);

    // Find today's attendance record
    const attendance = await Attendance.findOne({
      employee: employeeId,
      date: { $gte: dayStart, $lte: dayEnd },
    });

    if (!attendance) {
      return res
        .status(404)
        .json({ message: 'No attendance record found for today, Please check in for today' });
    }

    const now = new Date();

    // Fetch latitude and longitude
    const { latitude, longitude } = attendance.checkInLocation || {};
    const { latitude: checkOutLatitude, longitude: checkOutLongitude } =
      attendance.checkOutLocation || {};
    const { latitude: recessStartLatitude, longitude: recessStartLongitude } =
      attendance.recessStartLocation || {};
    const { latitude: recessEndLatitude, longitude: recessEndLongitude } =
      attendance.recessEndLocation || {};

    const settings = await AdminAttendanceSettings.findOne().lean();
    const liveWorkingMinutes = calculateWorkingMinutes({
      dayStart,
      checkInTime: attendance.checkInTime,
      checkOutTime: attendance.checkOutTime || now,
      totalRecessDuration:
        (attendance.totalRecessDuration || 0) +
        (attendance.isRecess && attendance.recessStartTime
          ? now - new Date(attendance.recessStartTime)
          : 0),
      breakStartTime: settings?.breakStartTime,
      breakEndTime: settings?.breakEndTime,
    });

    const totalRecessDurationInMilliseconds =
      (attendance.totalRecessDuration || 0) +
      (attendance.isRecess && attendance.recessStartTime
        ? now - new Date(attendance.recessStartTime)
        : 0);

    // Format time as hours, minutes, and seconds
    const formatTime = (milliseconds) => {
      const totalSeconds = Math.floor(milliseconds / 1000);
      const hours = Math.floor(totalSeconds / 3600);
      const minutes = Math.floor((totalSeconds % 3600) / 60);
      const seconds = totalSeconds % 60;
      return `${hours} hours ${minutes} minutes ${seconds} seconds`;
    };

    // Determine the current status
    let status = 'Checked Out';
    if (attendance.checkInTime && !attendance.checkOutTime) {
      status = attendance.isRecess ? 'In Recess' : 'Checked In';
    }

    // Fetch late check-in information
    const lateCheckIn = attendance.lateCheckIn || false;
    // const lateCheckInMinutes = attendance.lateCheckInMinutes || 0;

    // Response
    const dailyReport = await DailyReport.findOne({
      employee: employeeId,
      dayKey: getIstDayKey(),
    })
      .select('reportText')
      .lean();
    const response = {
      status,
      checkInTime: attendance.checkInTime || null,
      checkInLocation:
        Number.isFinite(latitude) && Number.isFinite(longitude)
          ? {
              latitude,
              longitude,
              accuracy: attendance.checkInLocation.accuracy,
              observedAt: attendance.checkInLocation.observedAt,
            }
          : null,
      checkOutTime: attendance.checkOutTime || null,
      checkOutLocation:
        checkOutLatitude && checkOutLongitude
          ? { latitude: checkOutLatitude, longitude: checkOutLongitude }
          : null,
      recessStartTime: attendance.recessStartTime || null,
      recessEndTime: attendance.recessEndTime || null,
      recessStartLocation:
        recessStartLatitude && recessStartLongitude
          ? { latitude: recessStartLatitude, longitude: recessStartLongitude }
          : null,
      recessEndLocation:
        recessEndLatitude && recessEndLongitude
          ? { latitude: recessEndLatitude, longitude: recessEndLongitude }
          : null,
      totalRecessDuration: formatTime(totalRecessDurationInMilliseconds),
      totalRecessDurationMs: totalRecessDurationInMilliseconds,
      liveWorkingTime: formatTime(liveWorkingMinutes * 60000),
      lateCheckIn,
      hasSubmittedDailyReport: Boolean(
        dailyReport?.reportText?.trim() && dailyReport.reportText !== 'N/A'
      ),
    };

    res.status(200).json({
      message: 'Current attendance status fetched successfully',
      data: response,
    });
  } catch (err) {
    res.status(500).json({ message: 'Error fetching current status', error: err.message });
  }
};

export const checkIn = async (req, res) => {
  let savedPhoto;
  let claimedSession;
  let pendingAttendance;
  let committed = false;
  try {
    if (!isEvidenceReady())
      throw evidenceError('Selfie check-in is not ready. Contact your administrator.', 503);
    const { _id: employeeId, email: employeeEmail } = req.user;
    const actualCheckInTimeUTC = new Date();
    const dayStart = getStartOfIstDay(actualCheckInTimeUTC);
    const dayEnd = getEndOfIstDay(dayStart);

    // Prevent multiple check-ins
    const existingAttendance = await Attendance.findOne({
      employee: employeeId,
      date: { $gte: dayStart, $lte: dayEnd },
    });
    if (existingAttendance) {
      if (String(existingAttendance.checkInEvidence?.sessionId) === req.body.sessionId) {
        return res
          .status(200)
          .json({ message: 'Check-in already saved', attendance: existingAttendance });
      }
      return res.status(409).json({ message: 'Already checked in for today' });
    }

    claimedSession = await CheckInSession.findOneAndUpdate(
      {
        _id: req.body.sessionId,
        employee: employeeId,
        state: 'issued',
        expiresAt: { $gt: new Date() },
      },
      { $set: { state: 'processing' } },
      { new: true }
    );
    if (!claimedSession)
      throw evidenceError(
        'Capture session expired or already in use. Retry or reopen the camera.',
        409
      );
    validateFreshEvidence(req.body, claimedSession);

    const { latitude: lat, longitude: lng } = parseLocation(req.body);

    // Fetch employee's predefined check-in time (stored as HH:mm, treated as IST)
    const employee = await Employee.findById(employeeId);
    if (!employee || ['deleting', 'relieved'].includes(employee.employmentStatus)) {
      throw evidenceError('Employee not found', 404);
    }

    const predefinedCheckInTime = employee.predefinedCheckInTime || DEFAULT_CHECK_IN_TIME;

    // Convert predefined IST check-in time (HH:mm) to UTC by adding to IST day start
    const [predefinedHour, predefinedMinute] = predefinedCheckInTime.split(':').map(Number);
    const predefinedTimeUTC = getTimeOnDay(
      dayStart,
      `${predefinedHour}:${predefinedMinute}`,
      DEFAULT_CHECK_IN_TIME
    );

    // Calculate delay in minutes
    const delayInMinutes = Math.floor((actualCheckInTimeUTC - predefinedTimeUTC) / (1000 * 60));

    // Determine if the employee is late using Salary Management grace minutes.
    // Grace is a duration after each employee's predefined check-in time, not a clock time.
    const payrollSettings = await PayrollSettings.findOne().lean();
    const settings = await AdminAttendanceSettings.findOne();
    if (!settings) {
      throw evidenceError('Admin attendance settings not found');
    }

    const salaryGraceMinutes = timeToMinutes(payrollSettings?.penalties?.graceTime);
    const lateByMinutes = salaryGraceMinutes ?? settings.lateByMinutes ?? 15;
    const isLate = delayInMinutes > lateByMinutes;

    // Persist the photo before accepting attendance. Failed submissions leave no late-arrival records.
    savedPhoto = await saveStampedSelfie(
      req.file.buffer,
      employee.employeeCode,
      req.body,
      actualCheckInTimeUTC
    );
    validateFreshEvidence(req.body, claimedSession);

    // Save attendance record with geolocation
    const attendance = new Attendance({
      employee: employeeId,
      employeeEmail,
      date: dayStart,
      checkInTime: actualCheckInTimeUTC.toISOString(),
      checkInLocation: {
        latitude: lat,
        longitude: lng,
        accuracy: req.body.accuracy,
        observedAt: new Date(req.body.locationObservedAt),
      },
      checkInEvidence: {
        ...savedPhoto,
        sessionId: claimedSession._id,
        capturedAt: new Date(req.body.capturedAt),
        acceptedAt: actualCheckInTimeUTC,
      },
      checkInFollowUp: {
        pending: true,
        lateByMinutes: delayInMinutes,
        predefinedTime: predefinedTimeUTC,
      },
      lateCheckIn: isLate,
      currentStatus: 'Checked In',
    });

    pendingAttendance = attendance;
    await attendance.save();
    committed = true;

    // These are recoverable follow-ups: an accepted attendance must never be reported as rejected.
    try {
      await completeCheckInFollowUp(attendance);
    } catch (error) {
      console.error('Check-in follow-up requires retry:', attendance._id, error.message);
    }

    // Never return the private storage key to the browser.
    attendance.checkInEvidence.storageKey = undefined;

    res.status(200).json({
      message: 'Check-in successful',
      attendance,
      lateCheckIn: isLate ? `Late by ${delayInMinutes} minutes` : 'On time',
      lateByMinutes: delayInMinutes,
    });
  } catch (err) {
    // A database write can commit before its acknowledgement is lost. Never delete that photo.
    if (!committed && pendingAttendance) {
      try {
        const recovered = await Attendance.findById(pendingAttendance._id);
        if (recovered)
          return res.status(200).json({ message: 'Check-in saved', attendance: recovered });
      } catch {
        return res.status(503).json({
          message: 'Could not confirm check-in. Refresh attendance status before trying again.',
        });
      }
    }
    if (!committed && savedPhoto)
      await deletePhoto(savedPhoto.storageKey).catch((error) =>
        console.error('Photo rollback failed:', error.message)
      );
    if (!committed && claimedSession)
      await CheckInSession.updateOne(
        { _id: claimedSession._id, state: 'processing' },
        { $set: { state: 'issued' } }
      ).catch(() => {});
    if (err.code === 11000) {
      const existing = await Attendance.findOne({
        employee: req.user._id,
        date: getStartOfIstDay(),
      });
      if (existing && String(existing.checkInEvidence?.sessionId) === req.body.sessionId) {
        return res.status(200).json({ message: 'Check-in already saved', attendance: existing });
      }
      return res.status(409).json({ message: 'Already checked in for today' });
    }
    if (!err.status || err.status >= 500) console.error('Check-in Error:', err);
    res.status(err.status || 503).json({
      message: err.status
        ? err.message
        : 'Could not save check-in. Please retry; if needed refresh attendance status first.',
    });
  }
};

// Start Recess API
export const startRecess = async (req, res) => {
  try {
    const { _id: employeeId } = req.user;
    const dayStart = getStartOfIstDay();
    const dayEnd = getEndOfIstDay(dayStart);

    const attendance = await Attendance.findOne({
      employee: employeeId,
      date: { $gte: dayStart, $lte: dayEnd },
    });
    if (!attendance || !attendance.checkInTime) {
      return res.status(400).json({ message: 'Cannot start recess without checking in first' });
    }

    if (attendance.isRecess) {
      return res.status(400).json({ message: 'Recess is already ongoing' });
    }

    const startLocation = parseLocation(req.body);
    attendance.isRecess = true;
    attendance.recessStartTime = new Date();
    attendance.recessStartLocation = startLocation;
    attendance.recessEndTime = null;
    attendance.recessEndLocation = undefined;
    attendance.recessSessions.push({
      startTime: attendance.recessStartTime,
      startLocation,
    });
    attendance.currentStatus = 'In Recess';

    await attendance.save();
    await triggerPayrollRecomputeForDay(employeeId, dayStart, req.user?._id);
    res.status(200).json({ message: 'Recess started', attendance });
  } catch (err) {
    res.status(500).json({ message: 'Error during recess start', error: err.message });
  }
};

// End Recess API
export const endRecess = async (req, res) => {
  try {
    const { _id: employeeId } = req.user;
    const dayStart = getStartOfIstDay();
    const dayEnd = getEndOfIstDay(dayStart);

    const attendance = await Attendance.findOne({
      employee: employeeId,
      date: { $gte: dayStart, $lte: dayEnd },
    });
    if (!attendance || !attendance.isRecess) {
      return res.status(400).json({ message: 'No ongoing recess to end' });
    }

    const now = new Date();
    const recessDuration = now - new Date(attendance.recessStartTime);
    const endLocation = parseLocation(req.body);
    const activeSessionIndex = (attendance.recessSessions || [])
      .map((session, index) => ({ session, index }))
      .reverse()
      .find(({ session }) => session.startTime && !session.endTime)?.index;

    attendance.totalRecessDuration = (attendance.totalRecessDuration || 0) + recessDuration;
    attendance.isRecess = false;
    attendance.recessEndTime = now;
    attendance.recessEndLocation = endLocation;
    if (activeSessionIndex !== undefined) {
      attendance.recessSessions[activeSessionIndex].endTime = now;
      attendance.recessSessions[activeSessionIndex].endLocation = endLocation;
      attendance.recessSessions[activeSessionIndex].duration = recessDuration;
    }
    attendance.recessStartTime = null;
    attendance.currentStatus = 'Checked In';

    await attendance.save();
    await triggerPayrollRecomputeForDay(employeeId, dayStart, req.user?._id);
    res.status(200).json({ message: 'Recess ended', attendance });
  } catch (err) {
    res.status(500).json({ message: 'Error during recess end', error: err.message });
  }
};

// Check-Out API
export const checkOut = async (req, res) => {
  try {
    const { _id: employeeId } = req.user;
    const dayStart = getStartOfIstDay();
    const dayEnd = getEndOfIstDay(dayStart);

    const attendance = await Attendance.findOne({
      employee: employeeId,
      date: { $gte: dayStart, $lte: dayEnd },
    });
    if (!attendance || !attendance.checkInTime) {
      return res.status(400).json({ message: 'Cannot check out without checking in first' });
    }

    if (attendance.checkOutTime) {
      return res.status(400).json({ message: 'Already checked out for today' });
    }
    const existingDailyReport = await DailyReport.findOne({
      employee: employeeId,
      dayKey: getIstDayKey(),
    });
    if (!existingDailyReport?.reportText?.trim() || existingDailyReport.reportText === 'N/A') {
      return res
        .status(400)
        .json({ message: 'Please submit your daily work report before check-out' });
    }

    const { latitude: lat, longitude: lng } = parseLocation(req.body);
    const settings = await AdminAttendanceSettings.findOne().lean();
    const checkoutTime = new Date();
    if (attendance.isRecess && attendance.recessStartTime) {
      const scheduledEnd = getTimeOnDay(dayStart, DEFAULT_BREAK_END_TIME, DEFAULT_BREAK_END_TIME);
      const recessEnd = new Date(
        Math.max(
          new Date(attendance.recessStartTime).getTime(),
          Math.min(scheduledEnd.getTime(), checkoutTime.getTime())
        )
      );
      const duration = recessEnd - new Date(attendance.recessStartTime);
      const openSession = [...attendance.recessSessions]
        .reverse()
        .find((session) => !session.endTime);
      if (openSession) {
        openSession.endTime = recessEnd;
        openSession.duration = duration;
      }
      attendance.totalRecessDuration += duration;
      attendance.recessEndTime = recessEnd;
      attendance.recessStartTime = null;
      attendance.isRecess = false;
    } else if (!attendance.recessSessions.length) {
      const breakStart = getTimeOnDay(dayStart, DEFAULT_BREAK_START_TIME, DEFAULT_BREAK_START_TIME);
      const breakEnd = getTimeOnDay(dayStart, DEFAULT_BREAK_END_TIME, DEFAULT_BREAK_END_TIME);
      const duration = getScheduledBreakDuration({
        dayStart,
        intervalStart: attendance.checkInTime,
        intervalEnd: checkoutTime,
      });
      if (duration > 0) {
        const actualBreakStart = new Date(
          Math.max(breakStart.getTime(), new Date(attendance.checkInTime).getTime())
        );
        const actualBreakEnd = new Date(Math.min(breakEnd.getTime(), checkoutTime.getTime()));
        attendance.recessSessions.push({
          startTime: actualBreakStart,
          endTime: actualBreakEnd,
          duration,
        });
        attendance.totalRecessDuration = duration;
        attendance.recessEndTime = actualBreakEnd;
      }
    }
    attendance.checkOutTime = checkoutTime;
    attendance.currentStatus = 'Checked Out';
    attendance.checkOutLocation = { latitude: lat, longitude: lng };
    const totalWorkingTimeInMinutes = calculateWorkingMinutes({
      dayStart,
      checkInTime: attendance.checkInTime,
      checkOutTime: attendance.checkOutTime,
      totalRecessDuration: attendance.totalRecessDuration,
      breakStartTime: settings?.breakStartTime,
      breakEndTime: settings?.breakEndTime,
    });
    attendance.totalWorkingTime = totalWorkingTimeInMinutes; // Save total working time in minutes to database

    attendance.halfDay = getWorkedDayStatus(totalWorkingTimeInMinutes, settings) === 'half-day';

    await attendance.save();

    await triggerPayrollRecomputeForDay(employeeId, dayStart, req.user?._id);

    // Format total working time as hours and minutes for response
    const hours = Math.floor(totalWorkingTimeInMinutes / 60);
    const minutes = totalWorkingTimeInMinutes % 60;
    const totalWorkingTimeFormatted = `${hours} hours ${minutes} minutes`;

    res.status(200).json({
      message: 'Check-out successful',
      attendance,
      totalWorkingTime: totalWorkingTimeFormatted,
    });
  } catch (err) {
    console.error('Error during check-out:', err);
    res.status(500).json({ message: 'Error during check-out', error: err.message });
  }
};

export const updateAttendance = async (req, res) => {
  try {
    const attendanceId = req.params.attendanceId || req.body.attendanceId;
    const { checkInTime, checkOutTime, totalRecessDuration } = req.body;

    const attendance = await Attendance.findById(attendanceId);
    if (!attendance) {
      return res.status(404).json({ message: 'Attendance record not found' });
    }

    if (checkInTime) attendance.checkInTime = new Date(checkInTime);
    if (checkOutTime) attendance.checkOutTime = new Date(checkOutTime);
    if (totalRecessDuration !== undefined) attendance.totalRecessDuration = totalRecessDuration;

    // Recalculate totalWorkingTime if check-out and check-in times exist
    if (attendance.checkOutTime && attendance.checkInTime) {
      const settings = await AdminAttendanceSettings.findOne().lean();
      attendance.totalWorkingTime = calculateWorkingMinutes({
        dayStart: getStartOfIstDay(attendance.date),
        checkInTime: attendance.checkInTime,
        checkOutTime: attendance.checkOutTime,
        totalRecessDuration: attendance.totalRecessDuration,
        breakStartTime: settings?.breakStartTime,
        breakEndTime: settings?.breakEndTime,
      });
      attendance.halfDay = attendance.manualPayrollStatus
        ? attendance.manualPayrollStatus === 'half-day'
        : getWorkedDayStatus(attendance.totalWorkingTime, settings) === 'half-day';
    }

    await attendance.save();

    await triggerPayrollRecomputeForDay(attendance.employee, attendance.date, req.user?._id);

    res.status(200).json({ message: 'Attendance record updated successfully', attendance });
  } catch (err) {
    res.status(500).json({ message: 'Error updating attendance', error: err.message });
  }
};
