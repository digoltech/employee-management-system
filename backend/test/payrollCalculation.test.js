import test from 'node:test';
import assert from 'node:assert/strict';
import { calculatePayrollAmounts, calculateLatePenalty } from '../src/utils/payrollCalculation.js';
import { generatePayslipHtml, getDefaultPayslipSettings } from '../src/utils/payslipUtils.js';
import { loanContribution } from '../src/utils/payrollBreakdown.js';
import { getLeavePeriodRange } from '../src/utils/leaveTemplateUtils.js';

test('unpaid days and half days are reflected once in earned pay', () => {
  const amounts = calculatePayrollAmounts({
    fullDays: 9,
    halfDays: 5,
    paidLeaves: 0,
    dailyWage: 12000 / 26,
    overtimeAmount: 598.85,
    extraAmount: 461.54,
    penalties: 0,
    loanAmount: 0,
    professionalTax: 0,
  });

  assert.equal(amounts.workedDaysPay.toFixed(2), '5307.69');
  assert.equal(amounts.grossPay.toFixed(2), '6368.08');
  assert.equal(amounts.deductions, 0);
  assert.equal(amounts.netPay.toFixed(2), '6368.08');
});

test('payslip uses payroll components and omits removed extras', () => {
  const salary = {
    employeeName: 'Example',
    salaryMonth: 9,
    salaryYear: 2026,
    baseSalary: 12000,
    bonuses: 461.54,
    deductions: 5538.46,
    totalSalary: 5307.69,
    payrollBreakdown: {
      workedDaysPay: 5307.69,
      paidLeavePay: 0,
      overtimePay: 0,
      extraPay: 0,
      leaveEncashmentPay: 0,
      penalties: 0,
      loanAmount: 0,
      professionalTax: 0,
      netPayAdjustment: 0,
    },
  };
  const html = generatePayslipHtml({
    salary,
    employee: { name: 'Example', email: 'example@test.com', employeeCode: 'E1' },
    settings: getDefaultPayslipSettings(),
    template: { accentStyle: 'classic' },
  });

  assert.match(html, /Base Salary \(Worked Days\)<\/td><td>5307\.69/);
  assert.match(html, /Gross Salary<\/td><td>5307\.69/);
  assert.match(html, /Total Deductions<\/td><td>0\.00/);
  assert.match(html, /Net Salary<\/td><td class="total">5307\.69/);
  assert.doesNotMatch(html, /Bonus<\/td>|Extra Allowances<\/td>|5538\.46/);
});

test('full payslip shows saved attendance and reconciles to saved net salary', () => {
  const salary = {
    employeeName: 'Example',
    salaryMonth: 9,
    salaryYear: 2026,
    baseSalary: 12000,
    bonuses: 9999,
    deductions: 9999,
    totalSalary: 0,
  };
  const payroll = {
    workingDays: 26,
    fullDays: 9,
    halfDays: 5,
    paidLeaves: 0,
    unpaidDays: 12,
    dailyWage: 12000 / 26,
    overtimeHours: 10.38,
    overtimeAmount: 598.85,
    extraAmount: 0,
    leaveEncashmentAmount: 0,
    penalties: 50,
    loanAmount: 100,
    professionalTax: 0,
    totalSalary: 5756.54,
    status: 'unpaid',
  };
  const html = generatePayslipHtml({
    salary,
    payroll,
    format: 'full',
    employee: { name: 'Example', email: 'example@test.com', employeeCode: 'E1' },
    settings: getDefaultPayslipSettings(),
    template: { accentStyle: 'classic' },
  });

  assert.match(html, /Full Payslip for September 2026/);
  assert.match(html, /Full Days Present<\/span><strong>9<\/strong>/);
  assert.match(html, /Half Days Present<\/span><strong>5<\/strong>/);
  assert.match(html, /Paid Leaves<\/span><strong>0<\/strong>/);
  assert.match(html, /Unpaid \/ Absent Days<\/span><strong>12<\/strong>/);
  assert.match(html, /Worked Days \(9 full \+ 5 half\)<\/td><td>5307\.69/);
  assert.match(html, /Gross Salary<\/td><td>5906\.54/);
  assert.match(html, /Total Deductions<\/td><td>150\.00/);
  assert.doesNotMatch(html, /Net Pay Adjustment<\/td>/);
  assert.match(html, /Net Salary<\/td><td class="total">5756\.54/);
  assert.doesNotMatch(html, /Extra Allowances<\/td>|9999\.00/);
});

test('unprocessed payslip is clearly marked as a draft preview', () => {
  const html = generatePayslipHtml({
    salary: {
      employeeName: 'Example',
      salaryMonth: 10,
      salaryYear: 2026,
      totalSalary: 500,
      payrollBreakdown: {
        workedDaysPay: 500,
        paidLeavePay: 0,
        overtimePay: 0,
        extraPay: 0,
        leaveEncashmentPay: 0,
        penalties: 0,
        loanAmount: 0,
        professionalTax: 0,
        netPayAdjustment: 0,
      },
    },
    employee: { name: 'Example', email: 'example@test.com', employeeCode: 'E1' },
    settings: getDefaultPayslipSettings(),
    template: { accentStyle: 'classic' },
    isPreview: true,
  });

  assert.match(html, /DRAFT PREVIEW — Payroll has not been processed/);
  assert.match(html, /Net Salary<\/td><td class="total">500\.00/);
});

