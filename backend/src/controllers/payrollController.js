import mongoose from 'mongoose';
import Payroll from '../models/payrollSchema.js';
import PayrollHistory from '../models/payrollHistorySchema.js';
import Salary from '../models/salarySchema.js';
import Employee from '../models/employeeSchema.js';
import Attendance from '../models/attendanceSchema.js';
import Leave from '../models/leaveSchema.js';
import LeaveTemplateAssignment from '../models/leaveTemplateAssignmentSchema.js';
import PayslipSettings from '../models/payslipSettingsSchema.js';
import PayrollSettings from '../models/payrollSettingsSchema.js';
import AdminAttendanceSettings from '../models/adminAttendanceSettingsSchema.js';
import LoanAdvance from '../models/loanAdvanceSchema.js';
import ExtraAllowance from '../models/extraAllowanceSchema.js';
import LateCheckIn from '../models/lateCheckInSchema.js';
import sendEmail from '../services/sendEmail.js';
import { generatePayslipHtml, getDefaultPayslipSettings } from '../utils/payslipUtils.js';
import { calculatePayrollAmounts } from '../utils/payrollCalculation.js';
import {
  getIstDayKey,
  getIstDayOfWeek,
  getIstDayStartFromParts,
  getStartOfIstDay,
  getIstMonthRange,
  toIstDate,
} from '../utils/timezoneUtils.js';
import { getPayrollLeaveDaysForRange, getTemplateBalance } from '../utils/leaveTemplateUtils.js';
import { getEmployeeHolidayDateSet } from '../services/holidayPayrollService.js';
import { calculateWorkingMinutes, getWorkedDayStatus } from '../utils/attendanceTimeUtils.js';

const HOURS_PER_DAY = 8;

const resolvePayslipSettings = async () => {
  let settings = await PayslipSettings.findOne();
  if (!settings) {
    settings = new PayslipSettings(getDefaultPayslipSettings());
    await settings.save();
  }
  return settings;
};

const resolvePayrollSettings = async () => {
  let settings = await PayrollSettings.findOne();
  if (!settings) {
    settings = new PayrollSettings();
    await settings.save();
  }
  return settings;
};

const toPlainObject = (value) => (value?.toObject ? value.toObject() : value || {});

const mergePayslipSettings = (snapshot, settings) => ({
  ...toPlainObject(snapshot),
  ...toPlainObject(settings),
});

const pickTemplate = (settings) => {
  return (
    settings.templates.find((template) => template.id === settings.activeTemplateId) ||
    settings.templates[0] || {
      id: 'classic-template',
      name: 'Classic Ledger',
      accentStyle: 'classic',
    }
  );
};

const getMonthRange = (month, year) => getIstMonthRange(month, year);
const isPayrollMonthClosed = (month, year) => {
  const { end } = getIstMonthRange(month, year);
  const now = new Date();
  return now > end;
};
const hasPayrollMonthStarted = (month, year) => new Date() >= getIstMonthRange(month, year).start;

const resolveAttendanceStatus = (record, settings) => {
  if (!record) return 'absent';

  if (record.manualPayrollStatus === 'leave') return 'leave';
  if (record.manualPayrollStatus === 'absent') return 'absent';
  if (record.manualPayrollStatus === 'half-day') return 'half-day';
  if (record.manualPayrollStatus === 'full-day') return 'full-day';

  const workingMinutes = Number(record.totalWorkingTime || 0);
  const minAbsentHours = Number(settings?.minAbsentHours || 180);

  return getWorkedDayStatus(workingMinutes, minAbsentHours);
};

const countWorkingDays = (month, year) => {
  const daysInMonth = new Date(year, month, 0).getDate();
  let workingDays = 0;

  for (let day = 1; day <= daysInMonth; day += 1) {
    const date = getIstDayStartFromParts(year, month, day);
    if (getIstDayOfWeek(date) !== 0) {
      workingDays += 1;
    }
  }

  return workingDays;
};

const toDateKey = (date) => getIstDayKey(date);

const toMonthIndex = (year, month) => year * 12 + (month - 1);

const getLoanAdvanceDeduction = async (employeeId, month, year, persistChanges = false) => {
  const records = await LoanAdvance.find({ employee: employeeId, status: 'active' }).lean();
  const targetIndex = toMonthIndex(year, month);
  const completedIds = [];

  const total = records.reduce((sum, record) => {
    const transactionDate = record.transactionDate ? toIstDate(record.transactionDate) : null;
    if (!transactionDate) return sum;

    const startIndex = toMonthIndex(
      transactionDate.getUTCFullYear(),
      transactionDate.getUTCMonth() + 1
    );

    if (record.type === 'advance') {
      if (targetIndex === startIndex) {
        return sum + Number(record.amount || 0);
      }
      if (targetIndex > startIndex) {
        completedIds.push(record._id);
      }
      return sum;
    }

    if (record.type !== 'loan') {
      return sum;
    }

    if (targetIndex < startIndex) return sum;

    const totalAmount = Number(record.amount || 0);
    const monthlyInstallment = Number(record.monthlyInstallment || 0);
    const installmentMonths = record.tenureMonths
      ? Number(record.tenureMonths)
      : totalAmount && monthlyInstallment
        ? Math.ceil(totalAmount / monthlyInstallment)
        : 0;
    const lastIndex = installmentMonths ? startIndex + installmentMonths - 1 : startIndex;

    if (installmentMonths && targetIndex > lastIndex) {
      completedIds.push(record._id);
      return sum;
    }

    if (record.tenureMonths && targetIndex >= startIndex + Number(record.tenureMonths)) {
      return sum;
    }

    if (record.installmentType === 'monthly') {
      if (!monthlyInstallment) return sum;
      return sum + monthlyInstallment;
    }

    if (record.installmentType === 'tenure' && record.tenureMonths) {
      return sum + Number(record.amount || 0) / Number(record.tenureMonths);
    }

    return sum;
  }, 0);

  if (persistChanges && completedIds.length) {
    await LoanAdvance.updateMany(
      { _id: { $in: completedIds }, status: 'active' },
      { $set: { status: 'completed' } }
    );
  }

  return total;
};

