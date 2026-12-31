import {
  calculatePayrollAmounts,
  calculateLatePenalty,
  payrollMoney as money,
} from './payrollCalculation.js';
import { getIstDayKey, toIstDate } from './timezoneUtils.js';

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

export const attendanceTimingEvidence = (record) => {
  if (!record || record.generatedForLeave || !record.checkInTime) return null;
  const sessions = record.recessSessions?.length
    ? record.recessSessions
    : record.recessStartTime
      ? [{ startTime: record.recessStartTime, endTime: record.recessEndTime }]
      : [];
  return {
    checkInTime: record.checkInTime,
    checkOutTime: record.checkOutTime || null,
    totalRecessDuration: Number(record.totalRecessDuration || 0),
    totalWorkingTime: record.checkOutTime ? Number(record.totalWorkingTime || 0) : null,
    recessSessions: sessions.map((session) => ({
      startTime: session.startTime || null,
      endTime: session.endTime || null,
    })),
  };
};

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
  absentDays: ['Absent days', 'days'],
  unpaidLeaveDays: ['Approved unpaid leave', 'days'],
  shortDays: ['Short days', 'days'],
  pendingDays: ['Upcoming or pending days', 'days'],
  beforeJoiningDays: ['Before joining', 'days'],
  checkoutPendingDays: ['Checkout pending · full-day pay', 'days'],
  leaveOffsetAmount: ['Paid-leave offset', 'currency'],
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
    absentDays: [Number(values.absentDays || 0), Number(values.absentDays || 0) * daily],
    unpaidLeaveDays: [
      Number(values.unpaidLeaveDays || 0),
      Number(values.unpaidLeaveDays || 0) * daily,
    ],
    shortDays: [Number(values.shortDays || 0), Number(values.shortDays || 0) * daily],
    pendingDays: [Number(values.pendingDays || 0), 0],
    beforeJoiningDays: [
      Number(values.beforeJoiningDays || 0),
      Number(values.beforeJoiningDays || 0) * daily,
    ],
    checkoutPendingDays: [
      Number(values.checkoutPendingDays || 0),
      Number(values.checkoutPendingDays || 0) * daily,
    ],
    leaveOffsetAmount: [
      Number(values.leaveOffsetAmount || 0),
      Number(values.leaveOffsetAmount || 0),
    ],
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
    // Older paid snapshots can still contain the former unpaidDays component.
    // Keep their saved totals instead of recalculating or discarding that evidence.
    const [quantity, amount] = totals[key] || [
      Number(component.total || 0),
      Number(component.amountTotal || 0),
    ];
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

export const classifyLegacyPayrollBreakdown = (breakdown, saved) => {
  const components = breakdown.components;
  const legacy = components.unpaidDays;
  const items = legacy?.items || [];
  const processedDay = saved.processedAt ? getIstDayKey(saved.processedAt) : null;
  const known = { absentDays: [], unpaidLeaveDays: [], shortDays: [] };
  const unclassified = [];
  for (const item of items) {
    const reason = String(item.reason || '');
    if (reason.startsWith('Unpaid portion of approved leave:')) known.unpaidLeaveDays.push(item);
    else if (
      reason === 'Manually marked absent' ||
      (reason === 'No credited attendance / unpaid day' && processedDay && item.date < processedDay)
    )
      known.absentDays.push(item);
    else if (reason === 'Absent after early checkout') known.shortDays.push(item);
    else unclassified.push(item);
  }
  const sumItems = (list, field) => list.reduce((sum, item) => sum + Number(item[field] || 0), 0);
  const componentFor = (label, list) => ({
    label,
    unit: 'days',
    total: sumItems(list, 'quantity'),
    amountTotal: money(sumItems(list, 'amount')),
    evidenceAmount: money(sumItems(list, 'amount')),
    difference: 0,
    quantityDifference: 0,
    items: list,
  });
  for (const [key, label] of [
    ['absentDays', 'Absent days'],
    ['unpaidLeaveDays', 'Approved unpaid leave'],
    ['shortDays', 'Short days'],
  ])
    components[key] = componentFor(label, known[key]);
  const knownQuantity = Object.values(known).reduce(
    (sum, list) => sum + sumItems(list, 'quantity'),
    0
  );
  const knownAmount = Object.values(known).reduce((sum, list) => sum + sumItems(list, 'amount'), 0);
  const total = Number(saved.unpaidDays ?? legacy?.total ?? 0);
  const amountTotal = money(
    Number(legacy?.amountTotal ?? total * Number(saved.dailyWage || 0)) - knownAmount
  );
  const quantity = Math.max(0, total - knownQuantity);
  const evidenceAmount = money(sumItems(unclassified, 'amount'));
  components.legacyUnclassifiedDays = {
    label: 'Historical unclassified days',
    unit: 'days',
    total: quantity,
    amountTotal,
    evidenceAmount,
    difference: money(amountTotal - evidenceAmount),
    quantityDifference: money(quantity - sumItems(unclassified, 'quantity')),
    items: unclassified.length
      ? unclassified
      : quantity
        ? [
            {
              date: null,
              period: `${saved.year}-${String(saved.month).padStart(2, '0')}`,
              reason: 'Older payroll did not save reliable dated evidence',
              quantity,
              rate: saved.dailyWage,
              amount: amountTotal,
            },
          ]
        : [],
  };
  delete components.unpaidDays;
  return breakdown;
};

