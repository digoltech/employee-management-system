import Attendance from '../models/attendanceSchema.js';
import CheckInSession from '../models/checkInSessionSchema.js';
import {
  evidenceStatus,
  isEvidenceReady,
  photoPath,
} from '../services/attendanceEvidenceService.js';

export async function createCheckInSession(req, res) {
  if (!isEvidenceReady())
    return res
      .status(503)
      .json({ message: 'Selfie check-in is not ready. Contact your administrator.' });
  const issuedAt = new Date();
  try {
    const session = await CheckInSession.create({
      employee: req.user._id,
      issuedAt,
      expiresAt: new Date(issuedAt.getTime() + 300000),
    });
    return res
      .status(201)
      .json({ sessionId: session._id, serverTime: issuedAt, expiresAt: session.expiresAt });
  } catch {
    return res.status(503).json({ message: 'Could not start camera check-in. Please retry.' });
  }
}

export async function getCheckInEvidence(req, res) {
  res.set('Cache-Control', 'private, no-store');
  if (!/^[a-f0-9]{24}$/i.test(req.params.attendanceId))
    return res.status(400).json({ message: 'Invalid attendance ID' });
  try {
    const record = await Attendance.findById(req.params.attendanceId).select(
      '+checkInEvidence.storageKey'
    );
    if (!record) return res.status(404).json({ message: 'Attendance record not found' });
    if (req.user.role !== 'admin' && String(record.employee) !== String(req.user._id)) {
      return res.status(403).json({ message: 'You cannot view this attendance proof.' });
    }
    const status = evidenceStatus(record);
    if (req.path.endsWith('/image')) {
      if (status !== 'available' || !record.checkInEvidence.storageKey)
        return res.status(410).json({
          message: 'Selfie expired or unavailable. Attendance time and location are retained.',
        });
      return res.sendFile(photoPath(record.checkInEvidence.storageKey), (error) => {
        if (error && !res.headersSent)
          res
            .status(error.code === 'ENOENT' ? 404 : 500)
            .json({ message: 'Selfie unavailable. Attendance metadata is retained.' });
      });
    }
    return res.json({
      attendanceId: record._id,
      status,
      checkInTime: record.checkInTime,
      acceptedAt: record.checkInEvidence?.acceptedAt || null,
      location: record.checkInLocation,
      capturedAt: record.checkInEvidence?.capturedAt || null,
      expiresAt: record.checkInEvidence?.expiresAt || null,
      identity: record.checkInEvidence?.identity || { email: record.employeeEmail },
      effectiveCheckInTime: record.checkInTime,
      effectiveCheckOutTime: record.checkOutTime || null,
      revision: Number(record.revision || 0),
      corrected: Boolean(record.originalPunches),
      source: record.source || 'legacy',
    });
  } catch {
    return res.status(500).json({ message: 'Unable to load attendance proof.' });
  }
}