const getExtraAllowanceTotal = async (employeeId, month, year) => {
  const records = await ExtraAllowance.find({ employee: employeeId, status: 'active' }).lean();
  const targetIndex = toMonthIndex(year, month);

  return records.reduce((total, record) => {
    if (record.reference === 'Leave Encashment' || record.breakdown?.kind === 'leave-encashment') {
      return total;
    }

    const transactionDate = record.transactionDate ? toIstDate(record.transactionDate) : null;
    if (!transactionDate) return total;

    const startIndex = toMonthIndex(
      transactionDate.getUTCFullYear(),
      transactionDate.getUTCMonth() + 1
    );

    if (targetIndex !== startIndex) return total;
    return total + Number(record.amount || 0);
  }, 0);
};

const getConfiguredPenalty = async ({ employeeId, month, year, dailyWage, payrollSettings }) => {
  const penaltySettings = payrollSettings?.penalties;
  if (penaltySettings?.enabled === false) return 0;

  const { start, end } = getMonthRange(month, year);
  const lateCheckInCount = await LateCheckIn.countDocuments({
    employee: employeeId,
    date: { $gte: start, $lte: end },
    lateByMinutes: { $gt: 0 },
  });
  const allowedDays = Math.max(0, Number(penaltySettings?.allowedDays || 0));
  const excessLateCheckIns = Math.max(0, lateCheckInCount - allowedDays);
  if (!excessLateCheckIns) return 0;

  if (penaltySettings?.method === 'percentage') {
    return (
      excessLateCheckIns * Number(dailyWage || 0) * Number(penaltySettings.dailyWageMultiplier || 0)
    );
  }

  return excessLateCheckIns * Number(penaltySettings?.fixedPenaltyPerDay || 0);
};

const getSundayCompensationFromRecord = (record) => {
  if (!record?.checkInTime) return null;
  if (record.manualPayrollStatus === 'absent' || record.manualPayrollStatus === 'leave')
    return null;

  const isHalfDay = record.manualPayrollStatus === 'half-day' || record.halfDay;
  const fraction = isHalfDay ? 0.5 : 1;
  const label = isHalfDay ? 'half-day' : 'full-day';
  return { fraction, label };
};

const buildSundayCompensationEntries = ({ attendanceRecords, dailyWage }) => {
  return attendanceRecords
    .filter((record) => getIstDayOfWeek(new Date(record.date)) === 0)
    .map((record) => {
      const rule = getSundayCompensationFromRecord(record);
      if (!rule) return null;

      const dateKey = toDateKey(new Date(record.date));
      const amount = Number((Number(dailyWage || 0) * rule.fraction).toFixed(2));
      return {
        dateKey,
        amount,
        statusLabel: rule.label,
        remark: `Sunday compensation (${rule.label}) for ${dateKey}`,
      };
    })
    .filter(Boolean);
};

const syncSundayCompensationExtras = async ({ employeeId, month, year, entries, processedBy }) => {
  const { start, end } = getIstMonthRange(month, year);
  const existing = await ExtraAllowance.find({
    employee: employeeId,
    status: 'active',
    reference: 'Compensation',
    transactionDate: { $gte: start, $lte: end },
  });

  const existingByDate = new Map();
  existing.forEach((item) => {
    existingByDate.set(toDateKey(new Date(item.transactionDate)), item);
  });

  const desiredDates = new Set(entries.map((entry) => entry.dateKey));

  for (const entry of entries) {
    const [yearPart, monthPart, dayPart] = entry.dateKey.split('-').map(Number);
    const transactionDate = getIstDayStartFromParts(yearPart, monthPart, dayPart);
    const current = existingByDate.get(entry.dateKey);

    if (!current) {
      await ExtraAllowance.create({
        employee: employeeId,
        amount: entry.amount,
        transactionDate,
        reference: 'Compensation',
        comment: entry.remark,
        approvedBy: processedBy || undefined,
        approvedAt: new Date(),
      });
      continue;
    }

    const needsUpdate =
      Number(current.amount || 0) !== Number(entry.amount || 0) ||
      (current.comment || '') !== entry.remark;

    if (needsUpdate) {
      current.amount = entry.amount;
      current.comment = entry.remark;
      current.reference = 'Compensation';
      current.approvedBy = processedBy || current.approvedBy;
      current.approvedAt = new Date();
      await current.save();
    }
  }

  for (const current of existing) {
    const dateKey = toDateKey(new Date(current.transactionDate));
    if (!desiredDates.has(dateKey)) {
      current.status = 'cancelled';
      await current.save();
    }
  }
};

const shouldApplyLeaveEncashmentForPayroll = (month, carryForwardPeriod) => {
  if (carryForwardPeriod === 'monthly') {
    return true;
  }

  if (carryForwardPeriod === 'yearly') {
    return Number(month) === 1;
  }

  return false;
};

const buildLeaveEncashmentEntries = ({
  balance,
  dailyWage,
  month,
  year,
  templateId,
  templateName,
}) => {
  const encashmentDays = Number(balance?.encashmentDays || 0);
  if (!encashmentDays) return [];

  const amount = Number((Number(dailyWage || 0) * encashmentDays).toFixed(2));
  const dateKey = `${year}-${String(month).padStart(2, '0')}-01`;

  return [
    {
      dateKey,
      amount,
      statusLabel: 'leave encashment',
      remark: `Leave encashment for ${templateName || 'assigned template'} (${encashmentDays} day(s))`,
      breakdown: {
        kind: 'leave-encashment',
        encashmentDays,
        ratePerDay: Number(dailyWage || 0),
        totalAmount: amount,
        carryForwardDays: Number(balance?.carryForwardDays || 0),
        carryForwardLimit: Number(balance?.previousPeriodRemaining || 0),
        previousPeriodRemaining: Number(balance?.previousPeriodRemaining || 0),
        allocationPeriodStart: balance?.periodStart || null,
        allocationPeriodEnd: balance?.periodEnd || null,
        templateId: templateId || null,
        templateName: templateName || null,
      },
    },
  ];
};

