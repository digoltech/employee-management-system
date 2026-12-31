import { resolveAttendanceCredit, attendanceSnapshot } from '../utils/attendancePolicy.js';
import Attendance from '../models/attendanceSchema.js';
import Employee from '../models/employeeSchema.js';
import Leave from '../models/leaveSchema.js';
import Salary from '../models/salarySchema.js';
import AdminAttendanceSettings from '../models/adminAttendanceSettingsSchema.js';
import mongoose from 'mongoose';
import {
  getEndOfIstDay,
  getIstDayKey,
  getIstDayOfWeek,
  getIstDayStartFromParts,
  getIstMonthRange,
  getStartOfIstDay,
  toIstDate,
} from '../utils/timezoneUtils.js';
import {
  getEmployeeHolidayDateSet,
  getEmployeesOnHoliday,
} from '../services/holidayPayrollService.js';
import {
  DEFAULT_CHECK_IN_TIME,
  getAttendanceThresholds,
  getTimeOnDay,
} from '../utils/attendanceTimeUtils.js';
import { buildEmployeeAbsentDays } from '../utils/employeeAbsentDays.js';

const getResolvedPayrollStatus = resolveAttendanceCredit;

async function getMissingCheckIns({ dayStart, dayEnd, asOf, summary, holidayIds }) {
  if (getIstDayOfWeek(dayStart) === 0) return [];

  const approvedLeave = await Leave.distinct('employee', {
    status: 'approved',
    startDate: { $lte: dayEnd },
    endDate: { $gte: dayStart },
  });
  const excluded = new Set([...holidayIds, ...approvedLeave.map(String)]);
  for (const row of summary) {
    if (row.hasCheckInPunch || row.resolvedStatus === 'leave') excluded.add(String(row.employeeId));
  }
  const candidates = await Employee.find({
    _id: { $nin: [...excluded] },
    employmentStatus: { $nin: ['relieved', 'deleting'] },
    isActive: { $ne: false },
    $or: [{ joinedDate: null }, { joinedDate: { $lte: dayEnd } }],
  })
    .select('name employeeCode predefinedCheckInTime')
    .sort({ name: 1 })
    .lean();
  return candidates
    .filter(
      (employee) =>
        getTimeOnDay(dayStart, employee.predefinedCheckInTime, DEFAULT_CHECK_IN_TIME) < asOf
    )
    .map((employee) => ({
      id: employee._id,
      name: employee.name,
      expectedAt: employee.predefinedCheckInTime || DEFAULT_CHECK_IN_TIME,
    }));
}

