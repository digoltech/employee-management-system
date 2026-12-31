import Leave from '../models/leaveSchema.js';
import Attendance from '../models/attendanceSchema.js';
import PayrollLeaveUse from '../models/payrollLeaveUseSchema.js';
import { getEmployeeHolidayDateSet } from '../services/holidayPayrollService.js';
import {
  calculateRollingLeaveBalance,
  LEAVE_POLICY_TYPES,
  STANDARD_LEAVE_CATEGORIES,
  STANDARD_LEAVE_POLICY_CONFIG,
} from './leavePolicyRules.js';
import {
  getIstDayKey,
  getIstDayOfWeek,
  toIstDate,
  getIstMonthRange,
  getIstDayStartFromParts,
} from './timezoneUtils.js';

export const getLeavePeriodRange = (period, referenceDate = new Date()) => {
  const ist = toIstDate(referenceDate);
  const year = ist.getUTCFullYear();
  const month = ist.getUTCMonth() + 1;

  if (period === 'yearly') {
    return {
      start: getIstDayStartFromParts(year, 1, 1),
      end: getIstMonthRange(12, year).end,
    };
  }

  return getIstMonthRange(month, year);
};

const getPreviousPeriodReferenceDate = (period, referenceDate = new Date()) => {
  const ist = toIstDate(referenceDate);
  return period === 'yearly'
    ? getIstDayStartFromParts(ist.getUTCFullYear() - 1, 1, 1)
    : getIstDayStartFromParts(ist.getUTCFullYear(), ist.getUTCMonth(), 1);
};

export const getInclusiveDayCount = (startDate, endDate) => {
  const start = new Date(startDate);
  const end = new Date(endDate);

  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || start > end) {
    return 0;
  }

  const normalizedStart = new Date(start);
  normalizedStart.setHours(0, 0, 0, 0);
  const normalizedEnd = new Date(end);
  normalizedEnd.setHours(0, 0, 0, 0);

  return Math.floor((normalizedEnd - normalizedStart) / (1000 * 60 * 60 * 24)) + 1;
};

const buildPayrollDaySets = async (employeeId, startDate, endDate) => {
  const attendanceRecords = await Attendance.find({
    employee: employeeId,
    date: { $gte: startDate, $lte: endDate },
  }).select('date checkInTime generatedForLeave');

  const attendanceDays = new Set(
    attendanceRecords
      .filter((record) => record.checkInTime && !record.generatedForLeave)
      .map((record) => getIstDayKey(new Date(record.date)))
  );

  // Holiday dates come from the new template/credit collections via the
  // payroll service. Although the function's only documented caller
  // (countPayrollLeaveDaysInRange) operates on a single payroll month at a
  // time, leave ranges can occasionally cross a month boundary - in that
  // case we enumerate every month covered by [startDate, endDate] and union
  // their holiday sets so the IST month boundaries are respected.
  const startIst = toIstDate(startDate);
  const endIst = toIstDate(endDate);
  const holidayDays = new Set();

  let cursorYear = startIst.getUTCFullYear();
  let cursorMonth = startIst.getUTCMonth() + 1;
  const endYear = endIst.getUTCFullYear();
  const endMonth = endIst.getUTCMonth() + 1;

  while (cursorYear < endYear || (cursorYear === endYear && cursorMonth <= endMonth)) {
    const { all } = await getEmployeeHolidayDateSet({
      employeeId,
      month: cursorMonth,
      year: cursorYear,
    });
    all.forEach((dateKey) => holidayDays.add(dateKey));

    cursorMonth += 1;
    if (cursorMonth > 12) {
      cursorMonth = 1;
      cursorYear += 1;
    }
  }

  return { attendanceDays, holidayDays };
};