const syncLeaveEncashmentExtras = async ({ employeeId, month, year, entries, processedBy }) => {
  const { start, end } = getIstMonthRange(month, year);
  const existing = await ExtraAllowance.find({
    employee: employeeId,
    status: 'active',
    reference: 'Leave Encashment',
    transactionDate: { $gte: start, $lte: end },
  });

  const existingByTemplateAndDate = new Map();
  existing.forEach((item) => {
    const key = `${toDateKey(new Date(item.transactionDate))}_${item.breakdown?.templateId || item.breakdown?.templateName || ''}`;
    existingByTemplateAndDate.set(key, item);
  });

  const desiredKeys = new Set(
    entries.map(
      (entry) =>
        `${entry.dateKey}_${entry.breakdown?.templateId || entry.breakdown?.templateName || ''}`
    )
  );

  for (const entry of entries) {
    const [yearPart, monthPart, dayPart] = entry.dateKey.split('-').map(Number);
    const transactionDate = getIstDayStartFromParts(yearPart, monthPart, dayPart);
    const mapKey = `${entry.dateKey}_${entry.breakdown?.templateId || entry.breakdown?.templateName || ''}`;
    const current = existingByTemplateAndDate.get(mapKey);

    if (!current) {
      await ExtraAllowance.create({
        employee: employeeId,
        amount: entry.amount,
        transactionDate,
        reference: 'Leave Encashment',
        comment: entry.remark,
        breakdown: entry.breakdown || null,
        approvedBy: processedBy || undefined,
        approvedAt: new Date(),
      });
      continue;
    }

    const needsUpdate =
      Number(current.amount || 0) !== Number(entry.amount || 0) ||
      (current.comment || '') !== entry.remark;

    if (needsUpdate) {
      current.amount = entry.amount;
      current.comment = entry.remark;
      current.reference = 'Leave Encashment';
      current.breakdown = entry.breakdown || null;
      current.approvedBy = processedBy || current.approvedBy;
      current.approvedAt = new Date();
      await current.save();
    }
  }

  for (const current of existing) {
    const key = `${toDateKey(new Date(current.transactionDate))}_${current.breakdown?.templateId || current.breakdown?.templateName || ''}`;
    if (!desiredKeys.has(key)) {
      current.status = 'cancelled';
      await current.save();
    }
  }
};

export const syncSundayCompensationForAttendanceChange = async ({
  employeeId,
  month,
  year,
  processedBy,
}) => {
  const employee = await Employee.findById(employeeId);
  if (!employee) {
    return null;
  }

  const { start, end } = getMonthRange(Number(month), Number(year));
  const attendanceRecords = await Attendance.find({
    employee: employee._id,
    date: { $gte: start, $lte: end },
  });

  const workingDays = countWorkingDays(Number(month), Number(year));
  const salaryRecord = await Salary.findOne({ employee: employee._id })
    .sort({ createdAt: -1 })
    .lean();

  const baseSalary = Number(salaryRecord?.contractBaseSalary ?? salaryRecord?.baseSalary ?? 0);
  const dailyWage = workingDays ? baseSalary / workingDays : 0;

  const sundayCompensationEntries = buildSundayCompensationEntries({
    attendanceRecords,
    dailyWage,
  });

  await syncSundayCompensationExtras({
    employeeId: employee._id,
    month: Number(month),
    year: Number(year),
    entries: sundayCompensationEntries,
    processedBy,
  });

  return sundayCompensationEntries;
};

