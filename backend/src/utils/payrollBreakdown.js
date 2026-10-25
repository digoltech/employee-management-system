import {
  calculatePayrollAmounts,
  calculateLatePenalty,
  payrollMoney as money,
} from './payrollCalculation.js';
import { getIstDayKey, getIstDayOfWeek, getIstMonthRange, toIstDate } from './timezoneUtils.js';

const sum = (items, key) => items.reduce((total, item) => total + Number(item[key] || 0), 0);
const dated = (date, reason, quantity, rate, sourceId, extra = {}) => ({
  date: date ? getIstDayKey(date) : null,
  reason,
  quantity,
  rate,
  amount: money(quantity * rate),
  sourceId: sourceId ? String(sourceId) : null,
  ...extra,
});

// Share the schedule with calculation and never recover more than the principal.
export const loanContribution = (record, month, year) => {
  const date = record.transactionDate ? toIstDate(record.transactionDate) : null;
  if (!date) return { amount: 0, completed: false };
  const target = year * 12 + month - 1;
  const start = date.getUTCFullYear() * 12 + date.getUTCMonth();
  if (record.type === 'advance')
    return { amount: target === start ? Number(record.amount || 0) : 0, completed: target > start };
  if (record.type !== 'loan' || target < start) return { amount: 0, completed: false };
  const installment = Number(record.monthlyInstallment || 0);
  const months =
    Number(record.tenureMonths || 0) ||
    (record.amount && installment ? Math.ceil(record.amount / installment) : 0);
  if (months && target > start + months - 1) return { amount: 0, completed: true };
  const principal = money(record.amount);
  const scheduled =
    record.installmentType === 'monthly'
      ? installment
      : record.installmentType === 'tenure' && record.tenureMonths
        ? Number(record.amount || 0) / record.tenureMonths
        : 0;
  const installmentAmount = money(scheduled);
  const remaining = money(principal - installmentAmount * (target - start));
  const amount =
    record.installmentType === 'tenure' && months && target === start + months - 1
      ? Math.max(0, remaining)
      : Math.min(installmentAmount, Math.max(0, remaining));
  return { amount, completed: false };
};

const definitions = {
  fullDays: ['Full days', 'days'],
  halfDays: ['Half days', 'days'],
  paidLeaves: ['Paid leave', 'days'],
  unpaidDays: ['Unpaid days / lost earnings', 'days'],
  overtime: ['Overtime', 'hours'],
  penalties: ['Late check-in penalties', 'currency'],
  loanAmount: ['Loan / advance repayments', 'currency'],
  extraAmount: ['Extras', 'currency'],
  leaveEncashmentAmount: ['Leave encashment', 'currency'],
  professionalTax: ['Professional tax', 'currency'],
  workedDaysPay: ['Worked days pay', 'currency'],
  grossPay: ['Gross earnings', 'currency'],
  deductions: ['Total deductions', 'currency'],
  totalSalary: ['Net pay', 'currency'],
  netPayAdjustment: ['Net pay adjustment', 'currency'],
  baseSalary: ['Contract base salary', 'currency'],
  dailyWage: ['Daily wage', 'currency'],
};

const targets = (values) => {
  const amounts = calculatePayrollAmounts(values);
  const daily = Number(values.dailyWage || 0);
  return {
    ...Object.fromEntries(
      Object.keys(definitions).map((key) => [
        key,
        [Number(values[key] || 0), Number(values[key] || 0)],
      ])
    ),
    fullDays: [Number(values.fullDays || 0), Number(values.fullDays || 0) * daily],
    halfDays: [Number(values.halfDays || 0), Number(values.halfDays || 0) * daily * 0.5],
    paidLeaves: [Number(values.paidLeaves || 0), amounts.paidLeavePay],
    unpaidDays: [Number(values.unpaidDays || 0), Number(values.unpaidDays || 0) * daily],
    overtime: [Number(values.overtimeHours || 0), Number(values.overtimeAmount || 0)],
    workedDaysPay: [amounts.workedDaysPay, amounts.workedDaysPay],
    grossPay: [amounts.grossPay, amounts.grossPay],
    deductions: [amounts.deductions, amounts.deductions],
    netPayAdjustment: [
      money(Number(values.totalSalary || 0) - amounts.netPay),
      money(Number(values.totalSalary || 0) - amounts.netPay),
    ],
  };
};

