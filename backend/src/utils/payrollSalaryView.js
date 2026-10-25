import Payroll from '../models/payrollSchema.js';
import { calculatePayrollAmounts, payrollMoney } from './payrollCalculation.js';

const plain = (value) => (value?.toObject ? value.toObject() : value);
const matchingPayroll = (salary, payrolls) =>
  payrolls.find(
    (payroll) => payroll.month === salary.salaryMonth && payroll.year === salary.salaryYear
  ) || payrolls[0];

export const payrollForSalary = async (salary) => {
  const rows = await Payroll.find({
    employee: salary.employee,
    $or: [
      { salaryRecord: salary._id },
      ...(salary.salaryMonth && salary.salaryYear
        ? [{ month: salary.salaryMonth, year: salary.salaryYear }]
        : []),
    ],
  })
    .sort({ year: -1, month: -1 })
    .lean();
  return matchingPayroll(salary, rows) || null;
};

// Old salary copies may predate the saved payroll. Project the authoritative
// payroll ledger into responses without rewriting historical salary records.
export const salaryPayrollView = (salary, payroll) => {
  const row = plain(salary);
  if (!payroll) return row;
  const amounts = calculatePayrollAmounts(payroll);
  return {
    ...row,
    baseSalary: amounts.workedDaysPay,
    contractBaseSalary: payroll.baseSalary,
    salaryMonth: payroll.month,
    salaryYear: payroll.year,
    totalSalary: payrollMoney(payroll.totalSalary),
    bonuses: payrollMoney(
      amounts.paidLeavePay +
        payrollMoney(payroll.overtimeAmount) +
        payrollMoney(payroll.extraAmount) +
        payrollMoney(payroll.leaveEncashmentAmount)
    ),
    deductions: amounts.deductions,
    payrollBreakdown: {
      workedDaysPay: amounts.workedDaysPay,
      paidLeavePay: amounts.paidLeavePay,
      overtimePay: payrollMoney(payroll.overtimeAmount),
      extraPay: payrollMoney(payroll.extraAmount),
      leaveEncashmentPay: payrollMoney(payroll.leaveEncashmentAmount),
      penalties: payrollMoney(payroll.penalties),
      loanAmount: payrollMoney(payroll.loanAmount),
      professionalTax: payrollMoney(payroll.professionalTax),
      netPayAdjustment: payrollMoney(payroll.totalSalary - amounts.netPay),
    },
  };
};

export const payrollSalaryViews = async (salaries) => {
  if (!salaries.length) return [];
  const payrolls = await Payroll.find({
    salaryRecord: { $in: salaries.map((salary) => salary._id) },
  })
    .sort({ year: -1, month: -1 })
    .lean();
  const bySalary = new Map();
  for (const payroll of payrolls) {
    const key = String(payroll.salaryRecord);
    if (!bySalary.has(key)) bySalary.set(key, []);
    bySalary.get(key).push(payroll);
  }
  return salaries.map((salary) =>
    salaryPayrollView(salary, matchingPayroll(salary, bySalary.get(String(salary._id)) || []))
  );
};
