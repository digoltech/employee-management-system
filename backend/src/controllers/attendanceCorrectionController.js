import Attendance from '../models/attendanceSchema.js';
import Admin from '../models/adminSchema.js';
import Employee from '../models/employeeSchema.js';
import Correction from '../models/attendanceCorrectionSchema.js';
import Audit from '../models/attendanceAuditSchema.js';
import Payroll from '../models/payrollSchema.js';
import AttendancePeriod from '../models/attendancePeriodSchema.js';
import { getStartOfIstDay } from '../utils/timezoneUtils.js';
import {
  applyAttendanceChange,
  mutateAttendance,
  parseAttendanceDate,
  requireReason,
  requireRevision,
  findAttendanceDay,
  punchSnapshot,
  validateAttendanceInterval,
  reconcileRecessDuration,
} from '../services/attendanceMutationService.js';
import {
  attendanceError,
  attendanceTransaction,
  withAttendancePeriod,
  periodFor,
  queueAttendanceRecalculation,
  runAttendanceRecalculation,
} from '../services/attendanceTransactionService.js';
import {
  getManualFullDayTimes,
  getFullDayCheckoutTime,
  getTimeOnDay,
  DEFAULT_CHECK_IN_TIME,
} from '../utils/attendanceTimeUtils.js';
import { getEmployeeHolidayDateSet } from '../services/holidayPayrollService.js';
import { getIstDayKey } from '../utils/timezoneUtils.js';

const errorResponse = (res, error) =>
  res.status(error.code === 11000 ? 409 : error.status || 503).json({
    message:
      error.code === 11000
        ? 'A pending request already exists for this date.'
        : error.status
          ? error.message
          : 'Could not save attendance changes. Please retry.',
    code:
      error.code === 11000
        ? 'DUPLICATE_REQUEST'
        : error.status
          ? error.code
          : 'ATTENDANCE_UNAVAILABLE',
  });
const validId = (id) => typeof id === 'string' && /^[a-f\d]{24}$/i.test(id);
const keysAllowed = (body, allowed) => {
  if (!body || Object.keys(body).some((key) => !allowed.includes(key)))
    throw attendanceError('Unexpected request fields.');
};
const proposedTimes = (body) => {
  const result = {};
  for (const field of ['checkInTime', 'checkOutTime'])
    if (body[field] !== undefined) {
      if (
        typeof body[field] !== 'string' ||
        !/^\d{4}-\d{2}-\d{2}T.*Z$/.test(body[field]) ||
        !Number.isFinite(Date.parse(body[field]))
      )
        throw attendanceError('Punch times must be valid UTC ISO timestamps.');
      result[field] = new Date(body[field]);
    }
  if (!Object.keys(result).length)
    throw attendanceError('Provide at least one requested punch time.');
  return result;
};
const pagination = (query) => {
  const page = Number(query.page ?? 1),
    limit = Number(query.limit ?? 25);
  if (!Number.isInteger(page) || page < 1 || !Number.isInteger(limit) || limit < 1 || limit > 100)
    throw attendanceError('Invalid pagination; limit must be between 1 and 100.');
  return { page, limit };
};

