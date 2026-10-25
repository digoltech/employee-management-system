import assert from 'node:assert/strict';
import test from 'node:test';

import {
  buildPayrollRangeQuery,
  filterPayrollRecords,
  matchesEmployeeSelection,
  mergePayrollRows,
  payrollAdjustments,
  payrollMonthRange,
} from '../src/pages/admin/dashboard/salaryFilters.js';

const employees = [
  {
    _id: 'e1',
    name: 'Asha Shah',
    email: 'asha@example.com',
    employeeCode: 'E001',
    department: 'Design',
  },
  {
    _id: 'e2',
    name: 'Ben Patel',
    email: 'ben@example.com',
    employeeCode: 'E002',
    department: 'Sales',
  },
];
const payrolls = [
  { _id: 'june', employee: employees[0], month: 6, year: 2026, status: 'paid' },
  { _id: 'september', employee: employees[1], month: 9, year: 2026, status: 'unpaid' },
];

test('saved payroll remains authoritative for both unpaid and paid rows', () => {
  const saved = payrolls.map(row => ({ ...row, totalSalary: 1234 }));
  const previews = [
    ...saved.map(row => ({ ...row, totalSalary: 9999, isPreview: true })),
    { employee: 'e3', totalSalary: 5678, isPreview: true },
  ];
  const rows = mergePayrollRows(saved, previews);
  assert.equal(rows.e1.totalSalary, 1234);
  assert.equal(rows.e2.totalSalary, 1234);
  assert.equal(rows.e3.isPreview, true);
});

test('automatic values are not resubmitted as frozen manual overrides', () => {
  const row = { fullDays: 20, halfDays: 2, penalties: 1000, loanAmount: 200, extraAmount: 0 };
  assert.deepEqual(payrollAdjustments(row, { ...row, netPay: '' }), {});
  assert.deepEqual(payrollAdjustments(row, { ...row, penalties: 0, netPay: '' }), { penalties: 0 });
  assert.deepEqual(payrollAdjustments(row, { ...row, loanAmount: 300, netPay: '5000' }), {
    loanAmount: 300,
    netPay: 5000,
  });
});

test('range query includes every month from June through September', () => {
  assert.deepEqual(buildPayrollRangeQuery({ from: '2026-06-01', to: '2026-09-11' }), {
    startMonth: 6,
    startYear: 2026,
    endMonth: 9,
    endYear: 2026,
    all: 'true',
    includePreview: 'true',
  });
});

test('month ranges resolve complete months, including leap years and cross-year selection', () => {
  assert.deepEqual(payrollMonthRange('2025-12', '2026-01'), {
    from: '2025-12-01',
    to: '2026-01-31',
  });
  assert.deepEqual(payrollMonthRange('2024-02', '2024-02'), {
    from: '2024-02-01',
    to: '2024-02-29',
  });
  assert.ok(payrollMonthRange('2026-09', '2026-08').error);
  assert.ok(payrollMonthRange('', '2026-08').error);
  assert.ok(payrollMonthRange('2026-13', '2026-08').error);
});

test('employee selection filters rows and combines with search and status', () => {
  assert.equal(matchesEmployeeSelection('e1', []), true);
  assert.equal(matchesEmployeeSelection('e2', ['e1']), false);
  const filtered = filterPayrollRecords(payrolls, employees, {
    selectedEmployeeIds: ['e1'],
    searchQuery: 'asha@example.com',
    department: 'Design',
    status: 'paid',
  });
  assert.deepEqual(
    filtered.map(payroll => payroll._id),
    ['june']
  );
});
