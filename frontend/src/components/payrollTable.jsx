import React from 'react';

import EmployeeDetails from './employeeDetails';
import { payrollComponentValues, PayrollValue } from './payrollDetails';

const columns = [
  ['fullDays', 'Full days', 'days'],
  ['halfDays', 'Half days', 'days'],
  ['paidLeaves', 'Paid leave', 'days'],
  ['unpaidDays', 'Unpaid days', 'days'],
  ['dailyWage', 'Daily wage'],
  ['workedDaysPay', 'Worked pay'],
  ['baseSalary', 'Contract salary'],
  ['overtime', 'Overtime'],
  ['penalties', 'Penalties'],
  ['loanAmount', 'Loan / advance'],
  ['extraAmount', 'Extras'],
  ['leaveEncashmentAmount', 'Encashment'],
  ['professionalTax', 'Tax'],
  ['deductions', 'Deductions'],
  ['totalSalary', 'Net pay'],
];

export default function PayrollTable({
  rows,
  employees,
  onBreakdown,
  onSnapshot,
  onSettings,
  loading,
}) {
  return (
    <table className="admin-sticky-columns min-w-full text-sm">
      <thead className="bg-light-bg dark:bg-dark-bg">
        <tr>
          <th className="p-4 text-left">Employee</th>
          <th className="p-4 text-left">Month</th>
          {columns.map(([key, label]) => (
            <th key={key} className="p-4 text-left whitespace-nowrap">
              {['overtime', 'penalties', 'loanAmount', 'extraAmount'].includes(key) ? (
                <button
                  type="button"
                  className="underline decoration-dotted"
                  onClick={() =>
                    onSettings(
                      {
                        overtime: 'overtime',
                        penalties: 'penalties',
                        loanAmount: 'loans',
                        extraAmount: 'extras',
                      }[key]
                    )
                  }
                  aria-label={`${label} settings`}
                >
                  {label}
                </button>
              ) : (
                label
              )}
            </th>
          ))}
          <th className="p-4 text-left">Status</th>
          <th className="p-4 text-left">Actions</th>
        </tr>
      </thead>
      <tbody>
        {loading ? (
          <tr>
            <td colSpan={19} className="p-6 text-center" role="status">
              Loading payroll…
            </td>
          </tr>
        ) : rows.length === 0 ? (
          <tr>
            <td colSpan={19} className="p-6 text-center">
              No payroll records match this selection.
            </td>
          </tr>
        ) : (
          rows.map(row => {
            const employee =
              typeof row.employee === 'object'
                ? row.employee
                : employees.find(item => item._id === row.employee) || {};
            const payroll = { ...row, employee };
            const values = payrollComponentValues(row);
            return (
              <tr
                key={`${employee._id}_${row.year}_${row.month}`}
                className="border-t border-light-border dark:border-dark-border"
              >
                <td className="p-4">
                  <EmployeeDetails employee={employee} />
                </td>
                <td className="p-4">
                  <span>
                    {new Date(row.year, row.month - 1).toLocaleDateString('en-IN', {
                      month: 'long',
                      year: 'numeric',
                    })}
                  </span>
                  {row.isPreview ? (
                    <span className="mt-1 block text-xs text-amber-700 dark:text-amber-300">
                      Calculated preview
                    </span>
                  ) : (
                    <span className="mt-1 block text-xs text-light-text/60 dark:text-dark-text/60">
                      Saved payroll
                    </span>
                  )}
                </td>
                {columns.map(([key, , unit]) => (
                  <td key={key} className="p-4 whitespace-nowrap">
                    <PayrollValue row={payroll} component={key} onOpen={onBreakdown}>
                      {unit === 'days'
                        ? Number(values[key] || 0)
                        : `₹${Number(key === 'overtime' ? row.overtimeAmount : values[key] || 0).toFixed(2)}`}
                      {key === 'overtime' ? (
                        <span className="block text-xs mt-1">
                          {Number(row.overtimeHours || 0).toFixed(2)} hours
                        </span>
                      ) : null}
                    </PayrollValue>
                  </td>
                ))}
                <td className="p-4 capitalize">{row.status || 'unpaid'}</td>
                <td className="p-4">
                  <button
                    type="button"
                    className="min-h-11 rounded-lg border border-light-border dark:border-dark-border px-3 cursor-pointer"
                    onClick={event => onSnapshot(employee, event, payroll)}
                  >
                    Payroll Snapshot
                  </button>
                </td>
              </tr>
            );
          })
        )}
      </tbody>
    </table>
  );
}
