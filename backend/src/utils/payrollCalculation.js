export const payrollMoney = (value) => {
  const number = Number(value || 0);
  const rounded = Math.round((Math.abs(number) + Number.EPSILON) * 100) / 100;
  return rounded === 0 ? 0 : number < 0 ? -rounded : rounded;
};

export const validatePayrollAdjustments = (adjustments) => {
  for (const [field, value] of Object.entries(adjustments)) {
    if (value == null) continue;
    if (!Number.isFinite(Number(value)) || (field !== 'netPay' && Number(value) < 0)) {
      const error = new Error(
        `${field} must be a finite ${field === 'netPay' ? 'number' : 'non-negative number'}`
      );
      error.statusCode = 400;
      throw error;
    }
  }
};

export const validatePayrollLeaveOffset = ({ days, grossPenalty, dailyWage, option }) => {
  const dayValue = payrollMoney(dailyWage);
  const maximumDays =
    dayValue > 0 ? Math.floor((payrollMoney(grossPenalty) + 0.000001) / dayValue) : 0;
  if (
    !Number.isInteger(days) ||
    days < 0 ||
    days > maximumDays ||
    (days > 0 && (!option || Number(option.maximumSelectableDays || 0) < days))
  ) {
    const error = new Error(
      'Paid-leave offset exceeds the late penalty or available leave balance. Refresh and review payroll.'
    );
    error.statusCode = 409;
    throw error;
  }
  return payrollMoney(days * dayValue);
};

export const calculateLatePenalty = ({ lateCount, dailyWage, penalties = {} }) => {
  const grouped = penalties.chargeMode === 'per_block';
  const blockSize = Math.max(1, Math.floor(Number(penalties.blockSize || 3)));
  const allowed = grouped ? 0 : Math.max(0, Number(penalties.allowedDays || 0));
  const eligible = Math.max(0, Number(lateCount || 0) - allowed);
  const units = grouped ? Math.floor(eligible / blockSize) : eligible;
  const rate = grouped
    ? Number(dailyWage || 0) * Number(penalties.blockDayFraction ?? 0.5)
    : penalties.method === 'percentage'
      ? Number(dailyWage || 0) * Number(penalties.dailyWageMultiplier || 0)
      : Number(penalties.fixedPenaltyPerDay || 0);
  const enabled = penalties.enabled !== false;
  return {
    grouped,
    blockSize,
    allowed,
    units,
    rate,
    lateCount: Number(lateCount || 0),
    pending: grouped ? eligible % blockSize : 0,
    amount: enabled ? payrollMoney(units * rate) : 0,
    enabled,
  };
};

export const calculatePayrollAmounts = ({
  fullDays = 0,
  halfDays = 0,
  paidLeaves = 0,
  dailyWage = 0,
  overtimeAmount = 0,
  extraAmount = 0,
  leaveEncashmentAmount = 0,
  penalties = 0,
  loanAmount = 0,
  professionalTax = 0,
}) => {
  const workedDaysPay = payrollMoney(
    (Number(fullDays) + Number(halfDays) * 0.5) * Number(dailyWage)
  );
  const paidLeavePay = payrollMoney(Number(paidLeaves) * Number(dailyWage));
  const grossPay = payrollMoney(
    workedDaysPay +
      paidLeavePay +
      payrollMoney(overtimeAmount) +
      payrollMoney(extraAmount) +
      payrollMoney(leaveEncashmentAmount)
  );
  const deductions = payrollMoney(
    payrollMoney(penalties) + payrollMoney(loanAmount) + payrollMoney(professionalTax)
  );

  return {
    workedDaysPay,
    paidLeavePay,
    grossPay,
    deductions,
    netPay: payrollMoney(grossPay - deductions),
  };
};

// Presentation and draft views consume the same rounded components as processing.
// A saved net value remains authoritative; differences are explicit adjustments.
export const payrollAmounts = (row = {}) => {
  const amounts = calculatePayrollAmounts(row);
  const totalSalary = payrollMoney(row.totalSalary ?? amounts.netPay);
  return {
    ...row,
    workedDaysPay: amounts.workedDaysPay,
    paidLeavePay: amounts.paidLeavePay,
    grossPay: amounts.grossPay,
    deductions: amounts.deductions,
    calculatedNetPay: amounts.netPay,
    totalSalary,
    netPayAdjustment: payrollMoney(totalSalary - amounts.netPay),
    halfDayReduction: payrollMoney(Number(row.halfDays || 0) * Number(row.dailyWage || 0) * 0.5),
    absentDayReduction: payrollMoney(Number(row.absentDays || 0) * Number(row.dailyWage || 0)),
    unpaidLeaveReduction: payrollMoney(
      Number(row.unpaidLeaveDays || 0) * Number(row.dailyWage || 0)
    ),
    shortDayReduction: payrollMoney(Number(row.shortDays || 0) * Number(row.dailyWage || 0)),
    pendingDayReduction: payrollMoney(Number(row.pendingDays || 0) * Number(row.dailyWage || 0)),
    beforeJoiningReduction: payrollMoney(
      Number(row.beforeJoiningDays || 0) * Number(row.dailyWage || 0)
    ),
  };
};

export const payrollOvertimeRate = (row, settings = {}) => {
  if (row.overtimeRate != null) return Number(row.overtimeRate);
  if (Number(row.overtimeHours) > 0)
    return Number(row.overtimeAmount || 0) / Number(row.overtimeHours);
  const rule = row.calculationBreakdown?.rules?.overtime || settings;
  const wageRate = (Number(row.dailyWage || 0) / 8) * Number(rule.dailyWageMultiplier ?? 1);
  return rule.rateBasis === 'daily_wage'
    ? wageRate
    : Number(rule.hourlyRate) > 0
      ? Number(rule.hourlyRate)
      : wageRate;
};
