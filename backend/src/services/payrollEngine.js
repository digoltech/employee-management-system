import { transactionReads } from '../utils/transactionReads.js';
import { resolveAttendanceCredit } from '../utils/attendancePolicy.js';
import { withAttendancePeriod } from './attendanceTransactionService.js';
import { buildCalculationBreakdown, loanContribution } from '../utils/payrollBreakdown.js';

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
import PayrollMonthSetting from '../models/payrollMonthSettingSchema.js';
import PayrollLeaveUse from '../models/payrollLeaveUseSchema.js';

import { getDefaultPayslipSettings } from '../utils/payslipUtils.js';
import {
  calculatePayrollAmounts,
  payrollOvertimeRate,
  calculateLatePenalty,
  payrollMoney,
  validatePayrollAdjustments,
  validatePayrollLeaveOffset,
} from '../utils/payrollCalculation.js';
import { allocatePayrollPaidLeave } from '../utils/payrollLeaveAllocation.js';
import { payrollSalarySource } from '../utils/payrollSalarySource.js';
import {
  getIstDayKey,
  getIstDayOfWeek,
  getIstDayStartFromParts,
  getStartOfIstDay,
  getIstMonthRange,
  toIstDate,
} from '../utils/timezoneUtils.js';
import { getTemplateBalance } from '../utils/leaveTemplateUtils.js';
import { getEmployeeHolidayDateSet } from '../services/holidayPayrollService.js';
import { calculateWorkingMinutes } from '../utils/attendanceTimeUtils.js';
import { classifyPayrollDays } from '../utils/payrollDayClassification.js';

export const validPayrollPeriod = (month, year) =>
  Number.isInteger(month) &&
  month >= 1 &&
  month <= 12 &&
  Number.isInteger(year) &&
  year >= 1900 &&
  year <= 9999;

const HOURS_PER_DAY = 8;
export const PAYROLL_PREVIEW_CONCURRENCY = 4;

export const mapWithConcurrency = async (items, concurrency, mapper) => {
  const results = new Array(items.length);
  let nextIndex = 0;
  const workerCount = Math.min(items.length, concurrency);

  await Promise.all(
    Array.from({ length: workerCount }, async () => {
      while (nextIndex < items.length) {
        const index = nextIndex;
        nextIndex += 1;
        results[index] = await mapper(items[index], index);
      }
    })
  );

  return results;
};

export const resolvePayslipSettings = async ({ persist = true } = {}) => {
  let settings = await PayslipSettings.findOne();
  if (!settings) {
    settings = new PayslipSettings(getDefaultPayslipSettings());
    if (persist) await settings.save();
  }
  return settings;
};

export const resolvePayrollSettings = async ({ persist = true } = {}) => {
  let settings = await PayrollSettings.findOne();
  if (!settings) {
    settings = new PayrollSettings();
    if (persist) await settings.save();
  }
  return settings;
};

export const toPlainObject = (value) => (value?.toObject ? value.toObject() : value || {});

export const mergePayslipSettings = (snapshot, settings) => ({
  ...toPlainObject(snapshot),
  ...toPlainObject(settings),
});

export const pickTemplate = (settings) => {
  return (
    settings.templates.find((template) => template.id === settings.activeTemplateId) ||
    settings.templates[0] || {
      id: 'classic-template',
      name: 'Classic Ledger',
      accentStyle: 'classic',
    }
  );
};

export const getMonthRange = (month, year) => getIstMonthRange(month, year);
export const isPayrollMonthClosed = (month, year) => {
  const { end } = getIstMonthRange(month, year);
  const now = new Date();
  return now > end;
};
export const hasPayrollMonthStarted = (month, year) =>
  new Date() >= getIstMonthRange(month, year).start;

const resolveAttendanceStatus = resolveAttendanceCredit;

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

export const toMonthIndex = (year, month) => year * 12 + (month - 1);