// Get Daily Attendance
export const getDailyAttendance = async (req, res) => {
  try {
    const { date } = req.query;
    if (!date) return res.status(400).json({ message: 'Date is required' });

    const dayStart = getStartOfIstDay(date);
    const dayEnd = getEndOfIstDay(dayStart);

    // Get all employees count
    const totalEmployees = await Employee.countDocuments({
      employmentStatus: { $nin: ['relieved', 'deleting'] },
    });
    const settings = await AdminAttendanceSettings.findOne().lean();

    // Pull every employee on holiday for this day so we can stamp the live
    // dashboard rows with status=Holiday before they fall into Absent.
    const holidayRows = await getEmployeesOnHoliday({ startDate: dayStart, endDate: dayEnd });
    const holidayInfoByEmployee = new Map(); // empId -> { name, source }
    holidayRows.forEach((row) => {
      const first = row.holidays[0] || {};
      holidayInfoByEmployee.set(String(row.employee._id), {
        name: first.name || null,
        source: first.source || null,
      });
    });

    const summary = await Attendance.aggregate([
      { $match: { date: { $gte: dayStart, $lte: dayEnd } } },
      {
        $lookup: {
          from: 'employees',
          localField: 'employee',
          foreignField: '_id',
          as: 'employeeDetails',
        },
      },
      { $unwind: '$employeeDetails' },
      { $match: { 'employeeDetails.employmentStatus': { $nin: ['relieved', 'deleting'] } } },
      {
        $project: {
          date: '$date',
          revision: { $ifNull: ['$revision', 0] },
          source: { $ifNull: ['$source', 'legacy'] },
          corrected: { $ne: [{ $ifNull: ['$originalPunches', null] }, null] },
          correctedViaPayroll: { $ifNull: ['$correctedViaPayroll', false] },
          isRecess: { $ifNull: ['$isRecess', false] },
          recessStartTime: '$recessStartTime',
          employeeName: '$employeeDetails.name',
          employeeEmail: '$employeeDetails.email',
          department: '$employeeDetails.department',
          role: '$employeeDetails.role',
          designation: '$employeeDetails.designation',
          employeeId: '$employeeDetails._id',
          employeeCode: '$employeeDetails.employeeCode',
          checkInTime: '$checkInTime',
          checkInLocation: { $ifNull: ['$checkInLocation', 'N/A'] },
          checkOutTime: '$checkOutTime',
          checkOutLocation: { $ifNull: ['$checkOutLocation', 'N/A'] },
          recessEndTime: '$recessEndTime',
          recessStartLocation: { $ifNull: ['$recessStartLocation', 'N/A'] },
          recessEndLocation: { $ifNull: ['$recessEndLocation', 'N/A'] },
          recessSessions: { $ifNull: ['$recessSessions', []] },
          totalWorkTime: { $ifNull: ['$totalWorkingTime', 0] },
          totalRecessDuration: { $ifNull: ['$totalRecessDuration', 0] },
          currentStatus: { $ifNull: ['$currentStatus', 'Unknown'] },
          lateCheckIn: { $ifNull: ['$lateCheckIn', false] },
          halfDay: { $ifNull: ['$halfDay', false] },
          manualPayrollStatus: { $ifNull: ['$manualPayrollStatus', null] },
        },
      },
    ]);

    const { fullDayMinutes: fullDayThresholdMinutes, absentMinutes: minAbsentHours } =
      getAttendanceThresholds(settings);
    const halfDayThresholdMinutes = Number(settings?.halfDayHours || 240);

    const asOf = new Date();
    const normalizedSummary = summary.map((emp) => {
      const snapshot = attendanceSnapshot(
        { ...emp, totalWorkingTime: emp.totalWorkTime },
        settings,
        { asOf }
      );
      const workingMinutes = snapshot.totalWorkingTime;

      const holidayInfo = holidayInfoByEmployee.get(String(emp.employeeId));
      const isHoliday = Boolean(holidayInfo);

      const resolvedStatus = isHoliday
        ? 'holiday'
        : getResolvedPayrollStatus(
            {
              manualPayrollStatus: emp.manualPayrollStatus,
              totalWorkingTime: workingMinutes,
              halfDay: emp.halfDay,
            },
            settings
          );
      const hidePunchTimes = ['absent', 'leave', 'holiday'].includes(resolvedStatus);
      const currentStatus = isHoliday
        ? holidayInfo?.name
          ? `Holiday (${holidayInfo.name})`
          : 'Holiday'
        : resolvedStatus === 'full-day'
          ? 'Present'
          : resolvedStatus === 'half-day'
            ? 'Half Day'
            : resolvedStatus === 'leave'
              ? 'Leave'
              : 'Absent';

      return {
        ...emp,
        ...snapshot,
        payrollCreditStatus: resolvedStatus,
        displayStatus:
          !isHoliday && !emp.manualPayrollStatus && !emp.checkOutTime
            ? snapshot.presenceStatus
            : currentStatus,
        resolvedStatus,
        currentStatus,
        isHoliday,
        holidayName: holidayInfo?.name || null,
        holidaySource: holidayInfo?.source || null,
        totalWorkTime: workingMinutes,
        fullDayThresholdMinutes,
        halfDayThresholdMinutes,
        minAbsentHours,
        remainingToPresentMinutes: Math.max(
          fullDayThresholdMinutes - Number(workingMinutes || 0),
          0
        ),
        halfDay: resolvedStatus === 'half-day',
        hasCheckInPunch: !!emp.checkInTime,
        hasCheckOutPunch: !!emp.checkOutTime,
        originalCheckInTime: emp.checkInTime || 'N/A',
        originalCheckOutTime: emp.checkOutTime || 'N/A',
        checkInTime: hidePunchTimes ? 'N/A' : emp.checkInTime || 'N/A',
        checkOutTime: hidePunchTimes ? 'N/A' : emp.checkOutTime || 'N/A',
      };
    });

    // Return ALL records without filtering - let frontend display all statuses
    const present = normalizedSummary.filter((emp) =>
      ['full-day', 'half-day'].includes(emp.resolvedStatus)
    ).length;
    const absentFromAttendance = normalizedSummary.filter((emp) =>
      ['absent'].includes(emp.resolvedStatus)
    ).length;
    const onHolidayWithAttendance = normalizedSummary.filter((emp) => emp.isHoliday).length;
    // Total holiday count for the day = employees on holiday (regardless of
    // whether an attendance record exists). Subtract the ones we already
    // counted via attendance so the bucket doesn't double-count.
    const onHoliday = holidayInfoByEmployee.size;
    const holidaysWithoutAttendance = Math.max(onHoliday - onHolidayWithAttendance, 0);
    const employeesWithoutAttendance = Math.max(
      totalEmployees - normalizedSummary.length - holidaysWithoutAttendance,
      0
    );
    const absent = absentFromAttendance + employeesWithoutAttendance;
    // Counters drive the dashboard StatCard. Count from the normalized summary
    // so resolvedStatus drives inclusion -- a leave/holiday/absent row never
    // lights up "Checked In" or "Checked Out" even when raw punches exist.
    const checkedIn = normalizedSummary.filter(
      (emp) =>
        emp.hasCheckInPunch &&
        !emp.hasCheckOutPunch &&
        !['leave', 'holiday'].includes(emp.resolvedStatus)
    ).length;
    const checkedOut = normalizedSummary.filter(
      (emp) =>
        emp.hasCheckInPunch &&
        emp.hasCheckOutPunch &&
        !['leave', 'holiday'].includes(emp.resolvedStatus)
    ).length;
    const onLeave = normalizedSummary.filter((emp) => emp.resolvedStatus === 'leave').length;
    const late = normalizedSummary.filter((emp) => emp.lateCheckIn).length;

    const includeFollowUp =
      req.query.includeFollowUp === '1' && getIstDayKey(dayStart) === getIstDayKey(asOf);
    const missingCheckIns = includeFollowUp
      ? await getMissingCheckIns({
          dayStart,
          dayEnd,
          asOf,
          summary: normalizedSummary,
          holidayIds: holidayInfoByEmployee.keys(),
        })
      : undefined;

    res.status(200).json({
      message: 'Daily attendance fetched successfully',
      totalEmployees,
      present,
      absent,
      onLeave,
      onHoliday,
      checkedIn,
      checkedOut,
      late,
      fullDayThresholdMinutes,
      halfDayThresholdMinutes,
      minAbsentHours,
      missingCheckIns,
      summary: normalizedSummary,
    });
  } catch (err) {
    res.status(500).json({ message: 'Error fetching daily attendance', error: err.message });
  }
};