export const getPayrollLeaveDateKeys = async ({ employeeId, leaves, startDate, endDate }) => {
  if (!employeeId || !Array.isArray(leaves) || !startDate || !endDate) {
    return [];
  }

  const { attendanceDays, holidayDays } = await buildPayrollDaySets(employeeId, startDate, endDate);
  const dates = new Set();

  leaves.forEach((leave) => {
    const leaveStart = new Date(leave.startDate);
    const leaveEnd = new Date(leave.endDate);
    const rangeStart = leaveStart < startDate ? startDate : leaveStart;
    const rangeEnd = leaveEnd > endDate ? endDate : leaveEnd;

    const current = new Date(rangeStart);
    while (current <= rangeEnd) {
      const dateKey = getIstDayKey(current);
      if (
        getIstDayOfWeek(current) !== 0 &&
        !attendanceDays.has(dateKey) &&
        !holidayDays.has(dateKey)
      ) {
        dates.add(dateKey);
      }
      current.setUTCDate(current.getUTCDate() + 1);
    }
  });

  return [...dates].sort();
};

export const countPayrollLeaveDaysInRange = async (options) =>
  (await getPayrollLeaveDateKeys(options)).length;

export const getPayrollLeaveDaysForRange = async ({ employeeId, startDate, endDate }) => {
  return countPayrollLeaveDaysInRange({
    employeeId,
    leaves: [{ startDate, endDate }],
    startDate,
    endDate,
  });
};

export const getTemplateUsedDays = async ({
  employeeId,
  templateId,
  periodStart,
  periodEnd,
  excludeLeaveId,
}) => {
  const approvedLeaves = await Leave.find({
    ...(excludeLeaveId ? { _id: { $ne: excludeLeaveId } } : {}),
    employee: employeeId,
    status: 'approved',
    startDate: { $lte: periodEnd },
    endDate: { $gte: periodStart },
    $or: [{ template: templateId }, { 'additionalTemplates.template': templateId }],
  }).select(
    'startDate endDate quotaDaysUsed paidDays isTemplateBased template additionalTemplates'
  );

  const rangeStartKey = getIstDayKey(periodStart);
  const rangeEndKey = getIstDayKey(periodEnd);
  const usedDays = await Promise.all(
    approvedLeaves.map(async (leave) => {
      let allocatedDays =
        leave.template && String(leave.template) === String(templateId)
          ? Number(leave.quotaDaysUsed || 0)
          : 0;
      if (Array.isArray(leave.additionalTemplates)) {
        const matching = leave.additionalTemplates.find(
          (item) => item.template && String(item.template) === String(templateId)
        );
        allocatedDays += Number(matching?.quotaDaysUsed || 0);
      }

      const keys = await getPayrollLeaveDateKeys({
        employeeId,
        leaves: [leave],
        startDate: leave.startDate,
        endDate: leave.endDate,
      });
      if (
        allocatedDays <= 0 &&
        leave.isTemplateBased &&
        String(leave.template) === String(templateId)
      )
        allocatedDays = keys.length;

      let remainingAllocation = Math.min(allocatedDays, keys.length);
      let usedInRange = 0;
      for (const dateKey of keys) {
        const portion = Math.min(1, remainingAllocation);
        if (portion > 0 && dateKey >= rangeStartKey && dateKey <= rangeEndKey)
          usedInRange += portion;
        remainingAllocation -= portion;
        if (remainingAllocation <= 0) break;
      }
      return usedInRange;
    })
  );

  const payrollUses = await PayrollLeaveUse.find({
    employee: employeeId,
    template: templateId,
    usedAt: { $gte: periodStart, $lte: periodEnd },
  })
    .select('days')
    .lean();
  return (
    usedDays.reduce((sum, value) => sum + Number(value || 0), 0) +
    payrollUses.reduce((sum, use) => sum + Number(use.days || 0), 0)
  );
};

