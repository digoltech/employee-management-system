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
const durationMinutes = value => {
  const minutes = Math.max(0, Math.floor(Number(value || 0)));
  const hours = Math.floor(minutes / 60);
  return hours ? `${hours}h ${String(minutes % 60).padStart(2, '0')}m` : `${minutes}m`;
};

export function AttendanceTimingDetails({ evidence }) {
  if (!evidence) return null;
  const recessMinutes = Math.floor(Number(evidence.totalRecessDuration || 0) / 60000);
  const sessions = evidence.recessSessions || [];
  return (
    <div className="mt-3 rounded-lg border border-light-border/70 dark:border-dark-border/70 p-3 text-xs">
      <p className="font-semibold mb-2">Attendance timing · IST</p>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-2">
        <div>
          <dt className="text-light-text/65 dark:text-dark-text/65">Check-in</dt>
          <dd className="font-medium">{attendanceClock(evidence.checkInTime)}</dd>
        </div>
        <div>
          <dt className="text-light-text/65 dark:text-dark-text/65">Checkout</dt>
          <dd className="font-medium">
            {evidence.checkOutTime ? attendanceClock(evidence.checkOutTime) : 'Pending checkout'}
          </dd>
        </div>
        <div>
          <dt className="text-light-text/65 dark:text-dark-text/65">Recess total</dt>
          <dd className="font-medium">{durationMinutes(recessMinutes)}</dd>
        </div>
        <div>
          <dt className="text-light-text/65 dark:text-dark-text/65">Total worked</dt>
          <dd className="font-medium">
            {evidence.checkOutTime
              ? durationMinutes(evidence.totalWorkingTime)
              : 'Pending checkout'}
          </dd>
        </div>
      </dl>
      {sessions.length ? (
        <div className="mt-2 border-t border-light-border/70 dark:border-dark-border/70 pt-2">
          <span className="text-light-text/65 dark:text-dark-text/65">Recess intervals</span>
          <ul className="mt-1 space-y-1">
            {sessions.map((session, index) => (
              <li key={`${session.startTime || 'recess'}-${index}`}>
                {attendanceClock(session.startTime)} –{' '}
                {session.endTime ? attendanceClock(session.endTime) : 'In progress'}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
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

const attendanceReduction = {
  halfDays: 'halfDayReduction',
  absentDays: 'absentDayReduction',
  unpaidLeaveDays: 'unpaidLeaveReduction',
  shortDays: 'shortDayReduction',
  beforeJoiningDays: 'beforeJoiningReduction',
};

function SummaryComponentRow({ row, values, title, component, label, onOpen }) {
  const isAttendance = title === 'Attendance';
  const amount =
    component === 'overtime'
      ? row.overtimeAmount
      : component === 'paidLeaves' && !isAttendance
        ? values.paidLeavePay
        : values[component];
  const reduction = isAttendance ? attendanceReduction[component] : null;
  return (
    <div className="flex justify-between gap-4 text-sm">
      <dt>{label}</dt>
      <dd className="font-medium">
        {isAttendance && component === 'absentDays' && row.absentDays == null ? (
          '—'
        ) : (
          <PayrollValue row={row} component={component} onOpen={onOpen}>
            {isAttendance ? Number(amount || 0) : currency(amount)}
            {reduction ? (
              <span className="block text-xs font-normal mt-1">
                {currency(values[reduction])} reduced earnings
              </span>
            ) : null}
            {component === 'overtime' ? ` (${Number(row.overtimeHours || 0).toFixed(2)}h)` : ''}
          </PayrollValue>
        )}
      </dd>
    </div>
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
        ['absentDays', 'Absent days'],
        ['unpaidLeaveDays', 'Approved unpaid leave'],
        ['shortDays', 'Short days'],
        ['pendingDays', 'Upcoming days'],
        ['beforeJoiningDays', 'Before joining'],
        ['checkoutPendingDays', 'Checkout pending · full-day pay'],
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
        ['penalties', 'Late check-in penalty after leave offset'],
        ['loanAmount', 'Loan / advance'],
        ['professionalTax', 'Professional tax'],
        ['deductions', 'Total deductions'],
      ],
    ],
  ];
  return (
    <div className="space-y-5">
      <div className="rounded-xl border border-primary/20 bg-primary/5 p-5">
        <p className="text-sm text-light-text/70 dark:text-dark-text/70">
          Take-home pay · {row.month}/{row.year}
        </p>
        <div className="mt-2 text-3xl font-semibold tabular-nums">
          <PayrollValue row={row} component="totalSalary" onOpen={onOpen}>
            {currency(values.totalSalary)}
          </PayrollValue>
        </div>
        <p className="mt-3 text-sm">
          {currency(values.grossPay)} gross earnings − {currency(values.deductions)} total
          deductions
          {values.netPayAdjustment !== 0
            ? ` ${values.netPayAdjustment >= 0 ? '+' : '−'} ${currency(Math.abs(values.netPayAdjustment))} manual adjustment`
            : ''}
        </p>
      </div>
      <p className="text-xs text-light-text/65 dark:text-dark-text/65">
        {row.isPreview ? 'Calculated preview' : 'Saved payroll'} · {row.month}/{row.year}. Select
        any value to see dates, reasons, and calculations. Absent, unpaid leave, and short days
        reduce earned pay; they are not charged again as deductions.
      </p>
      {row.absentDays == null && Number(row.unpaidDays || 0) > 0 ? (
        <p className="text-sm text-amber-700 dark:text-amber-300">
          {row.unpaidDays} days in this older saved payroll need evidence review. Known absences and
          approved unpaid leave appear in the dated breakdown; the remainder stays unclassified.
        </p>
      ) : null}
      {groups.map(([title, components]) => (
        <details
          key={title}
          open={title === 'Deductions'}
          className="rounded-xl border border-light-border dark:border-dark-border p-4"
        >
          <summary className="cursor-pointer text-sm font-semibold min-h-7">
            {title}{' '}
            <span className="float-right font-normal">
              {title === 'Attendance'
                ? `${Number(row.fullDays || 0)} full · ${Number(row.halfDays || 0)} half`
                : currency(title === 'Earnings' ? values.grossPay : values.deductions)}
            </span>
          </summary>
          <dl className="space-y-3 mt-4">
            {components.map(([key, label]) => (
              <SummaryComponentRow
                key={key}
                row={row}
                values={values}
                title={title}
                component={key}
                label={label}
                onOpen={onOpen}
              />
            ))}
          </dl>
        </details>
      ))}
    </div>
  );
}

function WorkedMinutesDetail({ item }) {
  if (item.workedMinutes === undefined || item.attendanceEvidence) return null;
  return (
    <p className="text-xs mt-1">
      Worked: {item.workedMinutes} min
      {item.requiredMinutes !== undefined
        ? ` · Required: ${item.requiredMinutes} min · Buffer: ${item.bufferMinutes} min · Overtime: ${item.overtimeMinutes} min`
        : ''}
    </p>
  );
}

function CorrectionControls({
  item,
  target,
  editingDate,
  setEditingDate,
  chosenStatus,
  setChosenStatus,
  saving,
  setError,
  correctDay,
}) {
  if (
    !['shortDays', 'halfDays', 'absentDays'].includes(target.component) ||
    !item.date ||
    item.kind === 'reconciliation' ||
    target.status === 'paid'
  )
    return null;
  return (
    <div className="mt-3">
      {editingDate === item.date ? (
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label={`Convert ${item.date} to`}
            value={chosenStatus}
            onChange={event => setChosenStatus(event.target.value)}
            className="rounded border border-light-border bg-light-card p-2 text-light-text dark:border-dark-border dark:bg-dark-card dark:text-dark-text"
          >
            <option value="full-day">Full day</option>
            <option value="half-day">Half day</option>
          </select>
          <button
            type="button"
            disabled={saving}
            onClick={() => correctDay(item)}
            className="rounded bg-primary px-3 py-2 text-white disabled:opacity-50"
          >
            {saving ? 'Updating…' : 'Update attendance & payroll'}
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => setEditingDate(null)}
            className="px-2 py-2 underline"
          >
            Cancel
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => {
            setEditingDate(item.date);
            setChosenStatus('full-day');
            setError('');
          }}
          className="rounded border border-primary px-3 py-2 text-primary"
        >
          Correct day
        </button>
      )}
    </div>
  );
}

const BreakdownItems = ({ items, month, year, target, employeeId, onUpdated }) => {
  const [editingDate, setEditingDate] = useState(null);
  const [chosenStatus, setChosenStatus] = useState('full-day');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const correctDay = async item => {
    setSaving(true);
    setError('');
    try {
      const response = await fetch(
        `${import.meta.env.VITE_BACKEND_URL}/reports/payroll-attendance/status`,
        {
          method: 'PATCH',
          headers: {
            Authorization: `Bearer ${localStorage.getItem('token')}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            employeeId,
            date: item.date,
            status: chosenStatus,
            expectedRevision: item.attendanceRevision ?? 0,
            reason: `Converted to ${chosenStatus} during payroll review`,
          }),
        }
      );
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || 'Could not update attendance.');
      setEditingDate(null);
      await onUpdated();
    } catch (failure) {
      setError(failure.message);
    } finally {
      setSaving(false);
    }
  };
  return (
    <>
      {error ? (
        <p role="alert" className="mb-3 text-danger">
          {error}
        </p>
      ) : null}
      <table className="min-w-full text-sm">
        <thead>
          <tr className="border-b border-light-border dark:border-dark-border">
            {['Date & day / period', 'Reason / evidence', 'Quantity', 'Rate', 'Amount'].map(
              label => (
                <th key={label} className="p-3 text-left">
                  {label}
                </th>
              )
            )}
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
              <td className="p-3 min-w-[19rem]">
                <p>{item.reason}</p>
                <AttendanceTimingDetails evidence={item.attendanceEvidence} />
                {item.period && item.date ? (
                  <p className="text-xs mt-1">Applicable payroll month: {item.period}</p>
                ) : null}
                {item.reference ? (
                  <p className="text-xs mt-1">Reference: {item.reference}</p>
                ) : null}
                {item.allocationMethod === 'proportional_by_month' ? (
                  <p className="text-xs mt-1">
                    Paid leave split proportionally: {item.monthlyPaidDays ?? item.quantity} days
                    this month out of {item.totalPaidDays} paid days across {item.totalEligibleDays}{' '}
                    eligible leave days.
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
                <WorkedMinutesDetail item={item} />
                {item.lateByMinutes !== undefined ? (
                  <p className="text-xs mt-1">
                    Late by {item.lateByMinutes} min · Scheduled:{' '}
                    {attendanceClock(item.scheduledCheckIn)}
                    {item.actualCheckIn ? ` · Actual: ${attendanceClock(item.actualCheckIn)}` : ''}
                  </p>
                ) : null}
                {item.lostEarnings ? (
                  <p className="text-xs mt-1">
                    Unearned half-day pay: {currency(item.lostEarnings)}
                  </p>
                ) : null}
                {item.correctedViaPayroll ? (
                  <p className="mt-2 text-xs font-semibold text-primary">Corrected via payroll</p>
                ) : null}
                <CorrectionControls
                  item={item}
                  target={target}
                  editingDate={editingDate}
                  setEditingDate={setEditingDate}
                  chosenStatus={chosenStatus}
                  setChosenStatus={setChosenStatus}
                  saving={saving}
                  setError={setError}
                  correctDay={correctDay}
                />
              </td>
              <td className="p-3">
                {item.quantity == null ? '—' : Number(item.quantity.toFixed?.(4) ?? item.quantity)}
              </td>
              <td className="p-3 whitespace-nowrap">
                {item.rate == null ? '—' : currency(item.rate)}
              </td>
              <td className="p-3 whitespace-nowrap">{currency(item.amount)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
};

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

function BreakdownContent({ data, error, target, onSelect, retry, onUpdated }) {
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
      <EmployeeDetails employee={data.employee} inline />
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
      <ComponentBreakdown
        component={component}
        target={target}
        employeeId={data.employee._id}
        onUpdated={onUpdated}
      />
    </div>
  );
}
function ComponentBreakdown({ component, target, employeeId, onUpdated }) {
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
      {['absentDays', 'unpaidLeaveDays', 'shortDays', 'halfDays'].includes(target.component) ? (
        <p className="text-sm">
          These entries explain reduced earnings. They are not an additional penalty deduction.
        </p>
      ) : null}
      {target.component === 'penalties' ? (
        <p className="text-sm">
          Only chargeable late check-ins are deducted here. Attendance reductions appear separately.
        </p>
      ) : null}
      {component.items.length ? (
        <div className="overflow-x-auto">
          <BreakdownItems
            items={component.items}
            month={target.month}
            year={target.year}
            target={target}
            employeeId={employeeId}
            onUpdated={onUpdated}
          />
        </div>
      ) : (
        <p>No entries for this component in this payroll month.</p>
      )}
    </>
  );
}

export default function PayrollDetails({ target, onClose, onSelect, onUpdated }) {
  const dialog = useRef(null);
  const titleId = useId();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const employeeId = target?.employee?._id || target?.employeeId || target?.employee;
  const month = target?.month,
    year = target?.year;
  const isOpen = Boolean(target);
  const currentCalculation = Boolean(target && target.status !== 'paid');
  const draftRequest = Boolean(target?.draft);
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
            method: draftRequest ? 'POST' : 'GET',
            headers: {
              Authorization: `Bearer ${localStorage.getItem('token')}`,
              ...(draftRequest ? { 'Content-Type': 'application/json' } : {}),
            },
            body: draftRequest ? JSON.stringify(target.draftAdjustments) : undefined,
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
  }, [
    employeeId,
    month,
    year,
    attempt,
    currentCalculation,
    draftRequest,
    target?.draftAdjustments,
  ]);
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
      className="m-auto h-[92dvh] max-h-[92dvh] w-[96vw] max-w-[90rem] rounded-xl border border-light-border dark:border-dark-border bg-light-card dark:bg-dark-card text-light-text dark:text-dark-text p-0 backdrop:bg-black/50"
    >
      <div className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-light-border dark:border-dark-border bg-light-card dark:bg-dark-card px-5 py-2">
        <h2 id={titleId} className="text-base font-semibold">
          {component?.label || 'Payroll detail'} · {month}/{year}
        </h2>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close payroll detail"
          className="min-h-9 px-3 rounded-lg border border-light-border dark:border-dark-border"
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
        onUpdated={async () => {
          setAttempt(value => value + 1);
          await onUpdated?.();
        }}
      />
    </dialog>,
    document.body
  );
}
