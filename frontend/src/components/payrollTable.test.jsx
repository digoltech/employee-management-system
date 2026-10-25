// eslint-disable-next-line import/no-unresolved -- Bun provides this module at runtime.
import { expect, test } from 'bun:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { StaticRouter } from 'react-router-dom';

import { payrollComponentValues } from './payrollDetails';
import { payrollOverview } from './payrollOverview';
import PayrollTable from './payrollTable';

test('payroll rows expose earned reductions and actual charges without double deduction', () => {
  const row = {
    employee: { _id: 'e1', name: 'Example' },
    month: 9,
    year: 2026,
    status: 'unpaid',
    fullDays: 20,
    halfDays: 2,
    unpaidDays: 4,
    dailyWage: 1000,
    penalties: 1000,
    loanAmount: 200,
    professionalTax: 200,
    totalSalary: 19600,
  };
  const values = payrollComponentValues(row);
  expect(values.halfDayReduction).toBe(1000);
  expect(values.unpaidDayReduction).toBe(4000);
  expect(values.workedDaysPay).toBe(21000);
  expect(values.deductions).toBe(1400);
  const html = renderToStaticMarkup(
    <StaticRouter>
      <PayrollTable
        rows={[row]}
        employees={[]}
        onBreakdown={() => {}}
        onSnapshot={() => {}}
        onSettings={() => {}}
      />
    </StaticRouter>
  );
  expect(html).toContain('₹1000.00 reduced earnings');
  expect(html).toContain('₹4000.00 reduced earnings');
  expect(html).toContain('₹19600.00');
  expect(html).toContain('Recalculate payroll for Example — 9/2026');
  const paid = renderToStaticMarkup(
    <StaticRouter>
      <PayrollTable
        rows={[{ ...row, status: 'paid' }]}
        employees={[]}
        onBreakdown={() => {}}
        onSnapshot={() => {}}
        onSettings={() => {}}
      />
    </StaticRouter>
  );
  expect(paid).not.toContain('Recalculate payroll');
  expect(paid).not.toContain('NaN');
});

test('summary keeps the main ledger compact and detailed view exposes every component', () => {
  const props = { rows: [{ employee: { _id: 'e1', name: 'Example' }, month: 9, year: 2026, isPreview: true }], employees: [], onBreakdown() {}, onSnapshot() {}, onSettings() {} };
  const render = view => renderToStaticMarkup(<StaticRouter><PayrollTable {...props} view={view} /></StaticRouter>);
  const summary = render('summary');
  expect(summary.match(/<th /g)).toHaveLength(8);
  expect(summary).toContain('Not processed');
  expect(summary).not.toContain('Recalculate payroll');
  expect(render('detailed')).toContain('Contract salary');
  expect(render('detailed').match(/<th /g)).toHaveLength(20);
});

test('overview totals the supplied filtered employee-months and labels saved versus estimated rows', () => {
  const rows = [
    { fullDays: 20, dailyWage: 1000, penalties: 500, totalSalary: 19500, status: 'paid' },
    { fullDays: 10, dailyWage: 1000, loanAmount: 300, totalSalary: 9800, isPreview: true },
    { fullDays: 1, dailyWage: 1000, status: 'unpaid', totalSalary: 1000 },
  ];
  expect(payrollOverview(rows)).toEqual({ grossPay: 31000, deductions: 800, totalSalary: 30300, previews: 1, paid: 1, unpaid: 1 });
  expect(payrollOverview([])).toEqual({ grossPay: 0, deductions: 0, totalSalary: 0, previews: 0, paid: 0, unpaid: 0 });
});