// Get Monthly Attendance
export const getMonthlyAttendance = async (req, res) => {
  try {
    const { employeeId: requestedEmployeeId, month, year } = req.query;
    if (
      req.user.role === 'employee' &&
      requestedEmployeeId &&
      String(requestedEmployeeId) !== String(req.user._id)
    )
      return res.status(403).json({ message: 'You can only view your own attendance.' });
    const employeeId = req.user.role === 'employee' ? String(req.user._id) : requestedEmployeeId;

    if (!month || !year) {
      return res.status(400).json({ message: 'Month and year are required' });
    }

    const { start: startDate, end: endDate } = getIstMonthRange(Number(month), Number(year));

    // Admin monthly report mode: return all attendance entries for selected month.
    if (req.user.role === 'admin' && !employeeId) {
      const settings = await AdminAttendanceSettings.findOne().lean();
      const activeIds = await Employee.find({
        employmentStatus: { $nin: ['relieved', 'deleting'] },
      }).distinct('_id');
      const records = await Attendance.find({
        employee: { $in: activeIds },
        date: { $gte: startDate, $lte: endDate },
      })
        .populate('employee', 'name email employeeCode department role designation')
        .sort({ date: 1 });

      // Build a per-employee holiday set for the requested month so each
      // attendance row can be tagged when the day overlaps a holiday
      // assignment. Holidays here win over the working-hours resolver.
      const employeeIdsInScope = [
        ...new Set(records.map((r) => String(r.employee?._id)).filter(Boolean)),
      ];
      const holidaySetsByEmployee = new Map();
      const holidayInfoByKey = new Map();
      await Promise.all(
        employeeIdsInScope.map(async (empId) => {
          const { fixedDates, floatingDates, all } = await getEmployeeHolidayDateSet({
            employeeId: empId,
            month: Number(month),
            year: Number(year),
          });
          holidaySetsByEmployee.set(empId, all);
          for (const [k, v] of fixedDates) {
            holidayInfoByKey.set(`${empId}_${k}`, { name: v.name, source: 'fixed' });
          }
          for (const [k] of floatingDates) {
            // Don't overwrite a fixed entry if both exist on the same date.
            const key = `${empId}_${k}`;
            if (!holidayInfoByKey.has(key)) {
              holidayInfoByKey.set(key, { name: null, source: 'floating' });
            }
          }
        })
      );

      // Return ALL records without Sunday filter - display all statuses
      const attendanceData = records.map((record) => {
        // Compute resolved status using same logic as getDailyAttendance

        const empKey = String(record.employee?._id || '');
        const dateKey = getIstDayKey(new Date(record.date));
        const holidaySet = holidaySetsByEmployee.get(empKey);
        const isHoliday = holidaySet ? holidaySet.has(dateKey) : false;
        const holidayInfo = isHoliday ? holidayInfoByKey.get(`${empKey}_${dateKey}`) : null;

        const snapshot = attendanceSnapshot(
          record.toObject ? record.toObject() : record,
          settings,
          { holiday: isHoliday }
        );
        const resolvedStatus = snapshot.payrollCreditStatus;
        const workingMinutes = snapshot.totalWorkingTime;

        return {
          _id: record._id,
          ...snapshot,
          revision: Number(record.revision || 0),
          source: record.source || 'legacy',
          corrected: Boolean(record.originalPunches),
          correctedViaPayroll: Boolean(record.correctedViaPayroll),
          employeeId: record.employee?._id?.toString() || '',
          employeeName: record.employee?.name || 'Unknown',
          employeeCode: record.employee?.employeeCode || '',
          employeeEmail: record.employee?.email || '',
          department: record.employee?.department || '',
          role: record.employee?.role || '',
          designation: record.employee?.designation || '',
          date: record.date,
          checkInTime: record.checkInTime,
          checkOutTime: record.checkOutTime || null,
          checkInLocation: record.checkInLocation || 'N/A',
          checkOutLocation: record.checkOutLocation || 'N/A',
          recessStartLocation: record.recessStartLocation || 'N/A',
          recessEndLocation: record.recessEndLocation || 'N/A',
          recessSessions: record.recessSessions || [],
          status: resolvedStatus,
          statusLabel: isHoliday
            ? holidayInfo?.name
              ? `Holiday (${holidayInfo.name})`
              : 'Holiday'
            : null,
          isHoliday,
          holidayName: holidayInfo?.name || null,
          holidaySource: holidayInfo?.source || null,
          actualHours: Number((workingMinutes / 60).toFixed(2)),
          totalWorkingTime: workingMinutes,
          totalRecessDuration: record.totalRecessDuration || 0,
        };
      });

      return res.status(200).json({
        message: 'Monthly attendance fetched successfully',
        attendanceData,
      });
    }

    if (!employeeId) {
      return res.status(400).json({ message: 'Employee ID is required' });
    }
    if (!mongoose.Types.ObjectId.isValid(employeeId)) {
      return res.status(400).json({ message: 'Invalid Employee ID' });
    }

    // Fetch attendance records
    const records = await Attendance.find({
      employee: new mongoose.Types.ObjectId(employeeId),
      date: { $gte: startDate, $lte: endDate },
    }).sort({ date: 1 });

    // Return ALL records without filtering - display all statuses

    // Resolve this employee's holiday set for the month so per-day records
    // (and any synthesized holiday-only days) can carry status=Holiday.
    const settings = await AdminAttendanceSettings.findOne().lean();
    const {
      fixedDates,
      floatingDates,
      all: holidaySet,
    } = await getEmployeeHolidayDateSet({
      employeeId,
      month: Number(month),
      year: Number(year),
    });
    const holidayInfoByDate = new Map();
    for (const [k, v] of fixedDates) {
      holidayInfoByDate.set(k, { name: v.name, source: 'fixed' });
    }
    for (const [k] of floatingDates) {
      if (!holidayInfoByDate.has(k)) {
        holidayInfoByDate.set(k, { name: null, source: 'floating' });
      }
    }

    // Format records with derived status (Holiday wins, otherwise resolve from
    // working hours / manual override - same logic the admin monthly view
    // uses).
    const formattedRecords = records.map((record) => {
      const dateKey = getIstDayKey(new Date(record.date));
      const isHoliday = holidaySet.has(dateKey);
      const holidayInfo = isHoliday ? holidayInfoByDate.get(dateKey) : null;

      const snapshot = attendanceSnapshot(record.toObject(), settings, { holiday: isHoliday });
      const status = snapshot.payrollCreditStatus;
      const baseStatusLabel =
        {
          'full-day': 'Present',
          'half-day': 'Half Day',
          'short-day': 'Short Day',
          leave: 'On Leave',
          absent: 'Absent',
        }[status] || 'Unknown';

      const statusLabel = isHoliday
        ? holidayInfo?.name
          ? `Holiday (${holidayInfo.name})`
          : 'Holiday'
        : status === 'full-day' && !record.checkOutTime
          ? snapshot.presenceStatus
          : baseStatusLabel;

      return {
        _id: record._id,
        ...snapshot,
        revision: Number(record.revision || 0),
        source: record.source || 'legacy',
        corrected: Boolean(record.originalPunches),
        correctedViaPayroll: Boolean(record.correctedViaPayroll),
        date: record.date,
        checkInTime: record.checkInTime,
        checkInLocation: record.checkInLocation || 'N/A',
        checkOutTime: record.checkOutTime || 'N/A',
        checkOutLocation: record.checkOutLocation || 'N/A',
        recessStartTime: record.recessStartTime || null,
        recessEndTime: record.recessEndTime || null,
        recessStartLocation: record.recessStartLocation || 'N/A',
        recessEndLocation: record.recessEndLocation || 'N/A',
        recessSessions: record.recessSessions || [],
        totalWorkingTime: snapshot.totalWorkingTime,
        totalRecessDuration: record.totalRecessDuration || 0,
        status,
        statusLabel,
        currentStatus: statusLabel,
        isHoliday,
        holidayName: holidayInfo?.name || null,
        holidaySource: holidayInfo?.source || null,
      };
    });

    // Synthesize holiday-only rows for days the employee didn't punch in.
    // Without these the per-employee monthly history would hide the holiday
    // entirely, since there is no Attendance document to back it.
    const recordedDateKeys = new Set(records.map((record) => getIstDayKey(new Date(record.date))));
    const syntheticHolidayRecords = [];
    for (const dateKey of holidaySet) {
      if (recordedDateKeys.has(dateKey)) continue;
      const [y, m, d] = dateKey.split('-').map(Number);
      const dateValue = getIstDayStartFromParts(y, m, d);
      const holidayInfo = holidayInfoByDate.get(dateKey);
      syntheticHolidayRecords.push({
        _id: `holiday-${employeeId}-${dateKey}`,
        date: dateValue,
        checkInTime: null,
        checkInLocation: 'N/A',
        checkOutTime: 'N/A',
        checkOutLocation: 'N/A',
        recessStartLocation: 'N/A',
        recessEndLocation: 'N/A',
        recessSessions: [],
        totalWorkingTime: 0,
        totalRecessDuration: 0,
        status: 'holiday',
        statusLabel: holidayInfo?.name ? `Holiday (${holidayInfo.name})` : 'Holiday',
        currentStatus: holidayInfo?.name ? `Holiday (${holidayInfo.name})` : 'Holiday',
        isHoliday: true,
        holidayName: holidayInfo?.name || null,
        holidaySource: holidayInfo?.source || null,
        synthetic: true,
      });
    }

    const combinedRecords = [...formattedRecords, ...syntheticHolidayRecords].sort(
      (a, b) => new Date(a.date) - new Date(b.date)
    );

    res.status(200).json({
      message: 'Monthly attendance fetched successfully',
      totalWorkHours: `${formattedRecords.reduce((sum, row) => sum + row.totalWorkingTime, 0) / 60} hours`,
      totalWorkingMinutes: formattedRecords.reduce((sum, row) => sum + row.totalWorkingTime, 0),
      asOf: new Date(),
      records: combinedRecords,
    });
  } catch (err) {
    res.status(500).json({ message: 'Error fetching monthly attendance', error: err.message });
  }
};