const getLoanAdvanceDeduction = async (employeeId, month, year, persistChanges = false) => {
  const records = await LoanAdvance.find({ employee: employeeId, status: 'active' }).lean();
  const completedIds = [];
  const total = records.reduce((sum, record) => {
    const contribution = loanContribution(record, month, year);
    if (contribution.completed) completedIds.push(record._id);
    return sum + contribution.amount;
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
    if (
      record.reference === 'Compensation' ||
      record.reference === 'Leave Encashment' ||
      record.breakdown?.kind === 'leave-encashment'
    ) {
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
  return calculateLatePenalty({
    lateCount: lateCheckInCount,
    dailyWage,
    penalties: penaltySettings,
  }).amount;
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

export const computePayroll = async ({
  employee,
  month,
  year,
  overtimeHours,
  penalties,
  loanAmount,
  extraAmount,
  netPay,
  baseSalaryOverride,
  leaveOffsetDays,
  leaveOffsetTemplate,
  payrollSettings,
  attendanceSettings,
  processedBy,
  persistSundayCompensation = false,
  includeBreakdown = false,
}) => {
  validatePayrollAdjustments({
    overtimeHours,
    penalties,
    loanAmount,
    extraAmount,
    netPay,
    baseSalaryOverride,
  });
  const { start, end } = getMonthRange(month, year);
  const [
    autoLoanAmount,
    holidayData,
    attendanceRecords,
    adminAttendanceSettings,
    salaryRecord,
    leaveTemplateAssignments,
    monthSetting,
    existingLeaveUse,
  ] = await transactionReads([
    () => getLoanAdvanceDeduction(employee._id, month, year, false),
    () => getEmployeeHolidayDateSet({ employeeId: employee._id, month, year }),
    () => Attendance.find({ employee: employee._id, date: { $gte: start, $lte: end } }).lean(),
    () =>
      attendanceSettings !== undefined
        ? Promise.resolve(attendanceSettings)
        : AdminAttendanceSettings.findOne().lean(),
    () => payrollSalarySource(employee._id, month, year),
    () => LeaveTemplateAssignment.find({ employee: employee._id }).populate('template').lean(),
    () => PayrollMonthSetting.findOne({ employee: employee._id, month, year }).lean(),
    () => PayrollLeaveUse.findOne({ employee: employee._id, month, year }).lean(),
  ]);
  const hasManualLoanAmount = loanAmount !== undefined && loanAmount !== null;
  const totalLoanAmount = hasManualLoanAmount
    ? Number(loanAmount || 0)
    : Number(autoLoanAmount || 0);
  const nonSundayDays = countWorkingDays(month, year);

  const { fixedDates, floatingDates, all: holidayDays } = holidayData;

  // Contract salary and all per-day rates use the month's non-Sunday days.
  // Holidays and approved leave affect attendance classification, not the divisor.
  const workingDays = nonSundayDays;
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
  const isOvertimeEnabled = monthSetting?.overtimeEnabled === true;

  const baseSalary = Number(
    baseSalaryOverride ?? salaryRecord?.contractBaseSalary ?? salaryRecord?.baseSalary ?? 0
  );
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

  const storedExtraAmount = await getExtraAllowanceTotal(employee._id, month, year);
  const autoExtraAmount = storedExtraAmount + sundayCompensationTotal;

  const approvedLeaves = await Leave.find({
    employee: employee._id,
    status: 'approved',
    startDate: { $lte: end },
    endDate: { $gte: start },
  }).lean();

  const paidLeaveEntries = await transactionReads(
    approvedLeaves.map(
      (leave) => () =>
        allocatePayrollPaidLeave({
          employeeId: employee._id,
          leave,
          month,
          year,
        })
    )
  );
  const daySummary = classifyPayrollDays({
    month,
    year,
    attendance: attendanceRecords,
    paidLeaveEntries,
    holidayDays,
    attendanceSettings: adminAttendanceSettings,
    employee,
  });
  const resolvedFullDays = daySummary.fullDays;
  const resolvedHalfDays = daySummary.halfDays;
  const resolvedPaidLeaves = daySummary.paidLeaves;
  if (persistSundayCompensation) {
    await getLoanAdvanceDeduction(employee._id, month, year, true);
    await syncSundayCompensationExtras({
      employeeId: employee._id,
      month,
      year,
      entries: sundayCompensationEntries,
      processedBy,
    });
    if (leaveEncashmentEntries.length)
      await syncLeaveEncashmentExtras({
        employeeId: employee._id,
        month,
        year,
        entries: leaveEncashmentEntries,
        processedBy,
      });
  }
  const overtimeRate = payrollOvertimeRate({ dailyWage }, payrollSettings?.overtime);
  const overtimeEntries = [];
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
        if (overtimeMinutes)
          overtimeEntries.push({
            date: record.date,
            minutes: overtimeMinutes,
            workedMinutes: workingMinutes,
            rate: overtimeRate,
            sourceId: record._id,
          });
        return total + overtimeMinutes;
      }, 0)
    : 0;
  const resolvedOvertimeHours = !isOvertimeEnabled
    ? 0
    : overtimeHours !== undefined && overtimeHours !== null
      ? Number(overtimeHours || 0)
      : Math.round((autoOvertimeMinutes / 60) * 100) / 100;
  const overtimeAmount = payrollMoney(resolvedOvertimeHours * overtimeRate);
  const halfDayDeduction = resolvedHalfDays * dailyWage * 0.5;
  const professionalTax = baseSalary > 12000 ? 200 : 0;
  const defaultExtra = Number(payrollSettings?.extras?.defaultExtra || 0);
  // An explicit amount replaces the automatic allowance, including when it is zero.
  const totalExtraAmount =
    extraAmount !== undefined && extraAmount !== null
      ? Number(extraAmount || 0)
      : defaultExtra + Number(autoExtraAmount || 0);
  const leaveEncashmentAmount = Number(leaveEncashmentTotal || 0);
  const leaveOffsetDayValue = payrollMoney(dailyWage);
  let requestedOffsetDays =
    leaveOffsetDays === undefined ? Number(existingLeaveUse?.days || 0) : Number(leaveOffsetDays);
  const requestedTemplate =
    leaveOffsetTemplate === undefined
      ? String(existingLeaveUse?.template || '')
      : String(leaveOffsetTemplate || '');
  const leaveOffsetOptions = [];
  if (leaveOffsetDayValue > 0 && payrollMoney(resolvedPenalties) >= leaveOffsetDayValue) {
    for (const assignment of leaveTemplateAssignments) {
      if (!assignment.template?.countAsPaidLeave) continue;
      const balance = await getTemplateBalance({
        employeeId: employee._id,
        template: assignment.template,
        referenceDate: end,
      });
      const alreadyUsedDays =
        String(existingLeaveUse?.template || '') === String(assignment.template._id)
          ? Number(existingLeaveUse.days || 0)
          : 0;
      const available = Number(balance.remaining || 0) + alreadyUsedDays;
      leaveOffsetOptions.push({
        templateId: String(assignment.template._id),
        name: assignment.template.name,
        availableDays: Number(balance.remaining || 0),
        alreadyUsedDays,
        maximumSelectableDays: available,
      });
    }
  }
  const selectedOption = leaveOffsetOptions.find(
    (option) => option.templateId === requestedTemplate
  );
  const maximumOffsetDays =
    leaveOffsetDayValue > 0
      ? Math.floor((payrollMoney(resolvedPenalties) + 0.000001) / leaveOffsetDayValue)
      : 0;
  if (leaveOffsetDays === undefined)
    requestedOffsetDays = Math.min(
      requestedOffsetDays,
      maximumOffsetDays,
      Math.floor(Number(selectedOption?.maximumSelectableDays || 0))
    );
  const leaveOffsetAmount = validatePayrollLeaveOffset({
    days: requestedOffsetDays,
    grossPenalty: resolvedPenalties,
    dailyWage,
    option: selectedOption,
  });
  const netPenalty = payrollMoney(resolvedPenalties - leaveOffsetAmount);

  const { netPay: totalSalary } = calculatePayrollAmounts({
    fullDays: resolvedFullDays,
    halfDays: resolvedHalfDays,
    paidLeaves: resolvedPaidLeaves,
    dailyWage,
    overtimeAmount,
    extraAmount: totalExtraAmount,
    leaveEncashmentAmount,
    penalties: netPenalty,
    loanAmount: totalLoanAmount,
    professionalTax,
  });
  const resolvedTotalSalary = netPay === undefined ? totalSalary : payrollMoney(netPay);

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

  const values = {
    workingDays,
    fullDays: resolvedFullDays,
    halfDays: resolvedHalfDays,
    paidLeaves: resolvedPaidLeaves,
    absentDays: daySummary.absentDays,
    unpaidLeaveDays: daySummary.unpaidLeaveDays,
    shortDays: daySummary.shortDays,
    pendingDays: daySummary.pendingDays,
    beforeJoiningDays: daySummary.beforeJoiningDays,
    checkoutPendingDays: daySummary.checkoutPendingDays,
    overtimeEnabled: isOvertimeEnabled,
    grossLatePenalty: payrollMoney(resolvedPenalties),
    leaveOffsetDays: requestedOffsetDays,
    leaveOffsetAmount,
    leaveOffsetTemplate: requestedOffsetDays ? requestedTemplate : null,
    leaveOffsetOptions,
    baseSalary,
    salarySource:
      baseSalaryOverride !== undefined
        ? { manualContractSalary: true }
        : { salaryId: salaryRecord?._id, effectiveFrom: salaryRecord?.effectiveFrom || null },
    dailyWage,
    overtimeHours: resolvedOvertimeHours,
    overtimeRate,
    overtimeAmount,
    penalties: netPenalty,
    extraAmount: payrollMoney(totalExtraAmount),
    leaveEncashmentAmount: payrollMoney(leaveEncashmentAmount),
    halfDayDeduction,
    professionalTax,
    totalSalary: resolvedTotalSalary,
    loanAmount: payrollMoney(totalLoanAmount),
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
  if (includeBreakdown) {
    const [lateRecords, loans, extraRecords] = await transactionReads([
      () =>
        LateCheckIn.find({
          employee: employee._id,
          date: { $gte: start, $lte: end },
          lateByMinutes: { $gt: 0 },
        })
          .sort({ date: 1, _id: 1 })
          .lean(),
      () => LoanAdvance.find({ employee: employee._id, status: 'active' }).lean(),
      () =>
        ExtraAllowance.find({
          employee: employee._id,
          status: 'active',
          transactionDate: { $gte: start, $lte: end },
        }).lean(),
    ]);
    values.calculationBreakdown = buildCalculationBreakdown({
      values,
      month,
      year,
      attendance: attendanceRecords.map((record) => ({
        ...record,
        resolvedStatus: resolveAttendanceStatus(record, adminAttendanceSettings),
      })),
      paidLeaveEntries,
      classifiedDays: daySummary.days,
      overtimeEntries,
      lateRecords,
      loans,
      extras: extraRecords.filter(
        (record) =>
          record.reference !== 'Compensation' &&
          record.reference !== 'Leave Encashment' &&
          record.breakdown?.kind !== 'leave-encashment'
      ),
      sundayEntries: sundayCompensationEntries,
      encashmentEntries: leaveEncashmentEntries,
      holidayDays,
      attendanceRules: adminAttendanceSettings,
      overrides: Object.fromEntries(
        Object.entries({
          overtimeHours,
          penalties,
          loanAmount,
          extraAmount,
          netPay,
        }).filter(([, value]) => value !== undefined)
      ),
      payrollSettings: toPlainObject(payrollSettings),
      requiredWorkingMinutes,
      bufferMinutes: totalBufferMinutes,
    });
  }
  return values;
};

const upsertPayrollInTransaction = async ({
  employee,
  month,
  year,
  overtimeHours,
  penalties,
  loanAmount,
  extraAmount,
  netPay,
  baseSalaryOverride,
  leaveOffsetDays,
  leaveOffsetTemplate,
  status = 'unpaid',
  payrollSettings: providedPayrollSettings,
  attendanceSettings,
  payslipSettings: providedPayslipSettings,
  processedBy,
}) => {
  if (!validPayrollPeriod(month, year) || !['paid', 'unpaid'].includes(status)) {
    const error = new Error('A valid payroll month, year and payment status are required');
    error.statusCode = 400;
    throw error;
  }
  if (await Payroll.exists({ employee: employee._id, month, year, status: 'paid' })) {
    const error = new Error('Paid payroll is locked for the selected month');
    error.statusCode = 409;
    throw error;
  }
  const priorLeaveUse = await PayrollLeaveUse.findOne({
    employee: employee._id,
    month,
    year,
  }).lean();
  const quotaTemplates = [
    ...new Set([leaveOffsetTemplate, priorLeaveUse?.template].filter(Boolean).map(String)),
  ].sort();
  for (const template of quotaTemplates) {
    await LeaveTemplateAssignment.updateOne(
      { employee: employee._id, template },
      { $inc: { quotaRevision: 1 } }
    );
  }
  const payrollSettings = providedPayrollSettings || (await resolvePayrollSettings());
  const payrollValues = await computePayroll({
    employee,
    month,
    year,
    overtimeHours,
    penalties,
    loanAmount,
    extraAmount,
    netPay,
    baseSalaryOverride,
    leaveOffsetDays,
    leaveOffsetTemplate,
    payrollSettings,
    attendanceSettings,
    processedBy,
    persistSundayCompensation: true,
    includeBreakdown: true,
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

  const settings = providedPayslipSettings || (await resolvePayslipSettings());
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
      absentDays: payrollValues.absentDays,
      unpaidLeaveDays: payrollValues.unpaidLeaveDays,
      shortDays: payrollValues.shortDays,
      pendingDays: payrollValues.pendingDays,
      beforeJoiningDays: payrollValues.beforeJoiningDays,
      checkoutPendingDays: payrollValues.checkoutPendingDays,
      overtimeEnabled: payrollValues.overtimeEnabled,
      grossLatePenalty: payrollValues.grossLatePenalty,
      leaveOffsetDays: payrollValues.leaveOffsetDays,
      leaveOffsetAmount: payrollValues.leaveOffsetAmount,
      leaveOffsetTemplate: payrollValues.leaveOffsetTemplate,
      overtimeHours: Number(payrollValues.overtimeHours || 0),
      overtimeRate: payrollValues.overtimeRate,
      overtimeAmount: payrollValues.overtimeAmount,
      penalties: Number(payrollValues.penalties || 0),
      professionalTax: Number(payrollValues.professionalTax || 0),
      loanAmount: Number(payrollValues.loanAmount || 0),
      extraAmount: Number(payrollValues.extraAmount || 0),
      leaveEncashmentAmount: Number(payrollValues.leaveEncashmentAmount || 0),
      baseSalary: payrollValues.baseSalary,
      salarySource: payrollValues.salarySource,
      dailyWage: payrollValues.dailyWage,
      totalSalary: payrollValues.totalSalary,
      status,
      salaryRecord: salary._id,
      processedAt: new Date(),
      processedBy,
      holidayBreakdown: payrollValues.holidayBreakdown,
      calculationBreakdown: payrollValues.calculationBreakdown,
    },
    { new: true, upsert: true }
  );

  if (payrollValues.leaveOffsetDays > 0) {
    await PayrollLeaveUse.findOneAndUpdate(
      { employee: employee._id, month, year },
      {
        employee: employee._id,
        month,
        year,
        payroll: payroll._id,
        template: payrollValues.leaveOffsetTemplate,
        days: payrollValues.leaveOffsetDays,
        amount: payrollValues.leaveOffsetAmount,
        usedAt: getIstMonthRange(month, year).end,
      },
      { upsert: true, new: true, runValidators: true }
    );
  } else {
    await PayrollLeaveUse.deleteOne({ employee: employee._id, month, year });
  }
  await Payroll.updateOne({ _id: payroll._id }, { $unset: { unpaidDays: 1 } });
  payroll.unpaidDays = undefined;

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
      payrollValues.leaveOffsetDays > 0
        ? `${payrollValues.leaveOffsetDays} paid-leave day(s) offset late penalties by ₹${payrollValues.leaveOffsetAmount.toFixed(2)}.`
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
      leaveOffset: {
        days: payrollValues.leaveOffsetDays,
        amount: payrollValues.leaveOffsetAmount,
        template: payrollValues.leaveOffsetTemplate,
      },
      overtimeEnabled: payrollValues.overtimeEnabled,
    },
  });

  return payroll;
};

