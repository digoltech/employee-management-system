import assert from 'node:assert/strict';
import test from 'node:test';

import { calculatePayrollAmounts } from '../../backend/src/utils/payrollCalculation.js';
import {
  editPayrollForm,
  payrollAmounts,
  payrollDraft,
  payrollFormValues,
  payrollMoney,
  payrollOvertimeRate,
} from '../src/utils/payrollArithmetic.js';
import {
  payrollReportData,
  payrollReportCsv,
  payrollReportHtml,
} from '../src/utils/payrollReport.js';

test('table and snapshot arithmetic agrees with backend money across salary and deduction cases', () => {
  for (const salary of [0, 12000, 12000.01, 19999.99, 26000]) {
    for (const deductions of [0, 50.335, 5000]) {
      const row = {
        dailyWage: salary / 26,
        fullDays: 18,
        halfDays: 3,
        paidLeaves: 1,
        unpaidDays: 4,
        overtimeAmount: 123.335,
        extraAmount: 100.335,
        leaveEncashmentAmount: 22.335,
        penalties: deductions,
        loanAmount: 222.335,
        professionalTax: salary > 12000 ? 200 : 0,
      };
      const expected = calculatePayrollAmounts(row);
      const visible = payrollAmounts({ ...row, totalSalary: expected.netPay });
      for (const key of ['workedDaysPay', 'paidLeavePay', 'grossPay', 'deductions'])
        assert.equal(visible[key], expected[key]);
      assert.equal(visible.totalSalary, expected.netPay);
      assert.equal(visible.netPayAdjustment, 0);
    }
  }
});

test('late-penalty leave offset changes the draft deduction without changing paid leave earnings', () => {
  const row = {
    workingDays: 26,
    fullDays: 20,
    halfDays: 2,
    paidLeaves: 1,
    absentDays: 3,
    dailyWage: 1000,
    grossLatePenalty: 1500,
    penalties: 1500,
  };
  const form = { ...payrollFormValues(row), leaveOffsetDays: 1, leaveOffsetTemplate: 'template1' };
  const draft = payrollDraft(row, form, {});
  assert.equal(draft.paidLeaves, 1);
  assert.equal(draft.paidLeavePay, 1000);
  assert.equal(draft.leaveOffsetAmount, 1000);
  assert.equal(draft.penalties, 500);
  assert.equal(draft.totalSalary, 21500);
});

test('zero overtime rates and manual net adjustments remain explicit in every calculation', () => {
  const row = {
    dailyWage: 1000,
    fullDays: 20,
    halfDays: 2,
    unpaidDays: 4,
    totalSalary: 21000,
    overtimeHours: 0,
    overtimeAmount: 0,
    overtimeEnabled: true,
  };
  const settings = { rateBasis: 'daily_wage', dailyWageMultiplier: 0 };
  assert.equal(payrollOvertimeRate(row, settings), 0);
  assert.equal(payrollOvertimeRate({ ...row, overtimeRate: 0 }, { hourlyRate: 999 }), 0);
  const form = { ...payrollFormValues(row), overtimeHours: '10', netPay: '20000' };
  const draft = payrollDraft(row, form, settings);
  assert.equal(draft.overtimeAmount, 0);
  assert.equal(draft.overtimeHours, 10);
  assert.equal(draft.netPayAdjustment, -1000);
  assert.equal(draft.totalSalary, 20000);
  assert.equal(payrollMoney(-0.005), -0.01);
  assert.equal(Object.is(payrollMoney(-0.001), -0), false);
});

test('CSV and PDF reports expose every financial component and reconcile rounded totals', () => {
  const employee = { _id: 'e1', name: 'A & B <Example>', employeeCode: 'E1', department: 'Design' };
  const rows = [
    {
      employee,
      month: 9,
      year: 2026,
      baseSalary: 26000,
      dailyWage: 1000,
      fullDays: 20,
      halfDays: 2,
      unpaidDays: 4,
      penalties: 1000,
      loanAmount: 200,
      professionalTax: 200,
      totalSalary: 19600,
    },
    {
      employee,
      month: 10,
      year: 2026,
      isPreview: true,
      baseSalary: 26000,
      dailyWage: 1000,
      fullDays: 10,
      unpaidDays: 16,
      extraAmount: 500,
      loanAmount: 300,
      professionalTax: 200,
      totalSalary: 9000,
    },
  ];
  for (const compact of [false, true]) {
    const report = payrollReportData(rows, compact);
    for (const row of [...report.rows, report.totalRow])
      assert.equal(row.length, report.headers.length);
    const value = header => Number(report.totalRow[report.headers.indexOf(header)]);
    assert.equal(value('Gross earnings'), 31500);
    assert.equal(value('Tax'), 400);
    assert.equal(value('Loan / advance'), 500);
    assert.equal(value('Total deductions'), 1900);
    assert.equal(value('Net adjustment'), -1000);
    assert.equal(value('Take-home pay'), 28600);
    assert.equal(
      value('Gross earnings') - value('Total deductions') + value('Net adjustment'),
      value('Take-home pay')
    );
  }
  const html = payrollReportHtml(rows, 'September–October 2026');
  assert.match(html, /A &amp; B &lt;Example&gt;/);
  assert.match(html, /PREVIEW — NOT FOR PAYMENT/);
  assert.match(html, /28600\.00/);
  const csv = payrollReportCsv(rows);
  assert.match(csv, /"Tax"/);
  assert.match(csv, /"Net adjustment"/);
  assert.match(csv, /"28600\.00"/);
});
