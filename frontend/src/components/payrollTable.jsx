import './payrollTable.css';

import React from 'react';

import EmployeeDetails from './employeeDetails';
import { payrollComponentValues, PayrollValue } from './payrollDetails';

const columns = [
  ['fullDays', 'Full days', 'days'],
  ['halfDays', 'Half days', 'days'],
  ['paidLeaves', 'Paid leave', 'days'],
  ['absentDays', 'Absent', 'days'],
  ['unpaidLeaveDays', 'Unpaid leave', 'days'],
  ['shortDays', 'Short days', 'days'],
  ['pendingDays', 'Upcoming', 'days'],
  ['beforeJoiningDays', 'Before joining', 'days'],
  ['dailyWage', 'Daily wage'],
  ['workedDaysPay', 'Worked pay'],
  ['baseSalary', 'Contract salary'],
  ['overtime', 'Overtime'],
  ['penalties', 'Penalties'],
  ['loanAmount', 'Loan / advance'],
  ['extraAmount', 'Extras'],
  ['leaveEncashmentAmount', 'Encashment'],
  ['professionalTax', 'Tax'],
  ['deductions', 'Total deductions'],
  ['netPayAdjustment', 'Net adjustment'],
  ['totalSalary', 'Take-home pay'],
];

const reductionFor = (key, values) =>
  ({
    halfDays: values.halfDayReduction,
    absentDays: values.absentDayReduction,
    unpaidLeaveDays: values.unpaidLeaveReduction,
    shortDays: values.shortDayReduction,
    beforeJoiningDays: values.beforeJoiningReduction,
  })[key];

function PayrollTableCell({ row, payroll, values, field, unit, view, onBreakdown }) {
  if (field === 'attendance')
    return (
      <td className="p-4">
        <dl className="grid grid-cols-2 gap-x-5 gap-y-2 min-w-52 text-xs">
          {columns.slice(0, 4).map(([key, label]) => (
            <div key={key}>
              <dt className="text-light-text/60 dark:text-dark-text/60">{label}</dt>
              <dd className="mt-1 font-medium">
                {key === 'absentDays' && row.absentDays == null ? (
                  '—'
                ) : (
                  <PayrollValue row={payroll} component={key} onOpen={onBreakdown}>
                    {Number(values[key] || 0)}
                  </PayrollValue>
                )}
              </dd>
            </div>
          ))}
          {[
            [row.checkoutPendingDays, 'checkout pending · full-day pay'],
            [row.unpaidLeaveDays, 'approved unpaid leave'],
            [row.shortDays, 'short days'],
            [row.pendingDays, 'upcoming days'],
            [row.beforeJoiningDays, 'days before joining'],
            [row.absentDays == null ? row.unpaidDays : 0, 'historical days to review'],
          ]
            .filter(([count]) => Number(count) > 0)
            .map(([count, label]) => (
              <p key={label} className="col-span-2">
                {count} {label}
              </p>
            ))}
        </dl>
      </td>
    );
  const reduced = reductionFor(field, values);
  const amount = field === 'overtime' ? row.overtimeAmount : values[field];
  return (
    <td className="p-4 whitespace-nowrap">
      <PayrollValue row={payroll} component={field} onOpen={onBreakdown}>
        {unit === 'days' ? Number(values[field] || 0) : `₹${Number(amount || 0).toFixed(2)}`}
        {reduced !== undefined ? (
          <span className="block text-xs mt-1">
            ₹{Number(reduced || 0).toFixed(2)} reduced earnings
          </span>
        ) : null}
        {field === 'overtime' ? (
          <span className="block text-xs mt-1">
            {Number(row.overtimeHours || 0).toFixed(2)} hours
          </span>
        ) : null}
      </PayrollValue>
      {view !== 'detailed' && field === 'deductions' ? (
        <span className="block mt-2 text-xs text-light-text/60 dark:text-dark-text/60">
          Late penalties · loans · tax
        </span>
      ) : null}
    </td>
  );
}

export default function PayrollTable({
  rows,
  employees,
  onBreakdown,
  onSnapshot,
  onSettings,
  loading,
  view = 'summary',
}) {
  const visibleColumns =
    view === 'detailed'
      ? columns
      : [
          ['attendance', 'Attendance'],
          ['grossPay', 'Gross earnings'],
          ['deductions', 'Total deductions'],
          ...(rows.some(row => Math.abs(payrollComponentValues(row).netPayAdjustment) >= 0.005)
            ? [['netPayAdjustment', 'Net adjustment']]
            : []),
          ['totalSalary', 'Take-home pay'],
        ];
  return (
    <table
      className={`payroll-table ${view === 'summary' ? 'payroll-table--summary' : 'admin-sticky-columns'} min-w-full text-sm`}
    >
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
                  <PayrollTableCell
                    key={key}
                    row={row}
                    payroll={payroll}
                    values={values}
                    field={key}
                    unit={unit}
                    view={view}
                    onBreakdown={onBreakdown}
                  />
                ))}
                <td className="p-4">
                  <span
                    className={`inline-flex whitespace-nowrap rounded-full border px-2.5 py-1 text-xs font-semibold ${row.isPreview ? 'border-blue-200 text-blue-700 dark:border-blue-900 dark:text-blue-300' : row.status === 'paid' ? 'border-green-200 text-green-700 dark:border-green-900 dark:text-green-300' : 'border-amber-200 text-amber-800 dark:border-amber-900 dark:text-amber-300'}`}
                  >
                    {row.isPreview
                      ? 'Not processed'
                      : row.status === 'paid'
                        ? 'Paid · locked'
                        : 'Saved · unpaid'}
                  </span>
                </td>
                <td className="p-4">
                  <button
                    type="button"
                    className="min-h-11 rounded-lg border border-light-border dark:border-dark-border px-3 cursor-pointer"
                    onClick={event => onSnapshot(employee, event, payroll)}
                  >
                    Review payroll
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