const getTemplateUsageByMonth = async ({
  employeeId,
  templateId,
  effectiveDate,
  referenceDate,
  excludeLeaveId,
}) => {
  const end = getLeavePeriodRange('monthly', referenceDate).end;
  const leaves = await Leave.find({
    ...(excludeLeaveId ? { _id: { $ne: excludeLeaveId } } : {}),
    employee: employeeId,
    status: 'approved',
    startDate: { $lte: end },
    endDate: { $gte: effectiveDate },
    $or: [{ template: templateId }, { 'additionalTemplates.template': templateId }],
  })
    .select('startDate endDate quotaDaysUsed isTemplateBased template additionalTemplates')
    .lean();
  const usageByMonth = new Map();
  const addUsage = (dateKey, days) => {
    const key = dateKey.slice(0, 7);
    usageByMonth.set(key, (usageByMonth.get(key) || 0) + days);
  };

  for (const leave of leaves) {
    const keys = await getPayrollLeaveDateKeys({
      employeeId,
      leaves: [leave],
      startDate: leave.startDate < effectiveDate ? effectiveDate : leave.startDate,
      endDate: leave.endDate > end ? end : leave.endDate,
    });
    let days =
      leave.template && String(leave.template) === String(templateId)
        ? Number(leave.quotaDaysUsed || 0)
        : 0;
    const additional = Array.isArray(leave.additionalTemplates)
      ? leave.additionalTemplates.find((item) => String(item.template) === String(templateId))
      : null;
    days += Number(additional?.quotaDaysUsed || 0);
    if (days <= 0 && leave.isTemplateBased && String(leave.template) === String(templateId))
      days = keys.length;

    let remainingDays = Math.min(days, keys.length);
    for (const dateKey of keys) {
      const portion = Math.min(1, remainingDays);
      if (portion > 0) addUsage(dateKey, portion);
      remainingDays -= portion;
      if (remainingDays <= 0) break;
    }
  }

  const payrollUses = await PayrollLeaveUse.find({
    employee: employeeId,
    template: templateId,
    usedAt: { $gte: effectiveDate, $lte: end },
  })
    .select('days usedAt')
    .lean();
  for (const use of payrollUses) {
    const key = getIstDayKey(use.usedAt).slice(0, 7);
    usageByMonth.set(key, (usageByMonth.get(key) || 0) + Number(use.days || 0));
  }

  return usageByMonth;
};

const getLegacyCategoryUsedDays = async ({
  employeeId,
  categories,
  periodStart,
  periodEnd,
  excludeLeaveId,
}) => {
  const leaves = await Leave.find({
    ...(excludeLeaveId ? { _id: { $ne: excludeLeaveId } } : {}),
    employee: employeeId,
    status: 'approved',
    template: null,
    leaveCategory: { $in: categories },
    startDate: { $lte: periodEnd },
    endDate: { $gte: periodStart },
  })
    .select('startDate endDate')
    .lean();

  return Promise.all(
    leaves.map((leave) =>
      getPayrollLeaveDaysForRange({
        employeeId,
        startDate: leave.startDate < periodStart ? periodStart : leave.startDate,
        endDate: leave.endDate > periodEnd ? periodEnd : leave.endDate,
      })
    )
  ).then((days) => days.reduce((sum, count) => sum + count, 0));
};