// Extend older immutable snapshots in memory only; preserve all saved evidence.
export const withPayrollAdjustment = (breakdown, values) => {
  if (!values || breakdown.components.netPayAdjustment) return breakdown;
  const amount = money(Number(values.totalSalary || 0) - calculatePayrollAmounts(values).netPay);
  return {
    ...breakdown,
    components: {
      ...breakdown.components,
      netPayAdjustment: {
        label: 'Net pay adjustment',
        unit: 'currency',
        total: amount,
        amountTotal: amount,
        evidenceAmount: amount,
        difference: 0,
        quantityDifference: 0,
        items: amount
          ? [
              {
                date: null,
                period: `${breakdown.year}-${String(breakdown.month).padStart(2, '0')}`,
                reason: 'Saved net pay minus saved earnings and deductions',
                quantity: 1,
                rate: null,
                amount,
              },
            ]
          : [],
      },
    },
  };
};

export const reconcileBreakdown = (breakdown, values, source = 'calculated') => {
  const result = structuredClone(breakdown);
  result.source = source;
  const totals = targets(values);
  if (source === 'historical') {
    const amounts = calculatePayrollAmounts(values);
    const monthly = (reason, amount) => ({
      date: null,
      period: `${result.year}-${String(result.month).padStart(2, '0')}`,
      reason: `${reason} — saved payroll component`,
      quantity: 1,
      rate: null,
      amount: money(amount),
    });
    result.components.grossPay.items = [
      monthly('Worked days pay', amounts.workedDaysPay),
      monthly('Paid leave pay', amounts.paidLeavePay),
      monthly('Overtime', values.overtimeAmount),
      monthly('Extras', values.extraAmount),
      monthly('Leave encashment', values.leaveEncashmentAmount),
    ];
    result.components.deductions.items = [
      monthly('Late check-in penalties', values.penalties),
      monthly('Loan / advance repayments', values.loanAmount),
      monthly('Professional tax', values.professionalTax),
    ];
    result.components.totalSalary.items = [
      ...result.components.grossPay.items,
      ...result.components.deductions.items.map((item) => ({ ...item, amount: -item.amount })),
    ];
  }
  for (const [key, component] of Object.entries(result.components)) {
    component.items = component.items.filter((item) => item.kind !== 'reconciliation');
    const [quantity, amount] = totals[key];
    component.total = component.unit === 'currency' ? money(amount) : quantity;
    component.amountTotal = money(amount);
    component.evidenceAmount = money(sum(component.items, 'amount'));
    component.difference = money(component.amountTotal - component.evidenceAmount);
    component.quantityDifference =
      component.unit === 'currency' ? 0 : money(quantity - sum(component.items, 'quantity'));
    if (component.difference || component.quantityDifference) {
      component.items.push({
        date: null,
        period: `${result.year}-${String(result.month).padStart(2, '0')}`,
        kind: 'reconciliation',
        reason:
          source === 'historical'
            ? 'Difference from saved payroll — original dated detail is unavailable'
            : Math.abs(component.difference) <= 0.02 && !component.quantityDifference
              ? 'Payroll rounding adjustment'
              : 'Manual or unallocated payroll adjustment',
        amount: component.difference,
        quantity: component.quantityDifference,
        rate: null,
      });
    }
  }
  return result;
};