// Get Absentee List
export const getAbsenteeList = async (req, res) => {
  try {
    const { startDate, endDate } = req.query;
    if (!startDate || !endDate) {
      return res.status(400).json({ message: 'Start date and end date are required' });
    }

    // Parse dates in dd-mm-yyyy format
    const parseDate = (dateStr) => {
      const [day, month, year] = dateStr.split('-').map(Number);
      return getIstDayStartFromParts(year, month, day);
    };

    const start = parseDate(startDate);
    const end = parseDate(endDate);

    // Validate parsed dates
    if (isNaN(start.getTime()) || isNaN(end.getTime())) {
      return res.status(400).json({ message: 'Invalid date format. Use dd-mm-yyyy.' });
    }

    // Adjust end date to include the entire day
    const endOfDay = getEndOfIstDay(end);

    if (getIstDayKey(start) === getIstDayKey(end) && getIstDayOfWeek(start) === 0) {
      return res.status(200).json({
        message: 'Absentee list fetched successfully',
        totalAbsent: 0,
        absentEmployees: [],
      });
    }

    // Step 1: Fetch all employees
    const allEmployees = await Employee.find(
      { employmentStatus: { $nin: ['relieved', 'deleting'] } },
      '_id name email employeeCode department role designation'
    );

    const settings = await AdminAttendanceSettings.findOne().lean();

    // Step 2: Fetch attendance records within the date range
    const attendanceRecords = await Attendance.find({
      date: { $gte: start, $lte: endOfDay },
    });

    // Employees are present only when resolved status is full-day or half-day.
    const presentEmployeeIds = new Set(
      attendanceRecords
        .filter((record) => {
          // If employee is checked in but not checked out, compute live working minutes
          let attendanceForStatus = record;
          if (record.checkInTime && !record.checkOutTime) {
            const now = new Date();
            const checkInTime = new Date(record.checkInTime);
            const workingMinutes = Math.floor((now - checkInTime) / 60000);
            attendanceForStatus = {
              ...(record.toObject ? record.toObject() : record),
              totalWorkingTime: workingMinutes,
            };
          }

          const resolvedStatus = getResolvedPayrollStatus(attendanceForStatus, settings);
          const isSunday = getIstDayOfWeek(record.date) === 0;
          if (isSunday && ['absent', 'leave'].includes(resolvedStatus)) {
            return false;
          }
          return ['full-day', 'half-day'].includes(resolvedStatus);
        })
        .map((record) => record.employee.toString())
    );

    // Step 3: Fetch employees on holiday (fixed templates + redeemed floating credits)
    const holidayRows = await getEmployeesOnHoliday({ startDate: start, endDate: endOfDay });
    const holidayEmployeeIds = new Set(holidayRows.map((row) => row.employee._id.toString()));

    // Step 4: Filter employees who are **absent** (not present and not on holiday)
    const absentEmployees = allEmployees.filter(
      (emp) =>
        !presentEmployeeIds.has(emp._id.toString()) && // Not present
        !holidayEmployeeIds.has(emp._id.toString()) // Not on holiday
    );

    res.status(200).json({
      message: 'Absentee list fetched successfully',
      totalAbsent: absentEmployees.length,
      absentEmployees,
    });
  } catch (err) {
    res.status(500).json({ message: 'Error fetching absentee list', error: err.message });
  }
};