test('every completed group of three late check-ins deducts half a daily wage', () => {
  const penalties = {
    chargeMode: 'per_block',
    blockSize: 3,
    blockDayFraction: 0.5,
    enabled: true,
    allowedDays: 3,
    method: 'fixed',
    fixedPenaltyPerDay: 0,
  };
  for (const [lateCount, amount, pending] of [
    [0, 0, 0],
    [2, 0, 2],
    [3, 500, 0],
    [5, 500, 2],
    [6, 1000, 0],
    [8, 1000, 2],
    [9, 1500, 0],
  ]) {
    const result = calculateLatePenalty({ lateCount, dailyWage: 1000, penalties });
    assert.equal(result.amount, amount);
    assert.equal(result.pending, pending);
  }
  assert.equal(
    calculateLatePenalty({
      lateCount: 8,
      dailyWage: 1000,
      penalties: { ...penalties, enabled: false },
    }).amount,
    0
  );
});

test('compact and full payslips use payroll amounts even if the salary copy is stale', () => {
  for (const format of ['compact', 'full']) {
    const html = generatePayslipHtml({
      salary: {
        employeeName: 'Example',
        salaryMonth: 9,
        salaryYear: 2026,
        totalSalary: 99999,
        baseSalary: 99999,
        payrollBreakdown: { workedDaysPay: 99999, penalties: 0, loanAmount: 0 },
      },
      payroll: {
        fullDays: 20,
        halfDays: 2,
        unpaidDays: 4,
        dailyWage: 1000,
        penalties: 1000,
        loanAmount: 200,
        professionalTax: 200,
        totalSalary: 19600,
      },
      employee: { name: 'Example', email: 'example@test.com', employeeCode: 'E1' },
      settings: getDefaultPayslipSettings(),
      format,
    });
    assert.match(html, /Penalties<\/td><td>1000\.00/);
    assert.match(html, /Loan \/ Advance<\/td><td>200\.00/);
    assert.match(html, /Half days \(2 × 50% daily wage\)<\/td><td>1000\.00/);
    assert.match(html, /Unpaid \/ absent days \(4 × daily wage\)<\/td><td>4000\.00/);
    assert.match(html, /Total Deductions<\/td><td>1400\.00/);
    assert.match(html, /Net Salary<\/td><td class="total">19600\.00/);
    assert.doesNotMatch(html, /99999/);
  }
});

test('scheduled loan installments sum to principal and respect IST transaction months', () => {
  const monthly = {
    type: 'loan',
    amount: 1000,
    transactionDate: '2026-06-01T04:00:00Z',
    installmentType: 'monthly',
    monthlyInstallment: 300,
  };
  assert.deepEqual(
    [6, 7, 8, 9].map((month) => loanContribution(monthly, month, 2026).amount),
    [300, 300, 300, 100]
  );
  assert.equal(loanContribution(monthly, 10, 2026).amount, 0);
  const tenure = { ...monthly, installmentType: 'tenure', tenureMonths: 3 };
  assert.deepEqual(
    [6, 7, 8].map((month) => loanContribution(tenure, month, 2026).amount),
    [333.33, 333.33, 333.34]
  );
  const advance = { type: 'advance', amount: 500, transactionDate: '2026-08-31T19:00:00Z' };
  assert.equal(loanContribution(advance, 8, 2026).amount, 0);
  assert.equal(loanContribution(advance, 9, 2026).amount, 500);
  assert.equal(loanContribution(advance, 10, 2026).amount, 0);
});

test('payable money reconciles to rounded visible components rather than hidden fractional cents', () => {
  const amounts = calculatePayrollAmounts({
    fullDays: 1,
    halfDays: 1,
    paidLeaves: 1,
    dailyWage: 1000 / 3,
    overtimeAmount: 0.335,
    extraAmount: 0.335,
    leaveEncashmentAmount: 0.335,
    penalties: 0.335,
    loanAmount: 0.335,
    professionalTax: 0.335,
  });
  assert.deepEqual(amounts, {
    workedDaysPay: 500,
    paidLeavePay: 333.33,
    grossPay: 834.35,
    deductions: 1.02,
    netPay: 833.33,
  });
});

test('leave allocation periods use IST month and year boundaries', () => {
  const month = getLeavePeriodRange('monthly', new Date('2026-08-31T18:30:00Z'));
  assert.equal(month.start.toISOString(), '2026-08-31T18:30:00.000Z');
  assert.equal(month.end.toISOString(), '2026-09-30T18:29:59.999Z');
  const year = getLeavePeriodRange('yearly', new Date('2026-12-31T18:30:00Z'));
  assert.equal(year.start.toISOString(), '2026-12-31T18:30:00.000Z');
  assert.equal(year.end.toISOString(), '2027-12-31T18:29:59.999Z');
});
