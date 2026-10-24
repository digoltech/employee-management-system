import Attendance from '../models/attendanceSchema.js';
import Employee from '../models/employeeSchema.js';
import Payroll from '../models/payrollSchema.js';
import AdminAttendanceSettings from '../models/adminAttendanceSettingsSchema.js';
import { recomputePayrollForAttendanceChange } from './payrollController.js';
import { getIstDayKey, getIstDayOfWeek, getIstDayStartFromParts } from '../utils/timezoneUtils.js';
import { getEmployeesOnHoliday } from '../services/holidayPayrollService.js';
import {
  DEFAULT_CHECK_IN_TIME,
  getWorkedDayStatus,
  getFullDayCheckoutTime,
  getTimeOnDay,
  getManualFullDayTimes,
  calculateWorkingMinutes,
} from '../utils/attendanceTimeUtils.js';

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

const getPredefinedCheckInForDay = (dayStart, predefinedCheckInTime = DEFAULT_CHECK_IN_TIME) =>
  getTimeOnDay(dayStart, predefinedCheckInTime, DEFAULT_CHECK_IN_TIME);

// Calculate status based on actual working hours and attendance settings
const calculateStatusFromWorkingHours = (attendance, settings) => {
  if (!attendance) return 'absent';

  const workingMinutes = attendance.totalWorkingTime || 0;
  if (attendance.halfDay) return 'half-day';
  return getWorkedDayStatus(workingMinutes, settings);
};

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

export const updateAttendanceMasterStatus = async (req, res) => {
  try {
    const { employeeId, date, status } = req.body;
    if (!employeeId || !date || !status) {
      return res.status(400).json({ message: 'employeeId, date and status are required' });
    }

    const allowed = ['full-day', 'half-day', 'leave', 'absent'];
    if (!allowed.includes(status)) {
      return res.status(400).json({ message: 'Invalid status' });
    }

    const payroll = await Payroll.findOne({
      employee: employeeId,
      month: Number(date.slice(5, 7)),
      year: Number(date.slice(0, 4)),
    });
    if (payroll?.status === 'paid') {
      return res
        .status(409)
        .json({ message: 'Cannot update attendance master for paid payroll month' });
    }

    const dayStart = parseYmd(date);
    const dayEnd = new Date(dayStart.getTime() + 24 * 60 * 60 * 1000 - 1);

    const employee = await Employee.findById(employeeId);
    if (!employee) return res.status(404).json({ message: 'Employee not found' });
    const settings = await AdminAttendanceSettings.findOne().lean();

    let attendance = await Attendance.findOne({
      employee: employeeId,
      date: { $gte: dayStart, $lte: dayEnd },
    });

    if (!attendance) {
      attendance = new Attendance({
        employee: employeeId,
        employeeEmail: employee.email,
        date: dayStart,
        checkInTime: getPredefinedCheckInForDay(dayStart, employee.predefinedCheckInTime),
        checkOutTime: getFullDayCheckoutTime({
          dayStart,
          checkInTime: getPredefinedCheckInForDay(dayStart, employee.predefinedCheckInTime),
          totalWorkingMinutes: 8 * 60,
          breakStartTime: settings?.breakStartTime,
          breakEndTime: settings?.breakEndTime,
        }),
        totalWorkingTime: 0,
      });
    }

    const predefinedCheckIn = getPredefinedCheckInForDay(dayStart, employee.predefinedCheckInTime);
    const checkInBase = predefinedCheckIn;

    attendance.manualPayrollStatus = status;
    attendance.halfDay = status === 'half-day';

    if (status === 'full-day') {
      Object.assign(attendance, getManualFullDayTimes(attendance, checkInBase, settings));
    } else if (status === 'half-day') {
      attendance.checkInTime = checkInBase;
      attendance.checkOutTime = getFullDayCheckoutTime({
        dayStart,
        checkInTime: checkInBase,
        totalWorkingMinutes: 4 * 60,
        breakStartTime: settings?.breakStartTime,
        breakEndTime: settings?.breakEndTime,
      });
      attendance.totalWorkingTime = 4 * 60;
    } else if (status === 'leave') {
      attendance.checkInTime = checkInBase;
      attendance.checkOutTime = checkInBase;
      attendance.totalWorkingTime = 0;
    } else if (status === 'absent') {
      attendance.checkInTime = checkInBase;
      attendance.checkOutTime = checkInBase;
      attendance.totalWorkingTime = 0;
    }

    await attendance.save();

    await recomputePayrollForAttendanceChange({
      employeeId,
      month: Number(date.slice(5, 7)),
      year: Number(date.slice(0, 4)),
      processedBy: req.user?._id,
    });

    res.status(200).json({ message: 'Attendance master status updated', attendance });
  } catch (error) {
    res
      .status(500)
      .json({ message: 'Error updating attendance master status', error: error.message });
  }
};