const computePayroll = async ({
  employee,
  month,
  year,
  fullDays,
  halfDays,
  paidLeaves,
  unpaidDays,
  overtimeHours,
  penalties,
  loanAmount,
  extraAmount,
  netPay,
  payrollSettings,
  processedBy,
  persistSundayCompensation = false,
}) => {
  const autoLoanAmount = await getLoanAdvanceDeduction(
    employee._id,
    month,
    year,
    persistSundayCompensation
  );
  const hasManualLoanAmount = loanAmount !== undefined && loanAmount !== null;
  const totalLoanAmount = hasManualLoanAmount
    ? Number(loanAmount || 0)
    : Number(autoLoanAmount || 0);
  const { start, end } = getMonthRange(month, year);
  const nonSundayDays = countWorkingDays(month, year);

  const {
    fixedDates,
    floatingDates,
    all: holidayDays,
  } = await getEmployeeHolidayDateSet({
    employeeId: employee._id,
    month,
    year,
  });

  const workingDays = Math.max(0, nonSundayDays - holidayDays.size);

  const attendanceRecords = await Attendance.find({
    employee: employee._id,
    date: { $gte: start, $lte: end },
  });
  const adminAttendanceSettings = await AdminAttendanceSettings.findOne().lean();
  const requiredWorkingMinutes = Number(
    adminAttendanceSettings?.totalWorkingHours || HOURS_PER_DAY * 60
  );
  const bufferMinutesValue = String(payrollSettings?.overtime?.bufferMinutes || '00:00');
  let totalBufferMinutes = 0;
  if (bufferMinutesValue.includes(':')) {
    const [bufferHours, bufferMinutes] = bufferMinutesValue
      .split(':')
      .map((value) => Number(value || 0));
    totalBufferMinutes = Math.max(0, (bufferHours || 0) * 60 + (bufferMinutes || 0));
  } else {
    totalBufferMinutes = Math.max(0, Number(bufferMinutesValue || 0));
  }
  const isOvertimeEnabled = payrollSettings?.overtime?.enabled !== false;

  const salaryRecord = await Salary.findOne({ employee: employee._id })
    .sort({ createdAt: -1 })
    .lean();

  const baseSalary = Number(salaryRecord?.contractBaseSalary ?? salaryRecord?.baseSalary ?? 0);
  const dailyWage = workingDays ? baseSalary / workingDays : 0;
  const resolvedPenalties =
    penalties !== undefined && penalties !== null
      ? Number(penalties || 0)
      : await getConfiguredPenalty({
          employeeId: employee._id,
          month,
          year,
          dailyWage,
          payrollSettings,
        });

  const sundayCompensationEntries = buildSundayCompensationEntries({
    attendanceRecords,
    dailyWage,
  });
  const sundayCompensationTotal = sundayCompensationEntries.reduce(
    (sum, entry) => sum + Number(entry.amount || 0),
    0
  );

  const leaveTemplateAssignments = await LeaveTemplateAssignment.find({
    employee: employee._id,
  }).populate('template');

  let leaveEncashmentEntries = [];

  for (const assignment of leaveTemplateAssignments) {
    if (assignment?.template?.encashmentAllowed) {
      const leaveEncashmentEnabled = shouldApplyLeaveEncashmentForPayroll(
        month,
        assignment.template.carryForwardPeriod
      );
      if (leaveEncashmentEnabled) {
        const leaveBalance = await getTemplateBalance({
          employeeId: employee._id,
          template: assignment.template,
          referenceDate: start,
        });
        if (leaveBalance) {
          const entries = buildLeaveEncashmentEntries({
            balance: leaveBalance,
            dailyWage,
            month,
            year,
            templateId: assignment.template._id,
            templateName: assignment.template.name,
          });
          if (entries && entries.length > 0) {
            leaveEncashmentEntries = [...leaveEncashmentEntries, ...entries];
          }
        }
      }
    }
  }

  const leaveEncashmentTotal = leaveEncashmentEntries.reduce(
    (sum, entry) => sum + Number(entry.amount || 0),
    0
  );

  if (persistSundayCompensation) {
    await syncSundayCompensationExtras({
      employeeId: employee._id,
      month,
      year,
      entries: sundayCompensationEntries,
      processedBy,
    });
  }

  if (persistSundayCompensation && leaveEncashmentEntries.length) {
    await syncLeaveEncashmentExtras({
      employeeId: employee._id,
      month,
      year,
      entries: leaveEncashmentEntries,
      processedBy,
    });
  }

  const storedExtraAmount = await getExtraAllowanceTotal(employee._id, month, year);
  const autoExtraAmount = persistSundayCompensation
    ? storedExtraAmount
    : storedExtraAmount + sundayCompensationTotal;

  let calculatedFullDays = 0;
  let calculatedHalfDays = 0;
  let manualLeaveDays = 0;

  attendanceRecords.forEach((record) => {
    const isSunday = getIstDayOfWeek(new Date(record.date)) === 0;
    if (isSunday) {
      return;
    }

    const resolvedStatus = resolveAttendanceStatus(record, adminAttendanceSettings);

    if (resolvedStatus === 'leave') {
      if (!record.leaveId) {
        manualLeaveDays += 1;
      }
      return;
    }
    if (resolvedStatus === 'absent') {
      return;
    }
    if (resolvedStatus === 'half-day') {
      calculatedHalfDays += 1;
      return;
    }
    calculatedFullDays += 1;
  });

  const approvedLeaves = await Leave.find({
    employee: employee._id,
    status: 'approved',
    startDate: { $lte: end },
    endDate: { $gte: start },
  });

  const approvedPaidLeaves = await Promise.all(
    approvedLeaves.map(async (leave) => {
      if (Number.isFinite(leave.paidDays) && leave.paidDays > 0) {
        return leave.paidDays;
      }

      const fallbackDays = await getPayrollLeaveDaysForRange({
        employeeId: employee._id,
        startDate: leave.startDate,
        endDate: leave.endDate,
      });

      return leave.isPaidLeave ? fallbackDays : 0;
    })
  ).then((values) => values.reduce((sum, value) => sum + Number(value || 0), 0));

  const calculatedPaidLeaves = approvedPaidLeaves + manualLeaveDays;
  const calculatedUnpaidDays = Math.max(
    0,
    workingDays - calculatedFullDays - calculatedHalfDays - calculatedPaidLeaves
  );
  const resolvedFullDays = fullDays === undefined ? calculatedFullDays : Number(fullDays || 0);
  const resolvedHalfDays = halfDays === undefined ? calculatedHalfDays : Number(halfDays || 0);
  const resolvedPaidLeaves =
    paidLeaves === undefined ? calculatedPaidLeaves : Number(paidLeaves || 0);
  const resolvedUnpaidDays =
    unpaidDays === undefined ? calculatedUnpaidDays : Number(unpaidDays || 0);
  const dailyWageOvertimeMultiplier =
    payrollSettings?.overtime?.dailyWageMultiplier !== undefined &&
    payrollSettings?.overtime?.dailyWageMultiplier !== null
      ? Number(payrollSettings.overtime.dailyWageMultiplier)
      : 1;
  const fallbackOvertimeRate = (dailyWage / HOURS_PER_DAY) * dailyWageOvertimeMultiplier;
  const configuredOvertimeRate = Number(payrollSettings?.overtime?.hourlyRate || 0);
  const overtimeRateBasis = String(payrollSettings?.overtime?.rateBasis || 'fixed');
  const overtimeRate =
    overtimeRateBasis === 'daily_wage'
      ? fallbackOvertimeRate
      : configuredOvertimeRate > 0
        ? configuredOvertimeRate
        : fallbackOvertimeRate;
  const autoOvertimeMinutes = isOvertimeEnabled
    ? attendanceRecords.reduce((total, record) => {
        if (getIstDayOfWeek(new Date(record.date)) === 0) {
          return total;
        }

        let workingMinutes = Number(record.totalWorkingTime || 0);
        if (workingMinutes > 24 * 60) {
          workingMinutes = Math.floor(workingMinutes / 60000);
        }
        if (!workingMinutes && record.checkInTime && record.checkOutTime) {
          workingMinutes = calculateWorkingMinutes({
            dayStart: getStartOfIstDay(record.date),
            checkInTime: record.checkInTime,
            checkOutTime: record.checkOutTime,
            totalRecessDuration: record.totalRecessDuration,
            breakStartTime: adminAttendanceSettings?.breakStartTime,
            breakEndTime: adminAttendanceSettings?.breakEndTime,
          });
        }
        const overtimeMinutes = Math.max(
          0,
          workingMinutes - requiredWorkingMinutes - totalBufferMinutes
        );
        return total + overtimeMinutes;
      }, 0)
    : 0;
  const resolvedOvertimeHours =
    overtimeHours !== undefined && overtimeHours !== null
      ? Number(overtimeHours || 0)
      : Math.round((autoOvertimeMinutes / 60) * 100) / 100;
  const overtimeAmount = resolvedOvertimeHours * overtimeRate;
  const halfDayDeduction = resolvedHalfDays * dailyWage * 0.5;
  const professionalTax = baseSalary > 12000 ? 200 : 0;
  const defaultExtra = Number(payrollSettings?.extras?.defaultExtra || 0);
  // An explicit amount replaces the automatic allowance, including when it is zero.
  const totalExtraAmount =
    extraAmount !== undefined && extraAmount !== null
      ? Number(extraAmount || 0)
      : defaultExtra + Number(autoExtraAmount || 0);
  const leaveEncashmentAmount = Number(leaveEncashmentTotal || 0);

  const { netPay: totalSalary } = calculatePayrollAmounts({
    fullDays: resolvedFullDays,
    halfDays: resolvedHalfDays,
    paidLeaves: resolvedPaidLeaves,
    dailyWage,
    overtimeAmount,
    extraAmount: totalExtraAmount,
    leaveEncashmentAmount,
    penalties: resolvedPenalties,
    loanAmount: totalLoanAmount,
    professionalTax,
  });
  const resolvedTotalSalary = netPay === undefined ? totalSalary : Number(netPay || 0);

  const holidayBreakdown = {
    fixedDates: Array.from(fixedDates.values()).map((entry) => ({
      date: entry.date,
      name: entry.name,
    })),
    floatingDates: Array.from(floatingDates.values()).map((entry) => ({
      date: entry.date,
      creditId: entry.creditId,
    })),
    totalAmount: Number((holidayDays.size * dailyWage).toFixed(2)),
  };

  return {
    workingDays,
    fullDays: resolvedFullDays,
    halfDays: resolvedHalfDays,
    paidLeaves: resolvedPaidLeaves,
    unpaidDays: resolvedUnpaidDays,
    baseSalary,
    dailyWage,
    overtimeHours: resolvedOvertimeHours,
    overtimeAmount,
    penalties: resolvedPenalties,
    extraAmount: totalExtraAmount,
    leaveEncashmentAmount,
    halfDayDeduction,
    professionalTax,
    totalSalary: resolvedTotalSalary,
    loanAmount: totalLoanAmount,
    holidayBreakdown,
    sundayCompensation: {
      count: sundayCompensationEntries.length,
      total: Number(sundayCompensationTotal.toFixed(2)),
      dates: sundayCompensationEntries.map((entry) => ({
        date: entry.dateKey,
        amount: entry.amount,
        status: entry.statusLabel,
      })),
    },
    leaveEncashment: {
      count: leaveEncashmentEntries.length,
      total: Number(leaveEncashmentTotal.toFixed(2)),
      dates: leaveEncashmentEntries.map((entry) => ({
        date: entry.dateKey,
        amount: entry.amount,
        status: entry.statusLabel,
      })),
    },
  };
};

