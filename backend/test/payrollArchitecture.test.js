import { expect, test } from 'bun:test';
import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { calculatePayrollAmounts, payrollAmounts } from '../src/utils/payrollCalculation.js';

test('payroll presentation uses the processing engine and preserves saved net adjustments', () => {
  const row = { fullDays: 20, halfDays: 2, dailyWage: 1000, overtimeAmount: 200,
    penalties: 1000, loanAmount: 300, professionalTax: 200, totalSalary: 20000 };
  const calculated = calculatePayrollAmounts(row);
  const displayed = payrollAmounts(row);
  expect(displayed.grossPay).toBe(calculated.grossPay);
  expect(displayed.deductions).toBe(calculated.deductions);
  expect(displayed.totalSalary).toBe(20000);
  expect(displayed.grossPay - displayed.deductions + displayed.netPayAdjustment).toBe(20000);
});

test('controllers and background services do not depend on payroll HTTP handlers', () => {
  for (const directory of ['controllers', 'services']) {
    for (const name of readdirSync(resolve(import.meta.dir, '../src', directory))) {
      if (!name.endsWith('.js') || name === 'payrollController.js') continue;
      const source = readFileSync(resolve(import.meta.dir, '../src', directory, name), 'utf8');
      expect(source).not.toMatch(/(?:from\s*|import\(\s*)['"][^'"]*payrollController\.js/);
      if (name !== 'payrollEngine.js') expect(source).not.toMatch(/Payroll\.(?:create|findOneAndUpdate|updateOne|updateMany)\(/);
    }
  }
});
