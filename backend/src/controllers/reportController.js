import { resolveAttendanceCredit, attendanceSnapshot } from '../utils/attendancePolicy.js';
import { changeAttendanceMaster } from './attendanceCorrectionController.js';
import Attendance from '../models/attendanceSchema.js';
import Employee from '../models/employeeSchema.js';
import Payroll from '../models/payrollSchema.js';
import AdminAttendanceSettings from '../models/adminAttendanceSettingsSchema.js';
import { getIstDayKey, getIstDayOfWeek, getIstDayStartFromParts } from '../utils/timezoneUtils.js';
import { getEmployeesOnHoliday } from '../services/holidayPayrollService.js';

const parseYmd = (value) => {
  const [year, month, day] = String(value || '')
    .split('-')
    .map(Number);
  if (!year || !month || !day) return null;
  return getIstDayStartFromParts(year, month, day);
};

const toYmd = (date) => {
  return getIstDayKey(date);
};
const weekdayNames = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

// Calculate status based on actual working hours and attendance settings
const calculateStatusFromWorkingHours = resolveAttendanceCredit;

export const getAttendanceMaster = async (req, res) => {
  try {
    const { startDate, endDate, employeeId } = req.query;
    if (!startDate || !endDate) {
      return res.status(400).json({ message: 'startDate and endDate are required' });
    }

    const start = parseYmd(startDate);
    const end = parseYmd(endDate);
    if (!start || !end)
      return res.status(400).json({ message: 'Invalid date format (YYYY-MM-DD)' });

    // Fetch attendance settings to apply them to status calculation
    const settings = await AdminAttendanceSettings.findOne().lean();

    const employeeQuery = employeeId
      ? { _id: employeeId }
      : { employmentStatus: { $nin: ['relieved', 'deleting'] } };
    const employees = await Employee.find(employeeQuery)
      .select('_id name employeeCode email role department designation joinedDate')
      .lean();

    const rangeStart = start <= end ? start : end;
    const rangeEnd = start <= end ? end : start;

    // Build calendar values once; report rows reuse these across employees.
    const reportDays = [];
    const reportDayIndexByKey = new Map();
    const dayCursor = new Date(rangeStart);
    while (dayCursor <= rangeEnd) {
      const dayStr = toYmd(dayCursor);
      const dayOfWeek = getIstDayOfWeek(dayCursor);
      reportDayIndexByKey.set(dayStr, reportDays.length);
      reportDays.push({
        dayStr,
        day: weekdayNames[dayOfWeek],
        isSunday: dayOfWeek === 0,
        payrollMonthKey: dayStr.slice(0, 7),
      });
      dayCursor.setUTCDate(dayCursor.getUTCDate() + 1);
    }

    const payrollMonthKeys = new Set();
    const monthCursor = new Date(rangeStart);
    while (monthCursor <= rangeEnd) {
      payrollMonthKeys.add(
        `${monthCursor.getUTCFullYear()}-${String(monthCursor.getUTCMonth() + 1).padStart(2, '0')}`
      );
      monthCursor.setUTCMonth(monthCursor.getUTCMonth() + 1, 1);
    }

    const payrollMonthClauses = [...payrollMonthKeys].map((key) => {
      const [year, month] = key.split('-').map(Number);
      return { year, month };
    });

    const payrolls = await Payroll.find({
      employee: { $in: employees.map((e) => e._id) },
      $or: payrollMonthClauses,
    })
      .select('employee month year status')
      .lean();

    const payrollByEmployeeMonth = new Map();
    payrolls.forEach((item) => {
      payrollByEmployeeMonth.set(
        `${String(item.employee)}_${String(item.year)}-${String(item.month).padStart(2, '0')}`,
        item.status || 'unpaid'
      );
    });

    const attendanceRecords = await Attendance.find({
      employee: { $in: employees.map((e) => e._id) },
      date: { $gte: rangeStart, $lte: new Date(rangeEnd.getTime() + 24 * 60 * 60 * 1000 - 1) },
    }).lean();

    const byKey = new Map();
    attendanceRecords.forEach((record) => {
      byKey.set(`${String(record.employee)}_${toYmd(record.date)}`, record);
    });

    // Fetch holiday assignments (fixed templates + redeemed floating credits) for
    // every employee in scope across the requested range. We build two lookup
    // structures so the per-day render loop can override status to `holiday` in
    // O(1) without re-querying the holiday service per cell. Sundays are
    // already stripped by getEmployeesOnHoliday, so any hit here is guaranteed
    // to be a real working-day holiday.
    const holidayRows = await getEmployeesOnHoliday({
      startDate: rangeStart,
      endDate: rangeEnd,
      ...(employeeId ? { employeeId } : {}),
    });
    const holidaySetByEmployee = new Map(); // empId -> Set<dateKey>
    const holidayInfoByKey = new Map(); // `${empId}_${dateKey}` -> { name, source }
    holidayRows.forEach((row) => {
      const empKey = String(row.employee._id);
      if (!holidaySetByEmployee.has(empKey)) holidaySetByEmployee.set(empKey, new Set());
      row.holidays.forEach((h) => {
        const dateKey = toYmd(new Date(h.date));
        holidaySetByEmployee.get(empKey).add(dateKey);
        // Last write wins on duplicate (fixed + floating on same day) - matches
        // holidayPayrollService union semantics.
        holidayInfoByKey.set(`${empKey}_${dateKey}`, { name: h.name, source: h.source });
      });
    });

    const rows = [];
    employees.forEach((emp) => {
      const joinedDate = emp.joinedDate ? new Date(emp.joinedDate) : null;
      if (joinedDate && !Number.isNaN(joinedDate.getTime()) && joinedDate > rangeEnd) {
        return;
      }

      const joinedDateKey =
        joinedDate && !Number.isNaN(joinedDate.getTime()) && joinedDate > rangeStart
          ? toYmd(joinedDate)
          : null;
      const firstDayIndex = joinedDateKey
        ? (reportDayIndexByKey.get(joinedDateKey) ?? reportDays.length)
        : 0;
      for (let dayIndex = firstDayIndex; dayIndex < reportDays.length; dayIndex += 1) {
        const { dayStr, day, isSunday, payrollMonthKey } = reportDays[dayIndex];
        const key = `${String(emp._id)}_${dayStr}`;
        const attendance = byKey.get(key);

        // Match payroll working-day behavior: skip Sundays unless employee actually checked in.
        if (isSunday && !attendance?.checkInTime) {
          continue;
        }

        const payrollStatus =
          payrollByEmployeeMonth.get(`${String(emp._id)}_${payrollMonthKey}`) || 'unpaid';

        // Holiday check runs before the working-hours-based resolver.
        // Per the holiday-template spec, a holiday for an assigned employee
        // wins regardless of whether they punched in (employees who want to
        // work a floating-credit day must cancel the redemption first - see
        // POST /holidays/me/credits/:creditId/cancel-redemption).
        const holidaySet = holidaySetByEmployee.get(String(emp._id));
        const isHoliday = holidaySet ? holidaySet.has(dayStr) : false;
        const holidayInfo = isHoliday ? holidayInfoByKey.get(`${String(emp._id)}_${dayStr}`) : null;

        // Apply attendance settings: if manual status is set, use it; otherwise calculate from working hours
        let resolvedStatus;
        if (isHoliday) {
          resolvedStatus = 'holiday';
        } else if (attendance?.manualPayrollStatus) {
          resolvedStatus = attendance.manualPayrollStatus;
        } else {
          resolvedStatus = calculateStatusFromWorkingHours(attendance, settings);
        }

        const isSundayAbsentOrLeave =
          isSunday && (resolvedStatus === 'absent' || resolvedStatus === 'leave');

        if (isSundayAbsentOrLeave) {
          continue;
        }

        const hidePunchTimes =
          ['absent', 'leave'].includes(attendance?.manualPayrollStatus) || isHoliday;
        const statusLabel = isHoliday
          ? holidayInfo?.name
            ? `Holiday (${holidayInfo.name})`
            : 'Holiday'
          : attendance?.checkInTime && !attendance?.checkOutTime && !attendance?.manualPayrollStatus
            ? 'Checkout Pending'
            : resolvedStatus === 'absent' &&
                !attendance?.manualPayrollStatus &&
                attendance?.checkInTime
              ? 'Absent (Early Checkout)'
              : resolvedStatus === 'full-day'
                ? 'Full Day'
                : resolvedStatus === 'half-day'
                  ? 'Half Day'
                  : resolvedStatus === 'leave'
                    ? 'Leave'
                    : 'Absent';
        rows.push({
          employeeId: emp._id,
          employeeCode: emp.employeeCode || '',
          employeeName: emp.name || '',
          email: emp.email || '',
          role: emp.role || '',
          lateCheckIn: !hidePunchTimes && Boolean(attendance?.lateCheckIn),
          halfDay: !hidePunchTimes && Boolean(attendance?.halfDay),
          department: emp.department || '-',
          designation: emp.designation || '-',
          date: dayStr,
          day,
          checkInTime: hidePunchTimes ? null : attendance?.checkInTime || null,
          checkOutTime: hidePunchTimes ? null : attendance?.checkOutTime || null,
          totalWorkingTime: attendance?.totalWorkingTime || 0,
          totalRecessDuration: attendance?.totalRecessDuration || 0,
          attendanceId: attendance?._id || null,
          revision: Number(attendance?.revision || 0),
          ...attendanceSnapshot(attendance, settings, { holiday: isHoliday }),
          source: attendance?.source || 'legacy',
          corrected: Boolean(attendance?.originalPunches),
          correctedViaPayroll: Boolean(attendance?.correctedViaPayroll),
          status: resolvedStatus,
          statusLabel,
          payrollStatus,
          // Holiday rows are derived from template assignments / floating-credit
          // redemptions, not from the Attendance Master dropdown. Disable inline
          // edit so admins manage holidays through the holidays page instead.
          canEdit: payrollStatus !== 'paid' && !isHoliday,
          isHoliday,
          holidayName: holidayInfo?.name || null,
          holidaySource: holidayInfo?.source || null,
        });
      }
    });

    res.status(200).json({ message: 'Attendance master fetched', rows });
  } catch (error) {
    res.status(500).json({ message: 'Error fetching attendance master', error: error.message });
  }
};

export const updateAttendanceMasterStatus = (req, res) =>
  changeAttendanceMaster(req, res, 'status');
export const updateAttendanceMasterCheckout = (req, res) =>
  changeAttendanceMaster(req, res, 'checkout');
export const updatePayrollAttendanceStatus = (req, res) =>
  changeAttendanceMaster(req, res, 'status', { source: 'payroll_review', recalculateNow: true });