export async function createCorrection(req, res) {
  try {
    keysAllowed(req.body, ['date', 'checkInTime', 'checkOutTime', 'reason']);
    const date = parseAttendanceDate(req.body.date);
    const today = getStartOfIstDay();
    if (date > today || date < new Date(today.getTime() - 30 * 86400000))
      throw attendanceError(
        'Requests are allowed for today and the previous 30 IST calendar days.'
      );
    const reason = requireReason(req.body.reason);
    const proposed = proposedTimes(req.body);
    const result = await withAttendancePeriod(periodFor(req.user._id, date), async () => {
      const record = await findAttendanceDay(req.user._id, date);
      if (!record && (!proposed.checkInTime || !proposed.checkOutTime))
        throw attendanceError('A missed day requires both check-in and checkout.');
      validateAttendanceInterval(
        reconcileRecessDuration({
          ...(record?.toObject() || { date, totalRecessDuration: 0 }),
          ...proposed,
        }),
        { employeeRequest: true }
      );
      const period = periodFor(req.user._id, date);
      const holidays = await getEmployeeHolidayDateSet({
        employeeId: req.user._id,
        month: period.month,
        year: period.year,
      });
      const request = await Correction.create({
        employee: req.user._id,
        date,
        proposed,
        reason,
        attendance: record?._id,
        baseRevision: Number(record?.revision || 0),
        before: punchSnapshot(record),
        conditions: {
          manualPayrollStatus: record?.manualPayrollStatus || null,
          holiday: holidays.all.has(getIstDayKey(date)),
        },
      });
      await Audit.create({
        attendance: record?._id,
        employee: req.user._id,
        date,
        actor: req.user._id,
        actorRole: req.user.role,
        action: 'request_created',
        source: 'employee_request',
        request: request._id,
        reason,
        before: punchSnapshot(record),
        after: proposed,
      });
      return request;
    });
    return res
      .status(201)
      .json({ message: 'Correction request submitted for admin review.', request: result });
  } catch (error) {
    return errorResponse(res, error);
  }
}

export async function listCorrections(req, res) {
  res.set('Cache-Control', 'private, no-store');
  try {
    const { page, limit } = pagination(req.query);
    const filter = req.user.role === 'employee' ? { employee: req.user._id } : {};
    if (req.query.employeeId && req.user.role === 'admin') {
      if (!validId(req.query.employeeId)) throw attendanceError('Invalid employee ID.');
      filter.employee = req.query.employeeId;
    }
    if (req.query.employeeSearch && req.user.role === 'admin') {
      if (typeof req.query.employeeSearch !== 'string' || req.query.employeeSearch.length > 100)
        throw attendanceError('Employee search must be at most 100 characters.');
      const literal = req.query.employeeSearch.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      filter.employee = {
        $in: await Employee.find({
          $or: ['name', 'email', 'employeeCode'].map((field) => ({
            [field]: { $regex: literal, $options: 'i' },
          })),
        }).distinct('_id'),
      };
    }
    if (req.query.from || req.query.to) {
      filter.date = {};
      if (req.query.from) filter.date.$gte = parseAttendanceDate(req.query.from);
      if (req.query.to)
        filter.date.$lt = new Date(parseAttendanceDate(req.query.to).getTime() + 86400000);
      if (filter.date.$gte && filter.date.$lt && filter.date.$gte >= filter.date.$lt)
        throw attendanceError('Invalid date range.');
    }
    const pendingCount = await Correction.countDocuments({ ...filter, status: 'pending' });
    if (req.query.status) {
      if (!['pending', 'approved', 'rejected', 'withdrawn'].includes(req.query.status))
        throw attendanceError('Invalid request status.');
      filter.status = req.query.status;
    }
    const total = await Correction.countDocuments(filter);
    const requests = await Correction.find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .populate('employee', 'name employeeCode email')
      .lean();
    const visible = requests.filter((item) => item.employee?._id);
    const dayFilters = visible.map((item) => ({
      employee: item.employee._id,
      date: { $gte: item.date, $lt: new Date(item.date.getTime() + 86400000) },
    }));
    const periodFilters = visible.map((item) => periodFor(item.employee._id, item.date));
    const records = dayFilters.length ? await Attendance.find({ $or: dayFilters }).lean() : [];
    const payrolls = periodFilters.length
      ? await Payroll.find({ $or: periodFilters, status: 'paid' })
          .select('employee month year')
          .lean()
      : [];
    const periods = periodFilters.length
      ? await AttendancePeriod.find({ $or: periodFilters, payrollPending: true }).lean()
      : [];
    for (const request of requests) {
      const employeeId = String(request.employee?._id);
      const record = records.find(
        (item) =>
          String(item.employee) === employeeId &&
          getStartOfIstDay(item.date).getTime() === request.date.getTime()
      );
      const period = periodFor(employeeId, request.date);
      const matches = (item) =>
        String(item.employee) === employeeId &&
        item.month === period.month &&
        item.year === period.year;
      request.current = punchSnapshot(record);
      request.currentAttendanceId = record?._id || null;
      request.stale =
        String(record?._id || '') !== String(request.attendance || '') ||
        Number(record?.revision || 0) !== request.baseRevision;
      request.payrollLocked = payrolls.some(matches);
      request.payrollPending = periods.some(matches);
      request.manualPayrollStatus = record?.manualPayrollStatus || null;
    }
    return res.json({ requests, pendingCount, page, limit, total });
  } catch (error) {
    return errorResponse(res, error);
  }
}

