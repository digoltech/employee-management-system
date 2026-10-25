import React, { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

import { payrollAmounts } from '../utils/payrollArithmetic';
import DateDay from './dateDay';
import EmployeeDetails from './employeeDetails';

const currency = value =>
  `₹${Number(value || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const attendanceClock = value => {
  if (!value) return '—';
  if (/^\d{1,2}:\d{2}$/.test(value)) return value;
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? '—'
    : date.toLocaleTimeString('en-IN', {
        timeZone: 'Asia/Kolkata',
        hour: '2-digit',
        minute: '2-digit',
      });
};
export const payrollComponentValues = payrollAmounts;

export function PayrollValue({ row, component, onOpen, children }) {
  return (
    <button
      type="button"
      onClick={event => {
        event.stopPropagation();
        onOpen(row, component, event);
      }}
      className="cursor-pointer text-left underline decoration-dotted underline-offset-4 hover:text-primary dark:hover:text-blue-300 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary rounded"
      aria-label={`Explain ${component} for ${row.employee?.name || row.employeeName || 'employee'} — ${row.month}/${row.year}`}
    >
      {children}
    </button>
  );
}

export function PayrollSummary({ row, onOpen }) {
  const values = payrollComponentValues(row);
  const groups = [
    [
      'Attendance',
      [
        ['fullDays', 'Full days'],
        ['halfDays', 'Half days'],
        ['paidLeaves', 'Paid leave'],
        ['unpaidDays', 'Unpaid days'],
      ],
    ],
    [
      'Earnings',
      [
        ['baseSalary', 'Contract base salary'],
        ['dailyWage', 'Daily wage'],
        ['workedDaysPay', 'Worked days pay'],
        ['paidLeaves', 'Paid leave pay'],
        ['overtime', 'Overtime'],
        ['extraAmount', 'Extras'],
        ['leaveEncashmentAmount', 'Leave encashment'],
        ['grossPay', 'Gross earnings'],
      ],
    ],
    [
      'Deductions',
      [
        ['penalties', 'Late check-in penalties'],
        ['loanAmount', 'Loan / advance'],
        ['professionalTax', 'Professional tax'],
        ['deductions', 'Total deductions'],
        ['netPayAdjustment', 'Net pay adjustment'],
        ['totalSalary', 'Net pay'],
      ],
    ],
  ];
  return (
    <div className="space-y-5">
      <div className="rounded-xl border border-primary/20 bg-primary/5 p-5">
        <p className="text-sm text-light-text/70 dark:text-dark-text/70">Net pay · {row.month}/{row.year}</p>
        <div className="mt-2 text-3xl font-semibold tabular-nums">
          <PayrollValue row={row} component="totalSalary" onOpen={onOpen}>{currency(values.totalSalary)}</PayrollValue>
        </div>
        <p className="mt-3 text-sm">{currency(values.grossPay)} earnings − {currency(values.deductions)} deductions{values.netPayAdjustment !== 0 ? ` + (${currency(values.netPayAdjustment)}) adjustment` : ''}</p>
      </div>
      <p className="text-xs text-light-text/65 dark:text-dark-text/65">
        {row.isPreview ? 'Calculated preview' : 'Saved payroll'} · {row.month}/{row.year}. Select
        any value to see dates, reasons, and calculations. Half days and unpaid days reduce
        earnings; they are not charged again as penalties.
      </p>
      {groups.map(([title, components]) => (
        <details
          key={title}
          open={title === 'Deductions'}
          className="rounded-xl border border-light-border dark:border-dark-border p-4"
        >
          <summary className="cursor-pointer text-sm font-semibold min-h-7">{title} <span className="float-right font-normal">{title === 'Attendance' ? `${Number(row.fullDays || 0)} full · ${Number(row.halfDays || 0)} half` : currency(title === 'Earnings' ? values.grossPay : values.deductions)}</span></summary>
          <dl className="space-y-3 mt-4">
            {components.map(([key, label]) => {
              const days = title === 'Attendance';
              const amount =
                key === 'overtime'
                  ? row.overtimeAmount
                  : key === 'paidLeaves' && !days
                    ? values.paidLeavePay
                    : values[key];
              return (
                <div key={key} className="flex justify-between gap-4 text-sm">
                  <dt>{label}</dt>
                  <dd className="font-medium">
                    <PayrollValue row={row} component={key} onOpen={onOpen}>
                      {days ? Number(amount || 0) : currency(amount)}
                      {days && ['halfDays', 'unpaidDays'].includes(key) ? (
                        <span className="block text-xs font-normal mt-1">
                          {currency(
                            key === 'halfDays' ? values.halfDayReduction : values.unpaidDayReduction
                          )}{' '}
                          reduced earnings
                        </span>
                      ) : null}
                      {key === 'overtime' ? ` (${Number(row.overtimeHours || 0).toFixed(2)}h)` : ''}
                    </PayrollValue>
                  </dd>
                </div>
              );
            })}
          </dl>
        </details>
      ))}
    </div>
  );
}

const BreakdownItems = ({ items, month, year }) => (
  <table className="min-w-full text-sm">
    <thead>
      <tr className="border-b border-light-border dark:border-dark-border">
        {['Date & day / period', 'Reason / evidence', 'Quantity', 'Rate', 'Amount'].map(label => (
          <th key={label} className="p-3 text-left">
            {label}
          </th>
        ))}
      </tr>
    </thead>
    <tbody>
      {items.map((item, index) => (
        <tr
          key={`${item.sourceId || item.date || 'monthly'}-${index}`}
          className={`border-b border-light-border dark:border-dark-border ${item.kind === 'reconciliation' ? 'bg-amber-50 dark:bg-amber-900/20' : ''}`}
        >
          <td className="p-3">
            {item.date ? (
              <>
                <DateDay value={item.date} />
                {item.endDate && item.endDate !== item.date ? (
                  <>
                    <span className="text-xs">through</span>
                    <DateDay value={item.endDate} />
                  </>
                ) : null}
              </>
            ) : (
              <>
                {item.period || `${year}-${String(month).padStart(2, '0')}`}
                {item.leaveStartDate ? (
                  <div className="mt-2 text-xs">
                    Leave range
                    <DateDay value={item.leaveStartDate} />
                    {item.leaveEndDate !== item.leaveStartDate ? (
                      <DateDay value={item.leaveEndDate} />
                    ) : null}
                  </div>
                ) : null}
              </>
            )}
          </td>
          <td className="p-3 min-w-56">
            <p>{item.reason}</p>
            {item.period && item.date ? (
              <p className="text-xs mt-1">Applicable payroll month: {item.period}</p>
            ) : null}
            {item.reference ? <p className="text-xs mt-1">Reference: {item.reference}</p> : null}
            {item.allocationMethod === 'proportional_by_month' ? (
              <p className="text-xs mt-1">
                Paid leave split proportionally: {item.monthlyPaidDays ?? item.quantity} days this
                month out of {item.totalPaidDays} paid days across {item.totalEligibleDays} eligible
                leave days.
              </p>
            ) : null}
            {item.originalAmount !== undefined ? (
              <p className="text-xs mt-1">
                Original amount: {currency(item.originalAmount)} · Repayment:{' '}
                {item.installmentType || 'advance'}
              </p>
            ) : null}
            {item.carryForwardDays !== undefined ? (
              <p className="text-xs mt-1">Days carried forward: {item.carryForwardDays}</p>
            ) : null}
            {item.workedMinutes !== undefined ? (
              <p className="text-xs mt-1">
                Worked: {item.workedMinutes} min
                {item.requiredMinutes !== undefined
                  ? ` · Required: ${item.requiredMinutes} min · Buffer: ${item.bufferMinutes} min · Overtime: ${item.overtimeMinutes} min`
                  : ''}
              </p>
            ) : null}
            {item.lateByMinutes !== undefined ? (
              <p className="text-xs mt-1">
                Late by {item.lateByMinutes} min · Scheduled:{' '}
                {attendanceClock(item.scheduledCheckIn)}
                {item.actualCheckIn ? ` · Actual: ${attendanceClock(item.actualCheckIn)}` : ''}
              </p>
            ) : null}
            {item.lostEarnings ? (
              <p className="text-xs mt-1">Unearned half-day pay: {currency(item.lostEarnings)}</p>
            ) : null}
          </td>
          <td className="p-3">
            {item.quantity == null ? '—' : Number(item.quantity.toFixed?.(4) ?? item.quantity)}
          </td>
          <td className="p-3 whitespace-nowrap">{item.rate == null ? '—' : currency(item.rate)}</td>
          <td className="p-3 whitespace-nowrap">{currency(item.amount)}</td>
        </tr>
      ))}
    </tbody>
  </table>
);

function PenaltyRuleSummary({ rules }) {
  const summary = rules?.penaltySummary;
  if (!summary) return null;
  if (!summary.enabled) return <p>Late check-in penalties are disabled for this calculation.</p>;
  if (summary.rate === 0)
    return (
      <p role="status" className="rounded-lg bg-amber-100 dark:bg-amber-900/30 p-3 text-sm">
        The configured monetary rate is zero. Set a positive penalty rate and recalculate unpaid
        payroll to apply a deduction.
      </p>
    );
  return (
    <p className="rounded-lg bg-light-bg dark:bg-dark-bg p-3 text-sm">
      {summary.grouped
        ? `${summary.lateCount} late check-ins ÷ ${summary.blockSize} per group = ${summary.units} completed groups × ${currency(summary.rate)} = ${currency(summary.amount)}. ${summary.pending} check-ins remain in an incomplete group and are not charged.`
        : `${summary.lateCount} late check-ins, ${summary.allowed} allowed; ${summary.units} chargeable × ${currency(summary.rate)} = ${currency(summary.amount)}.`}
    </p>
  );
}

function BreakdownContent({ data, error, target, onSelect, retry }) {
  if (error)
    return (
      <div role="alert" className="p-5">
        <p>{error}</p>
        <button type="button" onClick={retry} className="mt-3 underline">
          Try again
        </button>
      </div>
    );
  if (!data)
    return (
      <p role="status" className="p-5">
        Loading payroll evidence…
      </p>
    );
  const component = data.breakdown.components[target.component];
  const sources = {
    historical:
      'Saved payroll totals with currently available evidence. Original dated detail was not saved; differences are shown explicitly.',
    saved: 'Breakdown saved when this payroll was processed.',
    calculated:
      'Calculated from current attendance and adjustments. These figures have not been saved to payroll.',
  };
  return (
    <div className="p-5 space-y-5">
      <EmployeeDetails employee={data.employee} />
      <label className="block text-sm font-medium">
        Payroll component
        <select
          aria-label="Payroll component"
          value={target.component}
          onChange={event => onSelect(event.target.value)}
          className="mt-2 block w-full rounded-lg border border-light-border dark:border-dark-border bg-light-card dark:bg-dark-card p-3"
        >
          {Object.entries(data.breakdown.components).map(([key, value]) => (
            <option key={key} value={key}>
              {value.label}
            </option>
          ))}
        </select>
      </label>
      <p className="text-sm text-light-text/70 dark:text-dark-text/70">
        {sources[data.breakdown.source]}
      </p>
      {target.component === 'penalties' ? (
        <PenaltyRuleSummary rules={data.breakdown.rules} />
      ) : null}
      <ComponentBreakdown component={component} target={target} />
    </div>
  );
}
function ComponentBreakdown({ component, target }) {
  if (!component) return <p>No breakdown is available for this component.</p>;
  const total =
    component.unit === 'currency'
      ? currency(component.total)
      : String(component.total) + ' ' + component.unit + ' · ' + currency(component.amountTotal);
  return (
    <>
      <div className="flex flex-wrap gap-6 rounded-lg bg-light-bg dark:bg-dark-bg p-4">
        <p className="font-semibold">{total}</p>
        {component.difference || component.quantityDifference ? (
          <p className="text-sm text-amber-700 dark:text-amber-300">
            Reconciliation: {currency(component.difference)} · Quantity:{' '}
            {component.quantityDifference || 0}
          </p>
        ) : null}
      </div>
      {component.total === 0 ? (
        <p className="text-sm">
          No {component.unit === 'currency' ? 'amount' : component.unit} recorded for this component
          in this payroll month.
          {component.items.length ? ' Available source evidence is shown below.' : ''}
        </p>
      ) : null}
      {['unpaidDays', 'halfDays'].includes(target.component) ? (
        <p className="text-sm">
          These entries explain reduced earnings. They are not an additional penalty deduction.
        </p>
      ) : null}
      {target.component === 'penalties' ? (
        <p className="text-sm">
          Only chargeable late check-ins are included here. Select Half days or Unpaid days to
          inspect reduced earnings for half days and early checkout.
        </p>
      ) : null}
      {component.items.length ? (
        <div className="overflow-x-auto">
          <BreakdownItems items={component.items} month={target.month} year={target.year} />
        </div>
      ) : (
        <p>No entries for this component in this payroll month.</p>
      )}
    </>
  );
}

export default function PayrollDetails({ target, onClose, onSelect }) {
  const dialog = useRef(null);
  const titleId = useId();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const employeeId = target?.employee?._id || target?.employeeId || target?.employee;
  const month = target?.month,
    year = target?.year;
  const isOpen = Boolean(target);
  const currentCalculation = Boolean(target?.isPreview);
  useEffect(() => {
    if (!isOpen) return undefined;
    const trigger = document.activeElement;
    const element = dialog.current;
    element?.showModal();
    return () => {
      element?.close();
      if (trigger?.isConnected) trigger.focus();
    };
  }, [isOpen]);
  useEffect(() => {
    if (!employeeId) return undefined;
    const controller = new window.AbortController();
    setData(null);
    setError('');
    const load = async () => {
      try {
        const response = await fetch(
          `${import.meta.env.VITE_BACKEND_URL}/payroll/breakdown/${employeeId}?month=${month}&year=${year}${currentCalculation ? '&source=current' : ''}`,
          {
            headers: { Authorization: `Bearer ${localStorage.getItem('token')}` },
            signal: controller.signal,
          }
        );
        const result = await response.json();
        if (!response.ok) throw new Error(result.message || 'Unable to load the breakdown.');
        if (!controller.signal.aborted) setData(result);
      } catch (failure) {
        if (!controller.signal.aborted) setError(failure.message);
      }
    };
    load();
    return () => controller.abort();
  }, [employeeId, month, year, attempt, currentCalculation]);
  if (!target) return null;
  const component = data?.breakdown?.components?.[target.component];
  return createPortal(
    <dialog
      ref={dialog}
      aria-labelledby={titleId}
      onCancel={event => {
        event.preventDefault();
        onClose();
      }}
      onClick={event => {
        if (event.target === event.currentTarget) {
          const rect = event.currentTarget.getBoundingClientRect();
          if (
            event.clientX < rect.left ||
            event.clientX > rect.right ||
            event.clientY < rect.top ||
            event.clientY > rect.bottom
          )
            onClose();
        }
      }}
      className="m-auto w-[calc(100%-2rem)] max-w-5xl max-h-[85vh] rounded-xl border border-light-border dark:border-dark-border bg-light-card dark:bg-dark-card text-light-text dark:text-dark-text p-0 backdrop:bg-black/50"
    >
      <div className="sticky top-0 z-10 flex items-center justify-between gap-4 border-b border-light-border dark:border-dark-border bg-light-card dark:bg-dark-card p-5">
        <h2 id={titleId} className="text-lg font-semibold">
          {component?.label || 'Payroll detail'} · {month}/{year}
        </h2>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close payroll detail"
          className="min-h-11 px-3 rounded-lg border border-light-border dark:border-dark-border"
        >
          Close
        </button>
      </div>
      <BreakdownContent
        data={data}
        error={error}
        target={target}
        onSelect={onSelect}
        retry={() => setAttempt(value => value + 1)}
      />
    </dialog>,
    document.body
  );
}
