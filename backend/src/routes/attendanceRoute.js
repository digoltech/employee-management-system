import express from 'express';
import {
  checkIn,
  checkOut,
  startRecess,
  endRecess,
  updateAttendance,
  getCurrentStatus,
} from '../controllers/attendanceController.js';
import verifyToken from '../middleware/verifyToken.js';
import checkRole from '../middleware/checkRole.js';
import selfieUpload from '../middleware/selfieUpload.js';
import {
  createCheckInSession,
  getCheckInEvidence,
} from '../controllers/attendanceEvidenceController.js';
import rateLimit from 'express-rate-limit';
import validateZod from '../middleware/validateZod.js';
import {
  attendanceCheckInSchema,
  attendanceCheckOutSchema,
  attendanceRecessSchema,
  attendanceParamsSchema,
  updateAttendanceSchema,
} from '../validations/attendanceValidation.js';

const router = express.Router();
const captureLimiter = rateLimit({
  windowMs: 60000,
  limit: 10,
  keyGenerator: (req) => String(req.user._id),
  message: { message: 'Too many camera check-in attempts. Wait one minute and retry.' },
});

router.post(
  '/checkin-session',
  verifyToken,
  checkRole(['employee']),
  captureLimiter,
  createCheckInSession
);
router.get(
  '/:attendanceId/evidence',
  verifyToken,
  checkRole(['employee', 'admin']),
  getCheckInEvidence
);
router.get(
  '/:attendanceId/evidence/image',
  verifyToken,
  checkRole(['employee', 'admin']),
  getCheckInEvidence
);

router.post(
  '/checkin',
  verifyToken,
  checkRole(['employee']),
  captureLimiter,
  selfieUpload,
  validateZod(attendanceCheckInSchema),
  checkIn
); // Check-In Route
router.post(
  '/checkout',
  verifyToken,
  checkRole(['employee']),
  validateZod(attendanceCheckOutSchema),
  checkOut
); // Check-Out Route
router.post(
  '/start-recess',
  verifyToken,
  checkRole(['employee']),
  validateZod(attendanceRecessSchema),
  startRecess
); // Start Recess Route
router.post(
  '/end-recess',
  verifyToken,
  checkRole(['employee']),
  validateZod(attendanceRecessSchema),
  endRecess
); // End Recess Route
router.put(
  '/update-attendance/:attendanceId',
  verifyToken,
  checkRole(['admin']),
  validateZod(attendanceParamsSchema, 'params'),
  validateZod(updateAttendanceSchema),
  updateAttendance
); // Update Attendance Route
router.get('/status', verifyToken, getCurrentStatus); // Get Current Status Route

export default router;