const upsertPayroll = async ({
  employee,
  month,
  year,
  fullDays,
  halfDays,
  paidLeaves,
  unpaidDays,
  overtimeHours,
  penalties,
  loanAmount,
  extraAmount,
  netPay,
  status = 'unpaid',
  processedBy,
}) => {
  const payrollSettings = await resolvePayrollSettings();
  const payrollValues = await computePayroll({
    employee,
    month,
    year,
    fullDays,
    halfDays,
    paidLeaves,
    unpaidDays,
    overtimeHours,
    penalties,
    loanAmount,
    extraAmount,
    netPay,
    payrollSettings,
    processedBy,
    persistSundayCompensation: true,
  });

  const {
    workedDaysPay: earnedBaseSalary,
    paidLeavePay,
    deductions: salaryDeductions,
  } = calculatePayrollAmounts(payrollValues);
  const salaryBonuses =
    Number(payrollValues.extraAmount || 0) +
    Number(payrollValues.leaveEncashmentAmount || 0) +
    payrollValues.overtimeAmount +
    paidLeavePay;

  const settings = await resolvePayslipSettings();
  const template = pickTemplate(settings);

  let salary = await Salary.findOne({
    employee: employee._id,
    salaryMonth: month,
    salaryYear: year,
  }).sort({ createdAt: -1 });

  if (!salary) {
    salary = new Salary({
      employee: employee._id,
      employeeName: employee.name,
      employeeEmail: employee.email,
      baseSalary: earnedBaseSalary,
      contractBaseSalary: payrollValues.baseSalary,
      bonuses: salaryBonuses,
      deductions: salaryDeductions,
      totalSalary: payrollValues.totalSalary,
      salaryMonth: month,
      salaryYear: year,
      templateId: template.id,
      templateName: template.name,
      payslipStatus: 'draft',
      payslipSnapshot: {
        companyName: settings.companyName,
        companyAddress: settings.companyAddress,
        companyEmail: settings.companyEmail,
        companyPhone: settings.companyPhone,
        logoData: settings.logoData,
        signatureData: settings.signatureData,
        primaryColor: settings.primaryColor,
        secondaryColor: settings.secondaryColor,
        footerNote: settings.footerNote,
      },
    });
  } else {
    salary.baseSalary = earnedBaseSalary;
    salary.contractBaseSalary = payrollValues.baseSalary;
    salary.bonuses = salaryBonuses;
    salary.deductions = salaryDeductions;
    salary.totalSalary = payrollValues.totalSalary;
    salary.salaryMonth = month;
    salary.salaryYear = year;
    salary.payslipSnapshot = {
      companyName: settings.companyName,
      companyAddress: settings.companyAddress,
      companyEmail: settings.companyEmail,
      companyPhone: settings.companyPhone,
      logoData: settings.logoData,
      signatureData: settings.signatureData,
      primaryColor: settings.primaryColor,
      secondaryColor: settings.secondaryColor,
      footerNote: settings.footerNote,
    };
  }

  salary.payrollBreakdown = {
    workedDaysPay: earnedBaseSalary,
    paidLeavePay,
    overtimePay: payrollValues.overtimeAmount,
    extraPay: payrollValues.extraAmount,
    leaveEncashmentPay: payrollValues.leaveEncashmentAmount,
    penalties: payrollValues.penalties,
    loanAmount: payrollValues.loanAmount,
    professionalTax: payrollValues.professionalTax,
    netPayAdjustment:
      payrollValues.totalSalary - (earnedBaseSalary + salaryBonuses - salaryDeductions),
  };

  await salary.save();

  const payroll = await Payroll.findOneAndUpdate(
    { employee: employee._id, month, year },
    {
      employee: employee._id,
      employeeName: employee.name,
      employeeEmail: employee.email,
      month,
      year,
      workingDays: payrollValues.workingDays,
      fullDays: payrollValues.fullDays,
      halfDays: payrollValues.halfDays,
      paidLeaves: payrollValues.paidLeaves,
      unpaidDays: payrollValues.unpaidDays,
      overtimeHours: Number(payrollValues.overtimeHours || 0),
      overtimeAmount: payrollValues.overtimeAmount,
      penalties: Number(payrollValues.penalties || 0),
      professionalTax: Number(payrollValues.professionalTax || 0),
      loanAmount: Number(payrollValues.loanAmount || 0),
      extraAmount: Number(payrollValues.extraAmount || 0),
      leaveEncashmentAmount: Number(payrollValues.leaveEncashmentAmount || 0),
      baseSalary: payrollValues.baseSalary,
      dailyWage: payrollValues.dailyWage,
      totalSalary: payrollValues.totalSalary,
      status,
      salaryRecord: salary._id,
      processedAt: new Date(),
      processedBy,
      holidayBreakdown: payrollValues.holidayBreakdown,
    },
    { new: true, upsert: true }
  );

  const sundayCompensationCount = Number(payrollValues?.sundayCompensation?.count || 0);
  const sundayCompensationTotal = Number(payrollValues?.sundayCompensation?.total || 0);
  const leaveEncashmentCount = Number(payrollValues?.leaveEncashment?.count || 0);
  const leaveEncashmentTotal = Number(payrollValues?.leaveEncashment?.total || 0);
  const historyNote =
    [
      sundayCompensationCount > 0
        ? `Sunday compensation added: ${sundayCompensationCount} entries (₹${sundayCompensationTotal.toFixed(2)}).`
        : '',
      leaveEncashmentCount > 0
        ? `Leave encashment added: ${leaveEncashmentCount} entry (₹${leaveEncashmentTotal.toFixed(2)}).`
        : '',
    ]
      .filter(Boolean)
      .join(' ')
      .trim() || 'Payroll processed';

  await PayrollHistory.create({
    payroll: payroll._id,
    processedDate: new Date(),
    paymentStatus: status,
    processedBy,
    notes: historyNote,
    changes: {
      sundayCompensation: payrollValues?.sundayCompensation || {
        count: 0,
        total: 0,
        dates: [],
      },
      leaveEncashment: payrollValues?.leaveEncashment || {
        count: 0,
        total: 0,
        dates: [],
      },
    },
  });

  return payroll;
};