export const upsertPayroll = (options) =>
  withAttendancePeriod(
    { employee: options.employee._id, month: Number(options.month), year: Number(options.year) },
    () => upsertPayrollInTransaction(options),
    { payrollWrite: true }
  );

// Compatibility for the old salary-with-deductions action: use the canonical
// payroll engine rather than a second calculator with fixed check-in rules.
export const createPayrollFromSalaryRequest = async ({
  employee,
  month,
  year,
  baseSalary,
  bonus = 0,
  processedBy,
  confirmEarlyProcessing = false,
}) => {
  const reject = (message, statusCode = 400) => {
    const error = new Error(message);
    error.statusCode = statusCode;
    throw error;
  };
  if (!validPayrollPeriod(month, year) || !hasPayrollMonthStarted(month, year))
    reject('Select a valid payroll month that has started');
  if (!isPayrollMonthClosed(month, year) && !confirmEarlyProcessing)
    reject('Confirm early payroll processing for the selected month');
  if (await Payroll.exists({ employee: employee._id, month, year }))
    reject(
      'Payroll already exists for this month. Use Payroll Management to review and recalculate it.',
      409
    );
  const settings = await resolvePayrollSettings({ persist: false });
  const values = await computePayroll({
    employee,
    month,
    year,
    baseSalaryOverride: baseSalary,
    payrollSettings: settings,
  });
  return upsertPayroll({
    employee,
    month,
    year,
    baseSalaryOverride: baseSalary,
    processedBy,
    extraAmount: bonus ? payrollMoney(values.extraAmount + bonus) : undefined,
  });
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
    // Saved automatic totals are not manual overrides. In particular, carrying
    // forward a saved zero here prevents new late charges and installments.
    ...existingPayroll?.calculationBreakdown?.overrides,
    status: existingPayroll?.status || 'unpaid',
    processedBy,
    persistSundayCompensation,
  });
};