export async function withdrawCorrection(req, res) {
  try {
    if (!validId(req.params.id)) throw attendanceError('Invalid request ID.');
    keysAllowed(req.body, ['expectedRevision']);
    requireRevision(req.body.expectedRevision);
    const request = await attendanceTransaction(async () => {
      const item = await Correction.findOneAndUpdate(
        {
          _id: req.params.id,
          employee: req.user._id,
          status: 'pending',
          revision: req.body.expectedRevision,
        },
        { $set: { status: 'withdrawn' }, $inc: { revision: 1 } },
        { new: true }
      );
      if (!item)
        throw attendanceError('Request changed or cannot be withdrawn.', 409, 'STALE_REQUEST');
      await Audit.create({
        attendance: item.attendance,
        employee: req.user._id,
        date: item.date,
        actor: req.user._id,
        actorRole: req.user.role,
        action: 'request_withdrawn',
        source: 'employee_request',
        request: item._id,
        reason: item.reason,
      });
      return item;
    });
    return res.json({ message: 'Request withdrawn.', request });
  } catch (error) {
    return errorResponse(res, error);
  }
}

export async function deleteCorrection(req, res) {
  try {
    if (!validId(req.params.id)) throw attendanceError('Invalid request ID.');
    keysAllowed(req.body, ['expectedRevision']);
    requireRevision(req.body.expectedRevision);
    const deleted = await attendanceTransaction(async () => {
      const filter = {
        _id: req.params.id,
        status: 'pending',
        revision: req.body.expectedRevision,
        ...(req.user.role === 'employee' ? { employee: req.user._id } : {}),
      };
      const item = await Correction.findOneAndDelete(filter);
      if (!item)
        throw attendanceError(
          'Only a pending request can be deleted. Refresh the list.',
          409,
          'STALE_REQUEST'
        );
      await Audit.create({
        attendance: item.attendance,
        employee: item.employee,
        date: item.date,
        actor: req.user._id,
        actorRole: req.user.role,
        action: 'request_deleted',
        source: req.user.role === 'admin' ? 'admin_review' : 'employee_request',
        request: item._id,
        reason: item.reason,
        before: item.before,
        after: item.proposed,
      });
      return item;
    });
    return res.json({ message: 'Pending request deleted.', requestId: deleted._id });
  } catch (error) {
    return errorResponse(res, error);
  }
}