// Get elapsed absent days for employee history. A working day still in progress
// is returned separately as "current-day" when it has no check-in.
export const getEmployeeAbsentDays = async (req, res) => {
  try {
    const { month, year } = req.query;
    if (!month || !year) {
      return res.status(400).json({ message: 'Month and year are required' });
    }

    const monthNum = Number(month);
    const yearNum = Number(year);
    if (!Number.isInteger(monthNum) || monthNum < 1 || monthNum > 12) {
      return res.status(400).json({ message: 'Invalid month' });
    }
    if (!Number.isInteger(yearNum) || yearNum < 1970 || yearNum > 2100) {
      return res.status(400).json({ message: 'Invalid year' });
    }

    // Resolve the requesting employee. Admin callers may optionally target a
    // specific employee via ?employeeId=, employees only see themselves.
    let employeeId = req.user?._id || req.user?.id;
    if (req.user?.role === 'admin' && req.query.employeeId) {
      employeeId = req.query.employeeId;
    }
    if (!employeeId) {
      return res.status(401).json({ message: 'Authenticated employee not found' });
    }
    if (!mongoose.Types.ObjectId.isValid(employeeId)) {
      return res.status(400).json({ message: 'Invalid Employee ID' });
    }

    const employee = await Employee.findById(employeeId).lean();
    if (!employee) {
      return res.status(404).json({ message: 'Employee not found' });
    }

    const settings = await AdminAttendanceSettings.findOne().lean();
    const { start: rangeStart, end: rangeEnd } = getIstMonthRange(monthNum, yearNum);

    // Cap the range at "today" so future days don't show up as absent.
    const asOf = new Date();
    const today = getEndOfIstDay(getStartOfIstDay(asOf));
    const effectiveEnd = rangeEnd < today ? rangeEnd : today;

    // If the employee joined later than the range start, only consider days on
    // or after the join date.
    const joinedDate = employee.joinedDate
      ? getIstDayStartFromParts(
          employee.joinedDate.getFullYear(),
          employee.joinedDate.getMonth() + 1,
          employee.joinedDate.getDate()
        )
      : null;
    const effectiveStart = joinedDate && joinedDate > rangeStart ? joinedDate : rangeStart;

    if (effectiveStart > effectiveEnd) {
      return res.status(200).json({
        message: 'Absent days fetched successfully',
        totalAbsents: 0,
        absentDays: [],
      });
    }

    // Resolve this employee's holiday set for the month so per-day records can
    // skip any day that is already a holiday for them.
    const { all: holidayDatesSet } = await getEmployeeHolidayDateSet({
      employeeId: employeeId.toString(),
      month: monthNum,
      year: yearNum,
    });

    // Walk every working day (Mon-Sat) in the effective range and look up the
    // resolved attendance status. Sundays are off, holidays are skipped.
    const attendanceRecords = await Attendance.find({
      employee: new mongoose.Types.ObjectId(employeeId),
      date: { $gte: effectiveStart, $lte: effectiveEnd },
    }).lean();
    const attendanceByDate = new Map(
      attendanceRecords.map((record) => [getIstDayKey(new Date(record.date)), record])
    );

    const { absentDays, totalAbsents } = buildEmployeeAbsentDays({
      start: effectiveStart,
      end: effectiveEnd,
      attendanceByDate,
      holidayDates: holidayDatesSet,
      settings,
      asOf,
    });

    return res.status(200).json({
      message: 'Absent days fetched successfully',
      totalAbsents,
      absentDays,
    });
  } catch (err) {
    console.error('Error in getEmployeeAbsentDays:', err);
    return res.status(500).json({ message: 'Error fetching absent days', error: err.message });
  }
};