export const recomputePayrollForAttendanceChange = async ({
  employeeId,
  month,
  year,
  processedBy,
  persistSundayCompensation = false,
}) => {
  const existingPayroll = await Payroll.findOne({
    employee: employeeId,
    month: Number(month),
    year: Number(year),
  });

  if (existingPayroll?.status === 'paid') {
    return null;
  }

  const employee = await Employee.findById(employeeId);
  if (!employee) {
    return null;
  }

  return upsertPayroll({
    employee,
    month: Number(month),
    year: Number(year),
    overtimeHours: undefined, // Recalculate automatically
    penalties: existingPayroll?.penalties,
    loanAmount: existingPayroll?.loanAmount,
    status: existingPayroll?.status || 'unpaid',
    processedBy,
    persistSundayCompensation,
  });
};

const emailPaidPayrollPayslip = async ({ payroll, employee, processedBy }) => {
  if (payroll?.status !== 'paid' || !payroll?.salaryRecord) return;

  const salary = await Salary.findById(payroll.salaryRecord);
  if (!salary) return;

  const settings = await resolvePayslipSettings();
  const template = {
    id: salary.templateId,
    name: salary.templateName,
    accentStyle: 'classic',
  };

  const mergedSettings = mergePayslipSettings(salary.payslipSnapshot, settings);
  const payslipHtml = generatePayslipHtml({
    salary,
    employee,
    settings: mergedSettings,
    template,
  });

  const attachments = [];
  let emailHtml = payslipHtml;

  if (mergedSettings.logoData) {
    const logoMatch = mergedSettings.logoData.match(/^data:(image\/\w+);base64,(.+)$/);
    if (logoMatch) {
      const mimeType = logoMatch[1];
      const extension = mimeType.split('/')[1] || 'png';
      attachments.push({
        filename: `company_logo.${extension}`,
        content: Buffer.from(logoMatch[2], 'base64'),
        cid: 'company_logo',
      });
      emailHtml = emailHtml.replace(mergedSettings.logoData, 'cid:company_logo');
    }
  }

  if (mergedSettings.signatureData) {
    const sigMatch = mergedSettings.signatureData.match(/^data:(image\/\w+);base64,(.+)$/);
    if (sigMatch) {
      const mimeType = sigMatch[1];
      const extension = mimeType.split('/')[1] || 'png';
      attachments.push({
        filename: `authorized_signature.${extension}`,
        content: Buffer.from(sigMatch[2], 'base64'),
        cid: 'authorized_signature',
      });
      emailHtml = emailHtml.replace(mergedSettings.signatureData, 'cid:authorized_signature');
    }
  }

  await sendEmail(
    employee.email,
    `Payslip - ${salary.salaryMonth}/${salary.salaryYear}`,
    emailHtml,
    attachments
  );

  salary.payslipStatus = 'generated';
  salary.generatedAt = new Date();
  salary.generatedBy = processedBy;
  salary.emailedAt = new Date();
  await salary.save();
};