export async function decideCorrection(req, res) {
  try {
    if (!validId(req.params.id)) throw attendanceError('Invalid request ID.');
    keysAllowed(req.body, [
      'decision',
      'expectedRevision',
      'expectedAttendanceRevision',
      'expectedAttendanceId',
      'reason',
    ]);
    requireRevision(req.body.expectedRevision);
    if (!['approved', 'rejected'].includes(req.body.decision))
      throw attendanceError('Choose approved or rejected.');
    if (req.body.decision === 'rejected') requireReason(req.body.reason);
    if (
      req.body.reason !== undefined &&
      (typeof req.body.reason !== 'string' || req.body.reason.length > 1000)
    )
      throw attendanceError('Review reason must be at most 1000 characters.');
    const initial = await Correction.findById(req.params.id);
    if (!initial) throw attendanceError('Correction request not found.', 404);
    const correctionPeriod = periodFor(initial.employee, initial.date);
    let payrollPaid = false;
    const review = async () => {
      const item = await Correction.findById(initial._id);
      if (item.status !== 'pending' || item.revision !== req.body.expectedRevision)
        throw attendanceError(
          'Request already reviewed or changed. Refresh the list.',
          409,
          'STALE_REQUEST'
        );
      if (req.body.decision === 'approved') {
        payrollPaid = Boolean(await Payroll.exists({ ...correctionPeriod, status: 'paid' }));
        const current = await findAttendanceDay(item.employee, item.date);
        const currentId = String(current?._id || '');
        const originalId = String(item.attendance || '');
        const currentRevision = Number(current?.revision || 0);
        const reviewedLatest =
          req.body.expectedAttendanceId !== undefined &&
          req.body.expectedAttendanceRevision !== undefined;
        if (reviewedLatest) {
          requireRevision(req.body.expectedAttendanceRevision);
          if (
            currentId !== String(req.body.expectedAttendanceId || '') ||
            currentRevision !== req.body.expectedAttendanceRevision
          )
            throw attendanceError(
              'Attendance changed since review. Refresh and review the latest times.',
              409,
              'STALE_ATTENDANCE'
            );
        } else if (currentId !== originalId || currentRevision !== item.baseRevision)
          throw attendanceError(
            'Attendance changed. Refresh and review the latest times.',
            409,
            'STALE_ATTENDANCE'
          );
        const record = await applyAttendanceChange({
          employeeId: item.employee,
          date: item.date,
          expectedRevision: currentRevision,
          actor: req.user,
          reason: item.reason,
          changes: item.toObject().proposed,
          requestId: item._id,
          source: 'approved_correction',
          employeeRequest: false,
          skipPayrollRecalculation: payrollPaid,
        });
        item.attendance = record._id;
      }
      item.status = req.body.decision;
      item.revision += 1;
      item.reviewedBy = req.user._id;
      item.reviewedAt = new Date();
      item.reviewReason = req.body.reason?.trim() || '';
      await item.save();
      await Audit.create({
        attendance: item.attendance,
        employee: item.employee,
        date: item.date,
        actor: req.user._id,
        actorRole: req.user.role,
        action: `request_${item.status}`,
        source: 'admin_review',
        request: item._id,
        reason: item.reviewReason || item.reason,
      });
      return item;
    };
    const request =
      req.body.decision === 'approved'
        ? await withAttendancePeriod(correctionPeriod, review, { allowPaid: true })
        : await attendanceTransaction(review);
    if (request.status === 'approved' && !payrollPaid)
      queueAttendanceRecalculation(correctionPeriod);
    return res.json({
      message: `Request ${request.status}.`,
      request,
      payrollPending: request.status === 'approved' && !payrollPaid,
    });
  } catch (error) {
    return errorResponse(res, error);
  }
}

