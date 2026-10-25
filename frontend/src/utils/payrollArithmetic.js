import { payrollAmounts, payrollMoney, payrollOvertimeRate } from '../../../backend/src/utils/payrollCalculation.js';

export { payrollAmounts, payrollMoney, payrollOvertimeRate };

export const payrollFormValues = row => ({
  ...Object.fromEntries(
    [
      'fullDays',
      'halfDays',
      'paidLeaves',
      'unpaidDays',
      'overtimeHours',
      'penalties',
      'loanAmount',
      'extraAmount',
    ].map(field => [field, Number(row[field] || 0)])
  ),
  netPay: Math.abs(payrollAmounts(row).netPayAdjustment) >= 0.005 ? row.totalSalary : '',
  status: row.status || 'unpaid',
});

export const editPayrollForm = (form, field, value, row) => {
  const next = { ...form, [field]: value };
  if (row.workingDays != null) {
    if (field === 'unpaidDays')
      next.fullDays =
        Number(row.workingDays) -
        Number(next.halfDays || 0) -
        Number(next.paidLeaves || 0) -
        Number(value || 0);
    else if (['fullDays', 'halfDays', 'paidLeaves'].includes(field))
      next.unpaidDays = Math.max(
        0,
        Number(row.workingDays) -
          Number(next.fullDays || 0) -
          Number(next.halfDays || 0) -
          Number(next.paidLeaves || 0)
      );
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
      'unpaidDays',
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
    overtimeAmount: payrollMoney(Number(form.overtimeHours || 0) * overtimeRate),
  };
  const amounts = payrollAmounts(draft);
  draft.totalSalary =
    form.netPay === '' || form.netPay == null
      ? amounts.calculatedNetPay
      : payrollMoney(form.netPay);
  return payrollAmounts(draft);
};
