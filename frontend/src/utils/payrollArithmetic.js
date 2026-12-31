import {
  payrollAmounts,
  payrollMoney,
  payrollOvertimeRate,
} from '../../../backend/src/utils/payrollCalculation.js';

export { payrollAmounts, payrollMoney, payrollOvertimeRate };

export const payrollFormValues = row => ({
  ...Object.fromEntries(
    [
      'fullDays',
      'halfDays',
      'paidLeaves',
      'overtimeHours',
      'penalties',
      'loanAmount',
      'extraAmount',
    ].map(field => [field, Number(row[field] || 0)])
  ),
  penalties: Number(row.penalties || 0) + Number(row.leaveOffsetAmount || 0),
  leaveOffsetDays: Number(row.leaveOffsetDays || 0),
  leaveOffsetTemplate: row.leaveOffsetTemplate || '',
  netPay: Math.abs(payrollAmounts(row).netPayAdjustment) >= 0.005 ? row.totalSalary : '',
  status: row.status || 'unpaid',
});

export const editPayrollForm = (form, field, value, row) => {
  const next = { ...form, [field]: value };
  if (field === 'penalties' && row?.dailyWage) {
    const dayValue = payrollMoney(row.dailyWage);
    const maximumDays = dayValue > 0 ? Math.floor(Number(value || 0) / dayValue) : 0;
    next.leaveOffsetDays = Math.min(Number(form.leaveOffsetDays || 0), maximumDays);
  }
  return next;
};

export const payrollDraft = (row, form, settings) => {
  const overtimeRate = payrollOvertimeRate(row, settings);
  const numeric = Object.fromEntries(
    [
      'fullDays',
      'halfDays',
      'paidLeaves',
      'overtimeHours',
      'penalties',
      'loanAmount',
      'extraAmount',
    ].map(field => [field, Number(form[field] ?? row[field] ?? 0)])
  );
  const draft = {
    ...row,
    ...form,
    ...numeric,
    overtimeRate,
    overtimeAmount:
      row.status === 'paid'
        ? Number(row.overtimeAmount || 0)
        : row.overtimeEnabled
          ? payrollMoney(Number(form.overtimeHours || 0) * overtimeRate)
          : 0,
    overtimeHours:
      row.status === 'paid'
        ? Number(row.overtimeHours || 0)
        : row.overtimeEnabled
          ? Number(form.overtimeHours || 0)
          : 0,
    grossLatePenalty: Number(
      form.penalties ?? Number(row.penalties || 0) + Number(row.leaveOffsetAmount || 0)
    ),
    leaveOffsetDays: Number(form.leaveOffsetDays || 0),
    leaveOffsetTemplate: form.leaveOffsetTemplate || '',
  };
  draft.leaveOffsetAmount = payrollMoney(draft.leaveOffsetDays * payrollMoney(row.dailyWage || 0));
  draft.penalties = payrollMoney(Math.max(0, draft.grossLatePenalty - draft.leaveOffsetAmount));
  const amounts = payrollAmounts(draft);
  draft.totalSalary =
    form.netPay === '' || form.netPay == null
      ? amounts.calculatedNetPay
      : payrollMoney(form.netPay);
  return payrollAmounts(draft);
};