export const buildCalculationBreakdown = ({
  values,
  month,
  year,
  attendance,
  classifiedDays = [],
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
  const recordsByDate = new Map(attendance.map((record) => [getIstDayKey(record.date), record]));
  const keyForKind = {
    'full-day': 'fullDays',
    'half-day': 'halfDays',
    'paid-leave': 'paidLeaves',
    'unpaid-leave': 'unpaidLeaveDays',
    'short-day': 'shortDays',
    absent: 'absentDays',
    pending: 'pendingDays',
    'before-joining': 'beforeJoiningDays',
  };
  for (const day of classifiedDays) {
    const key = keyForKind[day.kind];
    const record = recordsByDate.get(day.date);
    const quantity =
      key === 'paidLeaves' ? day.paidFraction : key === 'unpaidLeaveDays' ? day.unpaidFraction : 1;
    const rate =
      key === 'halfDays'
        ? daily * 0.5
        : ['fullDays', 'paidLeaves'].includes(key)
          ? daily
          : key === 'pendingDays'
            ? 0
            : daily;
    const reason = day.checkoutPending
      ? 'Checkout pending · full-day pay'
      : day.manual
        ? `Admin attendance correction: ${day.kind}`
        : day.kind === 'absent'
          ? 'No check-in after the workday ended'
          : day.kind === 'pending'
            ? 'Workday has not ended'
            : day.kind === 'before-joining'
              ? 'Before employee joining date'
              : day.kind === 'short-day'
                ? 'Checked in; hours below half-day threshold'
                : day.kind === 'unpaid-leave'
                  ? 'Approved unpaid leave'
                  : day.kind === 'paid-leave'
                    ? 'Approved paid leave'
                    : day.kind;
    const attendanceEvidence = attendanceTimingEvidence(record);
    items[key].push(
      dated(day.date, reason, quantity, rate, day.sourceId, {
        attendanceRevision: Number(record?.revision || 0),
        correctedViaPayroll: Boolean(record?.correctedViaPayroll),
        workedMinutes: record?.totalWorkingTime,
        lostEarnings: key === 'halfDays' ? money(daily * 0.5) : undefined,
        attendanceEvidence,
      })
    );
    if (day.paidFraction > 0 && key !== 'paidLeaves')
      items.paidLeaves.push(
        dated(day.date, 'Paid portion of approved leave', day.paidFraction, daily, day.sourceId)
      );
    if (day.unpaidFraction > 0 && key !== 'unpaidLeaveDays')
      items.unpaidLeaveDays.push(
        dated(day.date, 'Unpaid portion of approved leave', day.unpaidFraction, daily, day.sourceId)
      );
    if (day.checkoutPending)
      items.checkoutPendingDays.push(
        dated(day.date, 'Checkout pending · full-day pay', 1, daily, day.sourceId, {
          attendanceEvidence,
        })
      );
  }
  if (values.leaveOffsetAmount)
    items.leaveOffsetAmount.push({
      date: null,
      period,
      reason: `${values.leaveOffsetDays} paid-leave day(s) used against late check-in penalty`,
      quantity: values.leaveOffsetDays,
      rate: daily,
      amount: values.leaveOffsetAmount,
      sourceId: values.leaveOffsetTemplate,
    });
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
  if (values.leaveOffsetAmount)
    items.penalties.push({
      date: null,
      period,
      reason: 'Paid-leave days applied to late check-in penalty',
      quantity: values.leaveOffsetDays,
      rate: daily,
      amount: -values.leaveOffsetAmount,
      sourceId: values.leaveOffsetTemplate,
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
