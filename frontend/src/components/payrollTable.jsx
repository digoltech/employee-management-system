import './payrollTable.css';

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
  ['netPayAdjustment', 'Net adjustment'],
  ['totalSalary', 'Net pay'],
];

export default function PayrollTable({
  rows,
  employees,
  onBreakdown,
  onSnapshot,
  onSettings,
  loading,
  view = 'summary',
}) {
  const visibleColumns = view === 'detailed' ? columns : [
    ['attendance', 'Attendance'],
    ['grossPay', 'Gross earnings'],
    ['deductions', 'Deductions'],
    ...(rows.some(row => Math.abs(payrollComponentValues(row).netPayAdjustment) >= 0.005)
      ? [['netPayAdjustment', 'Net adjustment']] : []),
    ['totalSalary', 'Net pay'],
  ];
  return (
    <table className={`payroll-table ${view === 'summary' ? 'payroll-table--summary' : 'admin-sticky-columns'} min-w-full text-sm`}>
      <thead className="bg-light-bg dark:bg-dark-bg">
        <tr>
          <th className="p-4 text-left">Employee</th>
          <th className="p-4 text-left">Month</th>
          {visibleColumns.map(([key, label]) => (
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
            <td colSpan={visibleColumns.length + 4} className="p-6 text-center" role="status">
              Loading payroll…
            </td>
          </tr>
        ) : rows.length === 0 ? (
          <tr>
            <td colSpan={visibleColumns.length + 4} className="p-6 text-center">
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
                {visibleColumns.map(([key, , unit]) => (
                  <td key={key} className="p-4 whitespace-nowrap">
                    {key === 'attendance' ? (
                      <dl className="grid grid-cols-2 gap-x-5 gap-y-2 min-w-52 text-xs">
                        {columns.slice(0, 4).map(([field, label]) => (
                          <div key={field}>
                            <dt className="text-light-text/60 dark:text-dark-text/60">{label}</dt>
                            <dd className="mt-1 font-medium"><PayrollValue row={payroll} component={field} onOpen={onBreakdown}>
                              {Number(values[field] || 0)}
                              {['halfDays', 'unpaidDays'].includes(field) ? <span className="block font-normal text-xs">₹{Number(field === 'halfDays' ? values.halfDayReduction : values.unpaidDayReduction).toFixed(2)} reduced earnings</span> : null}
                            </PayrollValue></dd>
                          </div>
                        ))}
                      </dl>
                    ) : <PayrollValue row={payroll} component={key} onOpen={onBreakdown}>
                      {unit === 'days'
                        ? Number(values[key] || 0)
                        : `₹${Number((key === 'overtime' ? row.overtimeAmount : values[key]) || 0).toFixed(2)}`}
                      {['halfDays', 'unpaidDays'].includes(key) ? (
                        <span className="block text-xs mt-1">
                          ₹
                          {Number(
                            key === 'halfDays' ? values.halfDayReduction : values.unpaidDayReduction
                          ).toFixed(2)}{' '}
                          reduced earnings
                        </span>
                      ) : null}
                      {key === 'overtime' ? (
                        <span className="block text-xs mt-1">
                          {Number(row.overtimeHours || 0).toFixed(2)} hours
                        </span>
                      ) : null}
                    </PayrollValue>}
                    {view !== 'detailed' && key === 'deductions' ? <span className="block mt-2 text-xs text-light-text/60 dark:text-dark-text/60">Late penalties · loans · tax</span> : null}
                  </td>
                ))}
                <td className="p-4"><span className={`inline-flex whitespace-nowrap rounded-full border px-2.5 py-1 text-xs font-semibold ${row.isPreview ? 'border-blue-200 text-blue-700 dark:border-blue-900 dark:text-blue-300' : row.status === 'paid' ? 'border-green-200 text-green-700 dark:border-green-900 dark:text-green-300' : 'border-amber-200 text-amber-800 dark:border-amber-900 dark:text-amber-300'}`}>{row.isPreview ? 'Not processed' : row.status === 'paid' ? 'Paid · locked' : 'Saved · unpaid'}</span></td>
                <td className="p-4">
                  <button
                    type="button"
                    className="min-h-11 rounded-lg border border-light-border dark:border-dark-border px-3 cursor-pointer"
                    onClick={event => onSnapshot(employee, event, payroll)}
                  >
                    Review payroll
                  </button>
                  {row.status !== 'paid' && !row.isPreview ? (
                    <button
                      type="button"
                      className="mt-2 block min-h-11 rounded-lg border border-light-border dark:border-dark-border px-3 cursor-pointer"
                      aria-label={`Recalculate payroll for ${employee.name} — ${row.month}/${row.year}`}
                      onClick={event => onSnapshot(employee, event, payroll, true)}
                    >
                      Recalculate
                    </button>
                  ) : null}
                </td>
              </tr>
            );
          })
        )}
      </tbody>
    </table>
  );
}