export async function attendanceAudit(req, res) {
  res.set('Cache-Control', 'private, no-store');
  try {
    if (!validId(req.params.attendanceId)) throw attendanceError('Invalid attendance ID.');
    const record = await Attendance.findById(req.params.attendanceId);
    if (!record) throw attendanceError('Attendance not found.', 404);
    if (req.user.role !== 'admin' && String(record.employee) !== String(req.user._id))
      throw attendanceError('Access denied.', 403);
    const { page, limit } = pagination(req.query);
    const filter = { employee: record.employee, date: getStartOfIstDay(record.date) };
    const total = await Audit.countDocuments(filter);
    const events = await Audit.find(filter)
      .sort({ at: -1, _id: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean();
    const actors = events.map((event) => event.actor);
    const admins = await Admin.find({ _id: { $in: actors } })
      .select('name')
      .lean();
    const employees = await Employee.find({ _id: { $in: actors } })
      .select('name')
      .lean();
    const labels = new Map(
      [...admins, ...employees].map((person) => [String(person._id), person.name])
    );
    for (const event of events)
      event.actorLabel = labels.get(String(event.actor)) || event.actorRole;
    return res.json({
      events,
      total,
      page,
      limit,
      revision: Number(record.revision || 0),
      originalPunches: record.originalPunches || null,
      current: punchSnapshot(record),
    });
  } catch (error) {
    return errorResponse(res, error);
  }
}

export async function updateAttendanceWithAudit(req, res) {
  try {
    if (!validId(req.params.attendanceId)) throw attendanceError('Invalid attendance ID.');
    const existing = await Attendance.findById(req.params.attendanceId);
    if (!existing) throw attendanceError('Attendance not found.', 404);
    const { reason, expectedRevision, ...changes } = req.body;
    const attendance = await mutateAttendance({
      employeeId: existing.employee,
      date: getStartOfIstDay(existing.date),
      expectedRevision,
      actor: req.user,
      reason,
      changes,
    });
    queueAttendanceRecalculation(periodFor(existing.employee, existing.date));
    return res.json({
      message: 'Attendance updated; payroll recalculation queued.',
      attendance,
      payrollPending: true,
    });
  } catch (error) {
    return errorResponse(res, error);
  }
}

export async function changeAttendanceMaster(req, res, mode, options = {}) {
  try {
    keysAllowed(req.body, [
      'employeeId',
      'date',
      'reason',
      'expectedRevision',
      mode === 'status' ? 'status' : 'checkoutHour',
    ]);
    if (!validId(req.body.employeeId)) throw attendanceError('Invalid employee ID.');
    const date = parseAttendanceDate(req.body.date);
    if (mode === 'status' && !['full-day', 'half-day', 'leave', 'absent'].includes(req.body.status))
      throw attendanceError('Invalid attendance status.');
    const hour = Number(req.body.checkoutHour);
    if (
      mode === 'checkout' &&
      (!Number.isFinite(hour) || hour < 18 || hour > 21.5 || !Number.isInteger(hour * 2))
    )
      throw attendanceError('Checkout must be between 6:00 PM and 9:30 PM in 30-minute steps.');
    const attendance = await mutateAttendance({
      employeeId: req.body.employeeId,
      date,
      expectedRevision: req.body.expectedRevision,
      reason:
        typeof req.body.reason === 'string' && req.body.reason.trim()
          ? req.body.reason
          : 'Admin attendance change; no reason provided',
      actor: req.user,
      source: options.source || `attendance_master_${mode}`,
      buildChanges: (record, employee, settings) => {
        const checkInTime =
          record.checkInTime ||
          getTimeOnDay(date, employee.predefinedCheckInTime, DEFAULT_CHECK_IN_TIME);
        if (mode === 'checkout')
          return { checkInTime, checkOutTime: new Date(date.getTime() + hour * 3600000) };
        const status = req.body.status;
        const predefined = getTimeOnDay(
          date,
          employee.predefinedCheckInTime,
          DEFAULT_CHECK_IN_TIME
        );
        if (status === 'full-day')
          return {
            manualPayrollStatus: status,
            ...(options.source === 'payroll_review' ? { correctedViaPayroll: true } : {}),
            ...getManualFullDayTimes(record, predefined, settings),
          };
        return {
          manualPayrollStatus: status,
          ...(options.source === 'payroll_review' ? { correctedViaPayroll: true } : {}),
          checkInTime: predefined,
          checkOutTime:
            status === 'half-day'
              ? getFullDayCheckoutTime({
                  dayStart: date,
                  checkInTime: predefined,
                  totalWorkingMinutes: 240,
                  breakStartTime: settings.breakStartTime,
                  breakEndTime: settings.breakEndTime,
                })
              : predefined,
          ...(['leave', 'absent'].includes(status) ? { totalRecessDuration: 0 } : {}),
        };
      },
    });
    if (options.recalculateNow)
      await runAttendanceRecalculation(periodFor(req.body.employeeId, date));
    else queueAttendanceRecalculation(periodFor(req.body.employeeId, date));
    return res.json({
      message: options.recalculateNow
        ? 'Attendance and payroll updated.'
        : 'Attendance updated; payroll recalculation queued.',
      attendance,
      payrollPending: !options.recalculateNow,
    });
  } catch (error) {
    return errorResponse(res, error);
  }
}