export const processPayrollForEmployee = async (req, res) => {
  try {
    const { employeeId } = req.params;
    const month = Number(req.body.month);
    const year = Number(req.body.year);

    if (!mongoose.Types.ObjectId.isValid(employeeId)) {
      return res.status(400).json({ message: 'Invalid employee ID' });
    }

    if (!month || !year) {
      return res.status(400).json({ message: 'Month and year are required' });
    }

    if (!hasPayrollMonthStarted(month, year)) {
      return res
        .status(400)
        .json({ message: 'Payroll cannot be processed before the selected month starts' });
    }

    if (!isPayrollMonthClosed(month, year) && req.body.confirmEarlyProcessing !== true) {
      return res.status(400).json({
        message: 'Confirm early payroll processing for the selected month',
      });
    }

    const employee = await Employee.findById(employeeId);
    if (!employee) {
      return res.status(404).json({ message: 'Employee not found' });
    }

    const existingPayroll = await Payroll.findOne({
      employee: employee._id,
      month,
      year,
    });

    if (existingPayroll?.status === 'paid') {
      return res.status(409).json({
        message: 'Payroll is locked because status is paid for the selected month',
      });
    }

    const payroll = await upsertPayroll({
      employee,
      month,
      year,
      fullDays: req.body.fullDays,
      halfDays: req.body.halfDays,
      paidLeaves: req.body.paidLeaves,
      unpaidDays: req.body.unpaidDays,
      overtimeHours: req.body.overtimeHours,
      penalties: req.body.penalties,
      loanAmount: req.body.loanAmount,
      extraAmount: req.body.extraAmount,
      netPay: req.body.netPay,
      status: req.body.status || 'unpaid',
      processedBy: req.user?._id,
    });

    if (payroll?.status === 'paid') {
      await emailPaidPayrollPayslip({
        payroll,
        employee,
        processedBy: req.user?._id,
      });
    }

    return res.status(200).json({ message: 'Payroll processed successfully', payroll });
  } catch (error) {
    return res.status(500).json({ message: 'Error processing payroll', error: error.message });
  }
};

export const processPayrollForAll = async (req, res) => {
  try {
    const month = Number(req.body.month);
    const year = Number(req.body.year);
    const status = req.body.status || 'unpaid';

    if (!month || !year) {
      return res.status(400).json({ message: 'Month and year are required' });
    }

    if (!isPayrollMonthClosed(month, year)) {
      return res.status(400).json({
        message: 'Payroll can only be processed after the selected month has ended',
      });
    }

    const employees = await Employee.find({ employmentStatus: { $nin: ['relieved', 'deleting'] } });

    const payrolls = [];
    const skipped = [];
    for (const employee of employees) {
      const existingPayroll = await Payroll.findOne({
        employee: employee._id,
        month: Number(month),
        year: Number(year),
      });

      if (existingPayroll) {
        skipped.push({ employee: employee._id, payrollId: existingPayroll._id });
        continue;
      }

      const payroll = await upsertPayroll({
        employee,
        month,
        year,
        status,
        processedBy: req.user?._id,
      });

      if (payroll?.status === 'paid') {
        await emailPaidPayrollPayslip({
          payroll,
          employee,
          processedBy: req.user?._id,
        });
      }
      payrolls.push(payroll);
    }

    return res.status(200).json({
      message: 'Payroll processed for all employees',
      payrolls,
      skipped,
    });
  } catch (error) {
    return res.status(500).json({ message: 'Error processing payroll', error: error.message });
  }
};

export const getPayrolls = async (req, res) => {
  try {
    const {
      month,
      year,
      startMonth,
      startYear,
      endMonth,
      endYear,
      status,
      page,
      limit,
      all,
      employeeIds,
    } = req.query;
    const activeIds = await Employee.find({
      employmentStatus: { $nin: ['relieved', 'deleting'] },
    }).distinct('_id');
    const query = { employee: { $in: activeIds } };
    if (status) query.status = status;

    if (employeeIds) {
      const ids = employeeIds.split(',').filter(Boolean);
      query.employee = {
        $in: ids.filter((id) => activeIds.some((activeId) => String(activeId) === id)),
      };
    }

    if (month && year) {
      query.month = Number(month);
      query.year = Number(year);
    } else if (startMonth && startYear && endMonth && endYear) {
      const sY = Number(startYear);
      const sM = Number(startMonth);
      const eY = Number(endYear);
      const eM = Number(endMonth);

      if (sY === eY) {
        query.year = sY;
        query.month = { $gte: sM, $lte: eM };
      } else {
        query.$or = [
          { year: { $gt: sY, $lt: eY } },
          { year: sY, month: { $gte: sM } },
          { year: eY, month: { $lte: eM } },
        ];
      }
    }

    const isExport = all === 'true' || limit === 'all';

    let dbQuery = Payroll.find(query)
      .populate('employee', 'name email employeeCode department designation')
      .sort({ year: -1, month: -1, createdAt: -1 });

    let total = 0;
    let payrolls = [];

    if (isExport) {
      payrolls = await dbQuery;
      total = payrolls.length;
    } else {
      const pageNum = Number(page || 1);
      const limitNum = Number(limit || 10);
      const skipNum = (pageNum - 1) * limitNum;

      [payrolls, total] = await Promise.all([
        dbQuery.skip(skipNum).limit(limitNum),
        Payroll.countDocuments(query),
      ]);
    }

    return res.status(200).json({
      message: 'Payrolls fetched successfully',
      payrolls,
      pagination: isExport
        ? null
        : {
            currentPage: Number(page || 1),
            totalPages: Math.ceil(total / Number(limit || 10)),
            totalPayrolls: total,
            limit: Number(limit || 10),
          },
    });
  } catch (error) {
    return res.status(500).json({ message: 'Error fetching payrolls', error: error.message });
  }
};

export const getPayrollPreview = async (req, res) => {
  try {
    const { month, year } = req.query;
    const employees = await Employee.find({ employmentStatus: { $nin: ['relieved', 'deleting'] } });
    const payrollSettings = await resolvePayrollSettings();

    const previewPayrolls = await Promise.all(
      employees.map(async (employee) => {
        const payrollValues = await computePayroll({
          employee,
          month: Number(month),
          year: Number(year),
          overtimeHours: undefined,
          penalties: undefined,
          loanAmount: undefined,
          extraAmount: undefined,
          payrollSettings,
        });

        return {
          employee: employee._id,
          employeeName: employee.name,
          employeeEmail: employee.email,
          month: Number(month),
          year: Number(year),
          fullDays: payrollValues.fullDays,
          halfDays: payrollValues.halfDays,
          paidLeaves: payrollValues.paidLeaves,
          unpaidDays: payrollValues.unpaidDays,
          overtimeHours: payrollValues.overtimeHours,
          overtimeAmount: payrollValues.overtimeAmount,
          penalties: payrollValues.penalties,
          professionalTax: payrollValues.professionalTax,
          loanAmount: payrollValues.loanAmount,
          extraAmount: payrollValues.extraAmount,
          leaveEncashmentAmount: payrollValues.leaveEncashmentAmount,
          baseSalary: payrollValues.baseSalary,
          dailyWage: payrollValues.dailyWage,
          totalSalary: payrollValues.totalSalary,
          status: 'unpaid',
          computedLoanAmount: payrollValues.loanAmount,
          computedNetPay: payrollValues.totalSalary,
          isPreview: true,
        };
      })
    );

    return res.status(200).json({
      message: 'Payroll preview fetched successfully',
      payrolls: previewPayrolls,
    });
  } catch (error) {
    return res
      .status(500)
      .json({ message: 'Error fetching payroll preview', error: error.message });
  }
};

