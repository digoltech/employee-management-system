import React from 'react';

import { payrollAmounts, payrollMoney } from '../utils/payrollArithmetic';

export const payrollOverview = rows =>
  rows.reduce(
    (summary, row) => {
      const values = payrollAmounts(row);
      summary.grossPay = payrollMoney(summary.grossPay + values.grossPay);
      summary.deductions = payrollMoney(summary.deductions + values.deductions);
      summary.totalSalary = payrollMoney(summary.totalSalary + values.totalSalary);
      summary[row.isPreview ? 'previews' : row.status === 'paid' ? 'paid' : 'unpaid'] += 1;
      return summary;
    },
    { grossPay: 0, deductions: 0, totalSalary: 0, previews: 0, paid: 0, unpaid: 0 }
  );

export default function PayrollOverview({ rows, loading }) {
  const totals = payrollOverview(rows);
  const money = value =>
    `₹${Number(value).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  return (
    <section aria-label="Selected payroll totals" aria-busy={loading} className="mb-5 space-y-3">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          ['Employee-months', rows.length, 'Across the current filters'],
          ['Gross earnings', money(totals.grossPay), 'Worked pay, leave and additions'],
          [
            'Total deductions',
            money(totals.deductions),
            'Late penalties after leave offset, loans and tax',
          ],
          [
            'Take-home pay',
            money(totals.totalSalary),
            'Gross earnings minus deductions, including manual adjustments',
          ],
        ].map(([label, value, hint]) => (
          <div
            key={label}
            className="rounded-xl border border-light-border dark:border-dark-border bg-light-card dark:bg-dark-card p-4"
          >
            <p className="text-sm text-light-text/65 dark:text-dark-text/65">{label}</p>
            <p className="mt-2 text-xl sm:text-2xl font-semibold tabular-nums break-words">
              {loading ? '—' : value}
            </p>
            <p className="mt-2 text-xs text-light-text/60 dark:text-dark-text/60">{hint}</p>
          </div>
        ))}
      </div>
      <p className="text-sm text-light-text/70 dark:text-dark-text/70" role="status">
        {loading
          ? 'Updating totals…'
          : `${totals.previews} not processed · ${totals.unpaid} saved unpaid · ${totals.paid} paid and locked`}
        . Previews are estimates until saved. Absent, unpaid leave, and short days already reduce
        earnings.
      </p>
    </section>
  );
}
