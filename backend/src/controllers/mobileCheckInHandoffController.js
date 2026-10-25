import { createHash, randomBytes } from 'node:crypto';
import Attendance from '../models/attendanceSchema.js';
import Employee from '../models/employeeSchema.js';
import CheckInSession from '../models/checkInSessionSchema.js';
import MobileCheckInHandoff from '../models/mobileCheckInHandoffSchema.js';
import { getStartOfIstDay } from '../utils/dailyReportUtils.js';
import { isEvidenceReady, evidenceError } from '../services/attendanceEvidenceService.js';
import { checkIn } from './attendanceController.js';
import {
  eligibleForMobileCheckIn as eligible,
  invalidHandoffMessage as invalidMessage,
} from '../services/mobileCheckInHandoffService.js';

const hash = (token) => createHash('sha256').update(token).digest('hex');
const employeeFields = 'name employeeCode email role isActive employmentStatus';
const identity = (employee) => ({
  name: employee.name,
  employeeCode: employee.employeeCode,
  email: employee.email,
});
const attendanceFor = (employee, date) =>
  Attendance.findOne({
    employee,
    date: { $gte: date, $lt: new Date(date.getTime() + 86400000) },
  }).select('checkInTime');
const completion = (attendance) => ({
  checkedIn: Boolean(attendance),
  checkInTime: attendance?.checkInTime || null,
});

export async function issueMobileHandoff(req, res) {
  res.set('Cache-Control', 'no-store');
  try {
    if (!isEvidenceReady()) throw evidenceError('Selfie check-in is unavailable.', 503);
    const employee = await Employee.findById(req.user._id).select(employeeFields);
    if (!eligible(employee)) throw evidenceError('Employee account is inactive', 403);
    const now = new Date();
    const date = getStartOfIstDay(now);
    const attendance = await attendanceFor(employee._id, date);
    if (attendance) return res.json(completion(attendance));
    const token = randomBytes(32).toString('base64url');
    const expiresAt = new Date(Math.min(now.getTime() + 300000, date.getTime() + 86400000));
    // The unique employee/date index also protects simultaneous first-time issuances.
    const handoff = await MobileCheckInHandoff.findOneAndUpdate(
      {
        employee: employee._id,
        date,
        $or: [{ processingUntil: { $exists: false } }, { processingUntil: { $lte: now } }],
      },
      { $set: { tokenHash: hash(token), expiresAt }, $unset: { processingUntil: 1 } },
      { upsert: true, new: true }
    );
    return res.status(201).json({ token, expiresAt: handoff.expiresAt, serverTime: now });
  } catch (error) {
    return res.status(error.code === 11000 ? 409 : error.status || 503).json({
      message:
        error.code === 11000
          ? 'Check-in or QR generation is in progress. Please retry.'
          : error.status
            ? error.message
            : 'Could not generate QR. Please retry.',
    });
  }
}

// Separate credential scheme: these opaque tokens can never be used as normal JWTs.
export async function verifyMobileHandoff(req, res, next) {
  res.set('Cache-Control', 'no-store');
  try {
    const token = req.get('Authorization')?.match(/^CheckIn ([A-Za-z0-9_-]{43})$/)?.[1];
    if (!token) throw evidenceError(invalidMessage, 401);
    const handoff = await MobileCheckInHandoff.findOne({
      tokenHash: hash(token),
      date: getStartOfIstDay(),
      expiresAt: { $gt: new Date() },
    }).select('+tokenHash');
    if (!handoff) throw evidenceError(invalidMessage, 401);
    const employee = await Employee.findById(handoff.employee).select(employeeFields);
    if (!eligible(employee)) throw evidenceError('Employee account is inactive', 403);
    req.mobileHandoff = handoff;
    req.mobileIdentity = identity(employee);
    req.user = { _id: employee._id, email: employee.email, role: 'employee' };
    return next();
  } catch (error) {
    return res.status(error.status || 503).json({
      message: error.status ? error.message : 'Could not validate QR. Please retry.',
    });
  }
}

export async function mobileHandoffStatus(req, res) {
  try {
    const attendance = await attendanceFor(req.user._id, req.mobileHandoff.date);
    return res.json({
      ...completion(attendance),
      employee: req.mobileIdentity,
      expiresAt: req.mobileHandoff.expiresAt,
      serverTime: new Date(),
    });
  } catch {
    return res.status(503).json({ message: 'Could not confirm check-in. Please retry.' });
  }
}

export async function createMobileCaptureSession(req, res) {
  try {
    if (!isEvidenceReady()) throw evidenceError('Selfie check-in is unavailable.', 503);
    if (await attendanceFor(req.user._id, req.mobileHandoff.date))
      return res.status(409).json({ message: 'Already checked in for today' });
    const issuedAt = new Date();
    const session = await CheckInSession.create({
      employee: req.user._id,
      issuedAt,
      expiresAt: req.mobileHandoff.expiresAt,
      handoff: req.mobileHandoff._id,
      handoffTokenHash: req.mobileHandoff.tokenHash,
    });
    return res.status(201).json({
      sessionId: session._id,
      serverTime: issuedAt,
      expiresAt: session.expiresAt,
      employee: req.mobileIdentity,
    });
  } catch (error) {
    return res.status(error.status || 503).json({
      message: error.status ? error.message : 'Could not start camera check-in. Please retry.',
    });
  }
}

export async function submitMobileCheckIn(req, res) {
  let lease;
  try {
    lease = await MobileCheckInHandoff.findOneAndUpdate(
      {
        _id: req.mobileHandoff._id,
        tokenHash: req.mobileHandoff.tokenHash,
        date: getStartOfIstDay(),
        expiresAt: { $gt: new Date() },
        $or: [{ processingUntil: { $exists: false } }, { processingUntil: { $lte: new Date() } }],
      },
      { $set: { processingUntil: new Date(Date.now() + 120000) } },
      { new: true }
    ).select('+tokenHash');
    if (!lease)
      throw evidenceError('Check-in is in progress or QR expired. Check status and retry.', 409);
    req.mobileHandoff = lease;
    const session = await CheckInSession.exists({
      _id: req.body.sessionId,
      employee: req.user._id,
      handoff: lease._id,
      handoffTokenHash: lease.tokenHash,
    });
    if (!session)
      throw evidenceError('Capture session does not belong to this QR. Reopen the camera.', 403);
    // Shared handler retains all attendance rules. Only minimal output crosses this boundary.
    const originalJson = res.json.bind(res);
    res.json = (data) =>
      originalJson(
        data.attendance
          ? {
              message: 'Your check-in is saved',
              ...completion(data.attendance),
            }
          : data
      );
    await checkIn(req, res);
  } catch (error) {
    if (!res.headersSent)
      res.status(error.status || 503).json({
        message: error.status ? error.message : 'Could not save check-in. Check status and retry.',
      });
  } finally {
    if (lease)
      await MobileCheckInHandoff.updateOne(
        {
          _id: lease._id,
          tokenHash: lease.tokenHash,
          processingUntil: lease.processingUntil,
        },
        { $unset: { processingUntil: 1 } }
      ).catch(() => {});
  }
}