// absentee list of a specific employee and then deduction
export const getEmployeeAbsenteeList = async (req, res) => {
  try {
    const { startDate, endDate, employeeId } = req.query;
    if (!employeeId) {
      return res.status(400).json({ message: 'Employee ID is required' });
    }
    if (!startDate || !endDate) {
      return res.status(400).json({ message: 'Start date and end date are required' });
    }

    // Fetch employee details
    const employee = await Employee.findById(employeeId);
    if (!employee) {
      return res.status(404).json({ message: 'Employee not found' });
    }

    const settings = await AdminAttendanceSettings.findOne().lean();

    // Fetch salary information
    const salary = await Salary.findOne({ employee: employeeId });
    if (!salary) {
      return res.status(404).json({ message: 'Salary information not found for employee' });
    }

    // Parse dates in dd-mm-yyyy format
    const parseDate = (dateStr) => {
      const [day, month, year] = dateStr.split('-').map(Number);
      return getIstDayStartFromParts(year, month, day);
    };

    const start = parseDate(startDate);
    const end = parseDate(endDate);

    // Validate parsed dates
    if (isNaN(start.getTime()) || isNaN(end.getTime())) {
      return res.status(400).json({ message: 'Invalid date format. Use dd-mm-yyyy.' });
    }

    // Get current date at start of day for consistent comparison
    const currentDate = getStartOfIstDay();

    // Adjust end date to be either the requested end date or current date, whichever is earlier
    const effectiveEndDate = getEndOfIstDay(
      new Date(Math.min(end.getTime(), currentDate.getTime()))
    );

    const joinedDate = employee.joinedDate
      ? getIstDayStartFromParts(
          employee.joinedDate.getFullYear(),
          employee.joinedDate.getMonth() + 1,
          employee.joinedDate.getDate()
        )
      : null;
    const rangeStart = joinedDate && joinedDate > start ? joinedDate : start;

    // Calculate total days in the month
    const totalDaysInMonth = new Date(start.getFullYear(), start.getMonth() + 1, 0).getDate();

    // Calculate daily salary using salary schema
    const dailySalary = salary.baseSalary / totalDaysInMonth;

    // Helper function to format date to YYYY-MM-DD for comparison
    const formatDateForComparison = (date) => getIstDayKey(date);

    // Generate all working dates (Excluding Sundays)
    const getWorkingDates = (start, end) => {
      const dates = [];
      const current = new Date(start);
      while (current <= end) {
        if (getIstDayOfWeek(current) !== 0) {
          // Exclude Sundays
          dates.push(new Date(current));
        }
        current.setUTCDate(current.getUTCDate() + 1);
      }
      return dates;
    };

    const workingDates = getWorkingDates(rangeStart, effectiveEndDate);

    // Fetch employee-specific holiday dates from new template + credit sources.
    // Walk each month spanned by the range so we can reuse holidayPayrollService's
    // single-source-of-truth set, then union the per-month `all` sets.
    const monthsSpanned = [];
    const cursor = new Date(rangeStart);
    while (cursor <= effectiveEndDate) {
      const ist = toIstDate(cursor);
      const month = ist.getUTCMonth() + 1;
      const year = ist.getUTCFullYear();
      const key = `${year}-${month}`;
      if (!monthsSpanned.includes(key)) monthsSpanned.push(key);
      cursor.setUTCDate(cursor.getUTCDate() + 1);
    }
    const monthlySets = await Promise.all(
      monthsSpanned.map((key) => {
        const [year, month] = key.split('-').map(Number);
        return getEmployeeHolidayDateSet({ employeeId, month, year });
      })
    );
    const holidayDatesSet = new Set();
    for (const { all } of monthlySets) {
      for (const dateKey of all) holidayDatesSet.add(dateKey);
    }

    // Fetch attendance records
    const attendanceRecords = await Attendance.find({
      employee: employeeId,
      date: { $gte: rangeStart, $lte: effectiveEndDate },
    });

    // console.log("Attendance Records:", attendanceRecords); // DEBUG LOG

    const attendanceByDate = new Map(
      attendanceRecords.map((record) => [formatDateForComparison(new Date(record.date)), record])
    );

    const absentDates = workingDates.filter((date) => {
      const formattedDate = formatDateForComparison(date);
      if (holidayDatesSet.has(formattedDate)) return false;

      const attendance = attendanceByDate.get(formattedDate);
      return getResolvedPayrollStatus(attendance, settings) === 'absent';
    });

    // console.log("Absent Dates:", absentDates); // DEBUG LOG

    // Format absent dates
    const formattedAbsentDates = absentDates.map((date) => ({
      date: date,
      formattedDate: date.toLocaleDateString('en-GB', {
        timeZone: 'Asia/Kolkata',
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
      }),
    }));

    // Calculate total deduction
    const totalAbsents = formattedAbsentDates.length;
    const totalDeduction = totalAbsents * dailySalary;

    res.status(200).json({
      message: 'Absentee list and deductions fetched successfully',
      employeeId,
      employeeName: employee.name,
      baseSalary: salary.baseSalary,
      dailySalary: dailySalary.toFixed(2),
      totalDaysInMonth,
      totalAbsents,
      totalDeduction: totalDeduction.toFixed(2),
      absentDates: formattedAbsentDates,
    });
  } catch (err) {
    console.error('Error in getEmployeeAbsenteeList:', err);
    res.status(500).json({ message: 'Error fetching absentee list', error: err.message });
  }
};