export const updateAttendanceMasterCheckout = async (req, res) => {
  try {
    const { employeeId, date, checkoutHour } = req.body;
    if (!employeeId || !date || checkoutHour === undefined) {
      return res.status(400).json({ message: 'employeeId, date and checkoutHour are required' });
    }
    const hour = Number(checkoutHour);
    if (!Number.isFinite(hour) || hour < 18 || hour > 21.5 || !Number.isInteger(hour * 2)) {
      return res
        .status(400)
        .json({ message: 'Checkout time must be between 6:00 PM and 9:30 PM in 30-minute steps' });
    }

    const payroll = await Payroll.findOne({
      employee: employeeId,
      month: Number(date.slice(5, 7)),
      year: Number(date.slice(0, 4)),
    });
    if (payroll?.status === 'paid') {
      return res
        .status(409)
        .json({ message: 'Cannot update attendance master for paid payroll month' });
    }

    const dayStart = parseYmd(date);
    const dayEnd = new Date(dayStart.getTime() + 24 * 60 * 60 * 1000 - 1);

    const employee = await Employee.findById(employeeId);
    if (!employee) return res.status(404).json({ message: 'Employee not found' });

    let attendance = await Attendance.findOne({
      employee: employeeId,
      date: { $gte: dayStart, $lte: dayEnd },
    });

    if (!attendance) {
      const predefinedCheckIn = getPredefinedCheckInForDay(
        dayStart,
        employee.predefinedCheckInTime
      );
      attendance = new Attendance({
        employee: employeeId,
        employeeEmail: employee.email,
        date: dayStart,
        checkInTime: predefinedCheckIn,
        checkOutTime: new Date(predefinedCheckIn.getTime() + 8 * 60 * 60 * 1000),
        totalWorkingTime: 0,
      });
    }

    const checkoutDate = new Date(dayStart.getTime() + hour * 60 * 60 * 1000);
    attendance.checkOutTime = checkoutDate;

    // Calculate working time if check-in exists
    if (attendance.checkInTime) {
      const settings = await AdminAttendanceSettings.findOne().lean();
      attendance.totalWorkingTime = calculateWorkingMinutes({
        dayStart,
        checkInTime: attendance.checkInTime,
        checkOutTime: checkoutDate,
        totalRecessDuration: attendance.totalRecessDuration,
        breakStartTime: settings?.breakStartTime,
        breakEndTime: settings?.breakEndTime,
      });
      attendance.halfDay = attendance.manualPayrollStatus
        ? attendance.manualPayrollStatus === 'half-day'
        : getWorkedDayStatus(attendance.totalWorkingTime, settings) === 'half-day';
    }

    await attendance.save();

    await recomputePayrollForAttendanceChange({
      employeeId,
      month: Number(date.slice(5, 7)),
      year: Number(date.slice(0, 4)),
      processedBy: req.user?._id,
    });

    res.status(200).json({ message: 'Checkout time updated', attendance });
  } catch (error) {
    res.status(500).json({ message: 'Error updating checkout time', error: error.message });
  }
};