export const buildCalculationBreakdown = ({
  values,
  month,
  year,
  attendance,
  paidLeaveEntries,
  overtimeEntries,
  lateRecords,
  loans,
  extras,
  sundayEntries,
  encashmentEntries,
  holidayDays,
  attendanceRules = null,
  overrides = {},
  payrollSettings,
  requiredWorkingMinutes,
  bufferMinutes,
}) => {
  const daily = Number(values.dailyWage || 0);
  const period = `${year}-${String(month).padStart(2, '0')}`;
  const items = Object.fromEntries(Object.keys(definitions).map((key) => [key, []]));
  const covered = new Set();
  for (const record of attendance) {
    if (getIstDayOfWeek(record.date) === 0) continue;
    const key =
      record.resolvedStatus === 'full-day'
        ? 'fullDays'
        : record.resolvedStatus === 'half-day'
          ? 'halfDays'
          : record.resolvedStatus === 'leave' && !record.leaveId
            ? 'paidLeaves'
            : null;
    if (!key) continue;
    const rate = key === 'halfDays' ? daily * 0.5 : daily;
    items[key].push(
      dated(
        record.date,
        record.manualPayrollStatus
          ? `Manual attendance: ${record.resolvedStatus}`
          : key === 'halfDays'
            ? 'Saved half-day attendance; half of the daily wage is earned'
            : key === 'paidLeaves'
              ? 'Manual paid leave'
              : 'Full-day attendance',
        1,
        rate,
        record._id,
        {
          workedMinutes: record.totalWorkingTime || 0,
          lostEarnings: key === 'halfDays' ? money(daily * 0.5) : 0,
          attendanceStatus: record.resolvedStatus,
          savedHalfDay: record.halfDay,
          savedLateCheckIn: record.lateCheckIn,
          manualPayrollStatus: record.manualPayrollStatus,
        }
      )
    );
    covered.add(getIstDayKey(record.date));
  }
  const { start, end } = getIstMonthRange(month, year);
  for (const { leave, days, ...allocation } of paidLeaveEntries) {
    if (days)
      items.paidLeaves.push(
        dated(
          leave.startDate,
          leave.reason || leave.templateName || 'Approved paid leave',
          days,
          daily,
          leave._id,
          {
            endDate: getIstDayKey(leave.endDate),
            reference: leave.leaveCategory || leave.leaveMode,
            ...allocation,
          }
        )
      );
    if (Array.isArray(allocation.eligibleDateKeys)) {
      allocation.eligibleDateKeys.forEach((date) => covered.add(date));
      const unpaid = Math.max(0, Number(allocation.eligibleDaysInMonth || 0) - days);
      if (unpaid)
        items.unpaidDays.push({
          date: null,
          period,
          reason: `Unpaid portion of approved leave: ${leave.reason || 'approved leave'}`,
          quantity: unpaid,
          rate: daily,
          amount: money(unpaid * daily),
          sourceId: String(leave._id),
          ...allocation,
          leaveStartDate: getIstDayKey(leave.startDate),
          leaveEndDate: getIstDayKey(leave.endDate),
        });
      continue;
    }
    if (!days) continue;
    // A paid-day allocation is not necessarily recorded per date. Never invent it.
    if (leave.isPaidLeave && days >= 1) {
      const cursor = new Date(Math.max(new Date(leave.startDate), start));
      while (cursor <= end && cursor <= new Date(leave.endDate)) {
        covered.add(getIstDayKey(cursor));
        cursor.setUTCDate(cursor.getUTCDate() + 1);
      }
    }
  }
  for (let cursor = new Date(start); cursor <= end; cursor.setUTCDate(cursor.getUTCDate() + 1)) {
    const date = getIstDayKey(cursor);
    if (getIstDayOfWeek(cursor) === 0 || holidayDays.has(date) || covered.has(date)) continue;
    const record = attendance.find((entry) => getIstDayKey(entry.date) === date);
    const reason =
      cursor > new Date()
        ? 'Not yet elapsed — remaining working day in this payroll month'
        : record?.manualPayrollStatus === 'absent'
          ? 'Manually marked absent'
          : record?.checkOutTime
            ? 'Absent after early checkout'
            : record?.checkInTime
              ? 'Checkout pending / no credited attendance'
              : 'No credited attendance / unpaid day';
    items.unpaidDays.push(dated(cursor, reason, 1, daily, record?._id));
  }
  items.overtime = overtimeEntries.map((entry) =>
    dated(
      entry.date,
      'Eligible overtime after required hours and buffer',
      entry.minutes / 60,
      entry.rate,
      entry.sourceId,
      {
        workedMinutes: entry.workedMinutes,
        requiredMinutes: requiredWorkingMinutes,
        bufferMinutes,
        overtimeMinutes: entry.minutes,
      }
    )
  );
  const penalties = payrollSettings?.penalties || {};
  const penaltySummary = calculateLatePenalty({
    lateCount: lateRecords.length,
    dailyWage: daily,
    penalties,
  });
  const { allowed, rate: penaltyRate, grouped, blockSize } = penaltySummary;
  items.penalties = lateRecords.map((record, index) => {
    const completesBlock = (index + 1) % blockSize === 0;
    const chargeable = grouped ? completesBlock : index >= allowed;
    const reason =
      penalties.enabled === false
        ? 'Late check-in — penalties disabled'
        : grouped
          ? `Late check-in — group ${Math.floor(index / blockSize) + 1}, ${(index % blockSize) + 1}/${blockSize}${completesBlock ? ' — completed group deduction' : ' — awaiting completed group'}`
          : index < allowed
            ? `Late check-in — within ${allowed} allowed occurrences`
            : penaltyRate === 0
              ? 'Late check-in — no monetary penalty rate configured'
              : 'Late check-in — chargeable occurrence';
    return dated(
      record.date,
      reason,
      1,
      penalties.enabled === false || !chargeable ? 0 : penaltyRate,
      record._id,
      {
        lateByMinutes: record.lateByMinutes,
        scheduledCheckIn: record.predefinedCheckInTime,
        actualCheckIn: record.actualCheckInTime,
        allowanceApplied: !chargeable,
      }
    );
  });
  items.loanAmount = loans.flatMap((record) => {
    const { amount } = loanContribution(record, month, year);
    return amount
      ? [
          dated(
            record.transactionDate,
            record.comment ||
              (record.type === 'advance' ? 'Advance recovery' : 'Monthly loan installment'),
            1,
            amount,
            record._id,
            {
              period,
              reference: record.reference,
              originalAmount: record.amount,
              installmentType: record.installmentType,
            }
          ),
        ]
      : [];
  });
  items.extraAmount = extras.map((record) =>
    dated(
      record.transactionDate,
      record.comment || record.reference || 'Extra allowance',
      1,
      record.amount,
      record._id,
      { reference: record.reference }
    )
  );
  if (payrollSettings?.extras?.defaultExtra)
    items.extraAmount.push({
      date: null,
      period,
      reason: 'Configured monthly extra',
      quantity: 1,
      rate: payrollSettings.extras.defaultExtra,
      amount: money(payrollSettings.extras.defaultExtra),
    });
  items.extraAmount.push(
    ...sundayEntries.map((entry) => ({
      date: entry.dateKey,
      reason: `Sunday compensation (${entry.statusLabel})`,
      quantity: 1,
      rate: entry.amount,
      amount: money(entry.amount),
    }))
  );
  items.leaveEncashmentAmount = encashmentEntries.map((entry) => ({
    date: null,
    period,
    reason: entry.remark || entry.comment || 'Monthly leave encashment',
    quantity: entry.breakdown?.encashmentDays || 1,
    rate: daily,
    amount: money(entry.amount),
    reference: entry.breakdown?.templateName,
    allocationPeriodStart: entry.breakdown?.allocationPeriodStart,
    allocationPeriodEnd: entry.breakdown?.allocationPeriodEnd,
    carryForwardDays: entry.breakdown?.carryForwardDays,
  }));
  const monthly = (reason, amount) => ({
    date: null,
    period,
    reason,
    quantity: 1,
    rate: null,
    amount: money(amount),
  });
  items.professionalTax = [
    monthly('Monthly professional tax under the existing payroll rule', values.professionalTax),
  ];
  items.baseSalary = [monthly('Contract base salary used for this calculation', values.baseSalary)];
  items.dailyWage = [
    monthly(`Contract salary ÷ ${values.workingDays} payroll working days`, daily),
  ];
  items.workedDaysPay = [...items.fullDays, ...items.halfDays];
  const amounts = calculatePayrollAmounts(values);
  items.grossPay = [
    monthly('Worked days pay', amounts.workedDaysPay),
    monthly('Paid leave pay', amounts.paidLeavePay),
    monthly('Overtime', values.overtimeAmount),
    monthly('Extras', values.extraAmount),
    monthly('Leave encashment', values.leaveEncashmentAmount),
  ];
  items.deductions = [
    monthly('Late check-in penalties', values.penalties),
    monthly('Loan / advance repayments', values.loanAmount),
    monthly('Professional tax', values.professionalTax),
  ];
  items.totalSalary = [
    ...items.grossPay,
    ...items.deductions.map((item) => ({ ...item, amount: -item.amount })),
  ];
  const adjustment = money(Number(values.totalSalary || 0) - amounts.netPay);
  items.netPayAdjustment = adjustment
    ? [monthly('Manual net pay override / reconciliation', adjustment)]
    : [];
  const components = Object.fromEntries(
    Object.entries(definitions).map(([key, [label, unit]]) => [
      key,
      { label, unit, items: items[key] },
    ])
  );
  return reconcileBreakdown(
    {
      version: 1,
      generatedAt: new Date().toISOString(),
      month,
      year,
      rules: {
        requiredWorkingMinutes,
        bufferMinutes,
        dailyWage: daily,
        penalties: { ...penalties },
        penaltySummary,
        overtime: { ...payrollSettings?.overtime },
        attendance: attendanceRules,
        holidayDates: [...holidayDays].sort(),
        paidLeaveAllocation: 'proportional_by_month',
        salarySource: values.salarySource,
      },
      overrides,
      components,
    },
    values
  );
};