// present list of employees
export const getPresentList = async (req, res) => {
  try {
    const { startDate, endDate } = req.query;

    if (!startDate || !endDate) {
      return res.status(400).json({ message: 'Start date and end date are required' });
    }

    // Parse dates in dd-mm-yyyy format
    const parseDate = (dateStr) => {
      const [day, month, year] = dateStr.split('-').map(Number);
      return getIstDayStartFromParts(year, month, day);
    };

    const start = parseDate(startDate);
    const end = parseDate(endDate);

    // Validate parsed dates
    if (isNaN(start.getTime()) || isNaN(end.getTime())) {
      return res.status(400).json({ message: 'Invalid date format. Use dd-mm-yyyy.' });
    }

    // Adjust end date to include the entire day
    const endOfDay = getEndOfIstDay(end);

    const settings = await AdminAttendanceSettings.findOne().lean();

    const isSundayAbsentOrLeave = (record) => {
      const resolvedStatus = getResolvedPayrollStatus(record, settings);
      return getIstDayOfWeek(record.date) === 0 && ['absent', 'leave'].includes(resolvedStatus);
    };

    const allEmployees = await Employee.find(
      { employmentStatus: { $nin: ['relieved', 'deleting'] } },
      '_id name email employeeCode department role designation'
    );
    const attendanceRecords = await Attendance.find({
      date: { $gte: start, $lte: endOfDay },
    });

    const presentEmployeeIds = new Set(
      attendanceRecords
        .filter(
          (record) =>
            ['full-day', 'half-day'].includes(getResolvedPayrollStatus(record, settings)) &&
            !isSundayAbsentOrLeave(record)
        )
        .map((record) => record.employee.toString())
    );
    const presentEmployees = allEmployees.filter((emp) =>
      presentEmployeeIds.has(emp._id.toString())
    );

    res.status(200).json({
      message: 'Present list fetched successfully',
      presentEmployees,
    });
  } catch (err) {
    res.status(500).json({ message: 'Error fetching present list', error: err.message });
  }
};

