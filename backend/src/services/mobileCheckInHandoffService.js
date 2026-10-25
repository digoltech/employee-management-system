import Employee from '../models/employeeSchema.js';
import MobileCheckInHandoff from '../models/mobileCheckInHandoffSchema.js';
import { getStartOfIstDay } from '../utils/dailyReportUtils.js';
import { evidenceError } from './attendanceEvidenceService.js';
import { isEmployeeEligible } from '../utils/employeeEligibility.js';

export const invalidHandoffMessage =
  'QR expired or replaced. Generate a new QR on your signed-in PC.';
export const eligibleForMobileCheckIn = isEmployeeEligible;

/** Revalidate immediately before persistence, including date and lease ownership. */
export async function assertMobileHandoffCurrent(req) {
  if (!req.mobileHandoff) return;
  const current = await MobileCheckInHandoff.exists({
    _id: req.mobileHandoff._id,
    tokenHash: req.mobileHandoff.tokenHash,
    date: getStartOfIstDay(),
    expiresAt: { $gt: new Date() },
    processingUntil: { $eq: req.mobileHandoff.processingUntil, $gt: new Date() },
  });
  if (!current) throw evidenceError(invalidHandoffMessage, 401);
  const employee = await Employee.findById(req.user._id).select('role isActive employmentStatus');
  if (!eligibleForMobileCheckIn(employee)) throw evidenceError('Employee account is inactive', 403);
}