export const getPayrollByEmployee = async (req, res) => {
  try {
    const { employeeId } = req.params;
    const { month, year } = req.query;

    if (req.user.role === 'employee' && req.user._id !== employeeId) {
      return res.status(403).json({ message: 'You can only access your own payroll records' });
    }

    const query = { employee: employeeId };
    if (month) query.month = Number(month);
    if (year) query.year = Number(year);

    const payrolls = await Payroll.find(query)
      .populate('employee', 'name email jobRole')
      .sort({ year: -1, month: -1, createdAt: -1 });

    return res.status(200).json({ message: 'Payroll records fetched successfully', payrolls });
  } catch (error) {
    return res
      .status(500)
      .json({ message: 'Error fetching payroll records', error: error.message });
  }
};

export const getPayrollHistory = async (req, res) => {
  try {
    const { payrollId, employeeId } = req.query;
    const query = {};

    if (payrollId) query.payroll = payrollId;

    if (employeeId) {
      const payrolls = await Payroll.find({ employee: employeeId }).select('_id');
      query.payroll = { $in: payrolls.map((payroll) => payroll._id) };
    }

    const history = await PayrollHistory.find(query)
      .populate('payroll', 'employeeName month year totalSalary status')
      .sort({ processedDate: -1, createdAt: -1 });

    return res.status(200).json({ message: 'Payroll history fetched successfully', history });
  } catch (error) {
    return res
      .status(500)
      .json({ message: 'Error fetching payroll history', error: error.message });
  }
};

export const getPayrollPayslipHtml = async (req, res) => {
  try {
    const { payrollId } = req.params;

    if (!mongoose.Types.ObjectId.isValid(payrollId)) {
      return res.status(400).json({ message: 'Invalid payroll ID' });
    }

    const payroll = await Payroll.findById(payrollId);
    if (!payroll || !payroll.salaryRecord) {
      return res.status(404).json({ message: 'Payroll record not found' });
    }

    const salary = await Salary.findById(payroll.salaryRecord);
    if (!salary) {
      return res.status(404).json({ message: 'Salary record not found' });
    }

    const employee = await Employee.findById(payroll.employee);
    if (!employee) {
      return res.status(404).json({ message: 'Employee not found' });
    }

    const settings = await resolvePayslipSettings();
    const template = pickTemplate(settings);

    salary.payslipStatus = 'generated';
    salary.generatedAt = new Date();
    salary.generatedBy = req.user?._id;
    await salary.save();

    const payslipHtml = generatePayslipHtml({
      salary,
      employee,
      settings: mergePayslipSettings(salary.payslipSnapshot, settings),
      template,
      payroll,
      format: req.query.format === 'full' ? 'full' : 'compact',
    });

    return res.status(200).json({ message: 'Payslip generated successfully', payslipHtml });
  } catch (error) {
    return res.status(500).json({ message: 'Error generating payslip', error: error.message });
  }
};

export const previewPayrollPayslipHtml = async (req, res) => {
  try {
    const { employeeId } = req.params;
    const month = Number(req.body.month);
    const year = Number(req.body.year);
    if (
      !mongoose.Types.ObjectId.isValid(employeeId) ||
      !Number.isInteger(month) ||
      month < 1 ||
      month > 12 ||
      !Number.isInteger(year)
    ) {
      return res.status(400).json({ message: 'Valid employee, month, and year are required' });
    }
    if (!hasPayrollMonthStarted(month, year)) {
      return res
        .status(400)
        .json({ message: 'Payslip cannot be previewed before the selected month starts' });
    }
    if (req.body.confirmPreview !== true) {
      return res.status(400).json({ message: 'Confirm unprocessed payslip preview' });
    }

    const employee = await Employee.findById(employeeId);
    if (!employee) return res.status(404).json({ message: 'Employee not found' });
    const existingPayroll = await Payroll.findOne({ employee: employeeId, month, year });
    if (existingPayroll) {
      return res
        .status(409)
        .json({ message: 'Payroll has already been processed; use its saved payslip' });
    }

    const payrollValues = await computePayroll({
      employee,
      month,
      year,
      fullDays: req.body.fullDays,
      halfDays: req.body.halfDays,
      paidLeaves: req.body.paidLeaves,
      unpaidDays: req.body.unpaidDays,
      overtimeHours: req.body.overtimeHours,
      penalties: req.body.penalties,
      loanAmount: req.body.loanAmount,
      extraAmount: req.body.extraAmount,
      netPay: req.body.netPay,
      payrollSettings: await resolvePayrollSettings(),
    });
    const settings = await resolvePayslipSettings();
    const amounts = calculatePayrollAmounts(payrollValues);
    const salary = {
      employeeName: employee.name,
      salaryMonth: month,
      salaryYear: year,
      totalSalary: payrollValues.totalSalary,
      payrollBreakdown: {
        workedDaysPay: amounts.workedDaysPay,
        paidLeavePay: amounts.paidLeavePay,
        overtimePay: payrollValues.overtimeAmount,
        extraPay: payrollValues.extraAmount,
        leaveEncashmentPay: payrollValues.leaveEncashmentAmount,
        penalties: payrollValues.penalties,
        loanAmount: payrollValues.loanAmount,
        professionalTax: payrollValues.professionalTax,
        netPayAdjustment: payrollValues.totalSalary - amounts.netPay,
      },
    };
    const payslipHtml = generatePayslipHtml({
      salary,
      employee,
      settings,
      template: pickTemplate(settings),
      payroll: { ...payrollValues, month, year, status: 'unpaid' },
      format: req.body.format === 'full' ? 'full' : 'compact',
      isPreview: true,
    });
    return res.status(200).json({ message: 'Payslip preview generated', payslipHtml });
  } catch (error) {
    return res
      .status(500)
      .json({ message: 'Error generating payslip preview', error: error.message });
  }
};