// Get Half Days of an Employee with deduction
export const getEmployeeHalfDays = async (req, res) => {
  try {
    const { startDate, endDate, employeeId } = req.query;

    // Input validation
    if (!employeeId) {
      return res.status(400).json({ message: 'Employee ID is required' });
    }
    if (!startDate || !endDate) {
      return res.status(400).json({ message: 'Start date and end date are required' });
    }

    // Parse dates in dd-mm-yyyy format
    const parseDate = (dateStr) => {
      const [day, month, year] = dateStr.split('-').map(Number);
      return getIstDayStartFromParts(year, month, day);
    };

    const start = parseDate(startDate);
    const end = parseDate(endDate);

    // Validate parsed dates
    if (isNaN(start.getTime()) || isNaN(end.getTime())) {
      return res.status(400).json({ message: 'Invalid date format. Use dd-mm-yyyy.' });
    }

    // Get current date at start of day
    const currentDate = getStartOfIstDay();

    // Adjust end date to be either the requested end date or current date, whichever is earlier
    const effectiveEndDate = getEndOfIstDay(
      new Date(Math.min(end.getTime(), currentDate.getTime()))
    );

    // Fetch employee details
    const employee = await Employee.findById(employeeId);
    if (!employee) {
      return res.status(404).json({ message: 'Employee not found' });
    }

    const settings = await AdminAttendanceSettings.findOne().lean();

    const joinedDate = employee.joinedDate
      ? getIstDayStartFromParts(
          employee.joinedDate.getFullYear(),
          employee.joinedDate.getMonth() + 1,
          employee.joinedDate.getDate()
        )
      : null;
    const rangeStart = joinedDate && joinedDate > start ? joinedDate : start;

    // Fetch attendance records and resolve half-day rows via attendance settings
    const attendanceRecords = await Attendance.find({
      employee: employeeId,
      date: { $gte: rangeStart, $lte: effectiveEndDate },
    });

    // Format half-day records
    const halfDays = attendanceRecords
      .filter((record) => getResolvedPayrollStatus(record, settings) === 'half-day')
      .map((record) => ({
        date: record.date,
        formattedDate: record.date.toLocaleDateString('en-GB', {
          timeZone: 'Asia/Kolkata',
          day: '2-digit',
          month: '2-digit',
          year: 'numeric',
        }),
        hoursWorked: record.totalWorkingTime ? (record.totalWorkingTime / 60).toFixed(2) : '0',
      }));

    // Fetch salary information
    const salary = await Salary.findOne({ employee: employeeId });
    if (!salary) {
      return res.status(404).json({ message: 'Salary information not found for employee' });
    }

    // Calculate total days in the month
    const totalDaysInMonth = new Date(start.getFullYear(), start.getMonth() + 1, 0).getDate();
    const dailySalary = salary.baseSalary / totalDaysInMonth;

    // Calculate deductions
    const totalHalfDays = halfDays.length;
    const totalDeduction = (totalHalfDays * dailySalary) / 2; // Half day = half daily salary

    res.status(200).json({
      message: 'Half days data fetched successfully',
      employeeId,
      employeeName: employee.name,
      baseSalary: salary.baseSalary,
      dailySalary: dailySalary.toFixed(2),
      totalDaysInMonth,
      totalHalfDays,
      totalDeduction: totalDeduction.toFixed(2),
      halfDayDetails: halfDays,
    });
  } catch (err) {
    console.error('Error in getEmployeeHalfDays:', err);
    res.status(500).json({ message: 'Error fetching half days data', error: err.message });
  }
};

//get average working hours of of all employees by days of week
export const getAverageWorkingHoursByDayOfWeek = async (req, res) => {
  try {
    const { startDate, endDate } = req.query;

    if (!startDate || !endDate) {
      return res.status(400).json({ message: 'Start date and end date are required' });
    }

    const parseDate = (dateStr) => {
      const [day, month, year] = dateStr.split('-').map(Number);
      return getIstDayStartFromParts(year, month, day);
    };

    const start = parseDate(startDate);
    const end = parseDate(endDate);

    if (isNaN(start.getTime()) || isNaN(end.getTime())) {
      return res.status(400).json({ message: 'Invalid date format. Use dd-mm-yyyy.' });
    }

    const endOfDay = getEndOfIstDay(end);

    // Fetch attendance records within the date range
    const attendanceRecords = await Attendance.find({
      date: { $gte: start, $lte: endOfDay },
    }).populate('employee', 'name email');

    const totalWorkingHoursByDay = new Array(7).fill(0);
    const employeeCountByDay = new Array(7).fill(0);
    const seenEmployeeDays = new Set();

    attendanceRecords.forEach((record) => {
      const dayOfWeek = getIstDayOfWeek(record.date);
      const employeeId = String(record.employee._id);
      const workingHours = (record.totalWorkingTime || 0) / 60; // Convert minutes to hours

      // Store only the latest working hours per employee per day
      const employeeDayKey = `${dayOfWeek}-${employeeId}`;
      if (!seenEmployeeDays.has(employeeDayKey)) {
        seenEmployeeDays.add(employeeDayKey);
        totalWorkingHoursByDay[dayOfWeek] += workingHours;
        employeeCountByDay[dayOfWeek] += 1;
      }
    });

    const daysOfWeek = [
      'Sunday',
      'Monday',
      'Tuesday',
      'Wednesday',
      'Thursday',
      'Friday',
      'Saturday',
    ];

    const averageWorkingHours = daysOfWeek.map((day, index) => {
      const totalEmployees = employeeCountByDay[index];
      const totalWorkingHours = totalWorkingHoursByDay[index];

      return {
        day,
        averageWorkingHours: totalEmployees
          ? (totalWorkingHours / totalEmployees).toFixed(2)
          : '0.00',
        totalWorkingHours: totalWorkingHours.toFixed(2), // Now correctly converted to hours
        totalEmployees,
      };
    });

    res.status(200).json({
      message: 'Average working hours by day of week fetched successfully',
      averageWorkingHours,
    });
  } catch (err) {
    console.error('Error in getAverageWorkingHoursByDayOfWeek:', err);
    res
      .status(500)
      .json({ message: 'Error fetching average working hours by day of week', error: err.message });
  }
};