export const getTemplateBalance = async ({
  employeeId,
  template,
  referenceDate = new Date(),
  excludeLeaveId,
}) => {
  if (!template) {
    return {
      total: 0,
      used: 0,
      remaining: 0,
      periodStart: null,
      periodEnd: null,
      baseAllocation: 0,
      carryForwardDays: 0,
      encashmentDays: 0,
      previousPeriodRemaining: 0,
      effectiveDate: null,
    };
  }

  const allocationPeriod = template.autoAllocationPeriod || 'monthly';
  const carryForwardPeriod = template.carryForwardPeriod || allocationPeriod;
  const carryForwardCount = Number(template.carryForwardCount || 0);
  const baseAllocation = Number(template.autoAllocationCount || 0);
  const effectiveDate = new Date(template.effectiveDate || template.createdAt || referenceDate);
  if (Number.isNaN(effectiveDate.getTime())) {
    effectiveDate.setTime(new Date(referenceDate).getTime());
  }

  const reference = new Date(referenceDate);
  if (Number.isNaN(reference.getTime())) {
    reference.setTime(Date.now());
  }

  if (reference < effectiveDate) {
    return {
      total: 0,
      used: 0,
      remaining: 0,
      periodStart: null,
      periodEnd: null,
      baseAllocation,
      carryForwardDays: 0,
      encashmentDays: 0,
      previousPeriodRemaining: 0,
      effectiveDate,
    };
  }

  const policyType = template.policyType || LEAVE_POLICY_TYPES.CUSTOM;
  if (policyType === LEAVE_POLICY_TYPES.PAID) {
    const { start: rawPeriodStart, end: periodEnd } = getLeavePeriodRange('monthly', reference);
    const periodStart = rawPeriodStart < effectiveDate ? effectiveDate : rawPeriodStart;
    const usageByMonth = await getTemplateUsageByMonth({
      employeeId,
      templateId: template._id,
      effectiveDate,
      referenceDate: reference,
      excludeLeaveId,
    });
    return {
      ...calculateRollingLeaveBalance({
        effectiveDate,
        referenceDate: reference,
        usageByMonth,
        monthlyAllocation: STANDARD_LEAVE_POLICY_CONFIG[policyType].autoAllocationCount,
        validityMonths: 3,
        maxBalance: 3,
      }),
      periodStart,
      periodEnd,
      encashmentDays: 0,
      previousPeriodRemaining: 0,
      effectiveDate,
    };
  }

  if ([LEAVE_POLICY_TYPES.CASUAL, LEAVE_POLICY_TYPES.MEDICAL_EMERGENCY].includes(policyType)) {
    const { start: rawPeriodStart, end: periodEnd } = getLeavePeriodRange('yearly', reference);
    const periodStart = rawPeriodStart < effectiveDate ? effectiveDate : rawPeriodStart;
    const policy = STANDARD_LEAVE_POLICY_CONFIG[policyType];
    const templateUsed = await getTemplateUsedDays({
      employeeId,
      templateId: template._id,
      periodStart,
      periodEnd,
      excludeLeaveId,
    });
    const legacyUsed = await getLegacyCategoryUsedDays({
      employeeId,
      categories: STANDARD_LEAVE_CATEGORIES[policyType],
      periodStart,
      periodEnd,
      excludeLeaveId,
    });
    const used = templateUsed + legacyUsed;
    const total = policy.autoAllocationCount;
    return {
      total,
      used,
      remaining: Math.max(0, total - used),
      periodStart,
      periodEnd,
      baseAllocation: total,
      carryForwardDays: 0,
      encashmentDays: 0,
      previousPeriodRemaining: 0,
      effectiveDate,
    };
  }

  const { start: rawPeriodStart, end: periodEnd } = getLeavePeriodRange(
    allocationPeriod,
    reference
  );
  const periodStart = rawPeriodStart < effectiveDate ? effectiveDate : rawPeriodStart;
  const previousReferenceDate = getPreviousPeriodReferenceDate(carryForwardPeriod, reference);
  const { start: previousPeriodStart, end: previousPeriodEnd } = getLeavePeriodRange(
    carryForwardPeriod,
    previousReferenceDate
  );
  const normalizedPreviousPeriodStart =
    previousPeriodStart < effectiveDate ? effectiveDate : previousPeriodStart;

  const used = await getTemplateUsedDays({
    employeeId,
    templateId: template._id,
    periodStart,
    periodEnd,
    excludeLeaveId,
  });

  const previousPeriodUsed =
    normalizedPreviousPeriodStart <= previousPeriodEnd
      ? await getTemplateUsedDays({
          employeeId,
          templateId: template._id,
          periodStart: normalizedPreviousPeriodStart,
          periodEnd: previousPeriodEnd,
        })
      : 0;

  const previousPeriodRemaining = Math.max(0, baseAllocation - previousPeriodUsed);
  const carryForwardDays = Math.min(previousPeriodRemaining, carryForwardCount);
  const encashmentDays = template.encashmentAllowed
    ? Math.max(previousPeriodRemaining - carryForwardDays, 0)
    : 0;
  const total = baseAllocation + carryForwardDays;

  return {
    total,
    used,
    remaining: Math.max(0, total - used),
    periodStart,
    periodEnd,
    baseAllocation,
    carryForwardDays,
    encashmentDays,
    previousPeriodRemaining,
    effectiveDate,
  };
};
