import React, { useEffect, useState } from 'react';

import AttendanceDialog from './attendanceDialog';
import CheckInProof from './checkInProof';

const base = `${import.meta.env.VITE_BACKEND_URL}/attendance`;
const auth = () => ({
  Authorization: `Bearer ${localStorage.getItem('token')}`,
  'Content-Type': 'application/json',
});
const dateKey = value => new Date(value).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
const time = value =>
  value
    ? new Date(value).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }) + ' IST'
    : 'Not recorded';
const fieldClass =
  'min-h-11 w-full rounded-lg border border-slate-300 bg-white p-2 text-slate-900 dark:border-slate-600 dark:bg-slate-800 dark:text-white';
const punchFields = [
  ['checkInTime', 'Check-in'],
  ['checkOutTime', 'Checkout'],
];
const buttonClass =
  'min-h-11 rounded-lg border border-slate-300 px-4 py-2 font-medium disabled:opacity-50 dark:border-slate-600';

export default function AttendanceCorrections({ admin = false, initialDate, onChanged }) {
  const [requests, setRequests] = useState([]);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [pending, setPending] = useState(0);
  const [status, setStatus] = useState(admin ? 'pending' : '');
  const [employeeId, setEmployeeId] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [filters, setFilters] = useState({});
  const [showFilters, setShowFilters] = useState(false);
  const [date, setDate] = useState(initialDate ? dateKey(initialDate) : dateKey(new Date()));
  const [checkIn, setCheckIn] = useState('');
  const [checkOut, setCheckOut] = useState('');
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [review, setReview] = useState(null);
  const [reviewReason, setReviewReason] = useState('');
  const [reviewError, setReviewError] = useState('');
  useEffect(() => {
    if (initialDate) setDate(dateKey(initialDate));
  }, [initialDate]);
  useEffect(() => {
    const controller = new window.AbortController();
    const load = async () => {
      setLoading(true);
      setError('');
      try {
        const query = new URLSearchParams({ page: String(page), limit: '25', ...filters });
        if (status) query.set('status', status);
        const response = await fetch(`${base}/corrections?${query}`, {
          headers: auth(),
          signal: controller.signal,
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.message || 'Could not load corrections.');
        if (!controller.signal.aborted) {
          setRequests(data.requests);
          setPending(data.pendingCount);
          setTotal(data.total);
          setReview(previous =>
            previous ? data.requests.find(item => item._id === previous._id) || null : null
          );
        }
      } catch (failure) {
        if (!controller.signal.aborted) setError(failure.message);
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    };
    load();
    return () => controller.abort();
  }, [page, status, filters, refresh]);

  const send = async (path, method, body) => {
    const response = await fetch(`${base}${path}`, {
      method,
      headers: auth(),
      body: JSON.stringify(body),
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.message || 'Unable to save. Refresh before retrying.');
    return data;
  };
  const changed = text => {
    window.dispatchEvent(new CustomEvent('attendanceCorrectionsUpdated'));
    setMessage(text);
    setRefresh(value => value + 1);
    onChanged?.();
  };
  const submit = async event => {
    event.preventDefault();
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const body = { date, reason };
      if (checkIn) body.checkInTime = new Date(`${date}T${checkIn}:00+05:30`).toISOString();
      if (checkOut) body.checkOutTime = new Date(`${date}T${checkOut}:00+05:30`).toISOString();
      const result = await send('/corrections', 'POST', body);
      setReason('');
      setCheckIn('');
      setCheckOut('');
      setPage(1);
      changed(result.message);
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  };
  const decide = async decision => {
    setBusy(true);
    setReviewError('');
    try {
      const result = await send(`/corrections/${review._id}/decision`, 'POST', {
        decision,
        expectedRevision: review.revision,
        expectedAttendanceRevision: Number(review.current?.revision || 0),
        expectedAttendanceId: review.currentAttendanceId || null,
        reason: reviewReason,
      });
      setReview(null);
      changed(result.message);
    } catch (failure) {
      setReviewError(failure.message);
      setRefresh(value => value + 1);
    } finally {
      setBusy(false);
    }
  };
  const deleteRequest = async (item, inReview = false) => {
    if (!window.confirm('Delete this pending correction request?')) return;
    setBusy(true);
    if (inReview) setReviewError('');
    else setError('');
    try {
      const result = await send(`/corrections/${item._id}`, 'DELETE', {
        expectedRevision: item.revision,
      });
      if (inReview) setReview(null);
      changed(result.message);
    } catch (failure) {
      if (inReview) setReviewError(failure.message);
      else setError(failure.message);
      setRefresh(value => value + 1);
    } finally {
      setBusy(false);
    }
  };
  const earliest = dateKey(new Date(Date.now() - 30 * 86400000));
  return (
    <section
      className="space-y-5 text-light-text dark:text-dark-text"
      aria-label="Attendance corrections"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">{admin ? 'Review requests' : 'My corrections'}</h2>
          {!admin && (
            <p className="text-sm text-light-text/65 dark:text-dark-text/65">{pending} pending</p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-2 text-sm">
            <span>Show</span>
            <select
              value={status}
              onChange={event => {
                setStatus(event.target.value);
                setPage(1);
              }}
              className={`${fieldClass} w-auto min-w-32`}
            >
              <option value="">All requests</option>
              <option value="pending">Pending</option>
              <option value="approved">Approved</option>
              <option value="rejected">Rejected</option>
              <option value="withdrawn">Withdrawn</option>
            </select>
          </label>
          {admin && (
            <button
              type="button"
              className={buttonClass}
              aria-expanded={showFilters}
              onClick={() => setShowFilters(value => !value)}
            >
              Filters{Object.keys(filters).length ? ' · active' : ''}
            </button>
          )}
          <button
            type="button"
            className={buttonClass}
            onClick={() => setRefresh(value => value + 1)}
          >
            Refresh
          </button>
        </div>
      </div>
      {!admin && (
        <form
          onSubmit={submit}
          className="space-y-4 rounded-xl border border-slate-300 p-4 dark:border-slate-600"
        >
          <h3 className="font-semibold">Request an attendance correction</h3>
          <p className="text-sm">
            Today and the previous 30 days, in IST. A missed day needs both times. Existing breaks,
            leave and holiday rules remain in effect. Paid payroll months are locked.
          </p>
          <div className="grid gap-3 sm:grid-cols-3">
            <label>
              Date (IST)
              <input
                type="date"
                required
                value={date}
                min={earliest}
                max={dateKey(new Date())}
                onChange={event => setDate(event.target.value)}
                className={fieldClass}
              />
            </label>
            <label>
              Requested check-in (IST)
              <input
                type="time"
                value={checkIn}
                onChange={event => setCheckIn(event.target.value)}
                className={fieldClass}
              />
            </label>
            <label>
              Requested checkout (IST)
              <input
                type="time"
                value={checkOut}
                onChange={event => setCheckOut(event.target.value)}
                className={fieldClass}
              />
            </label>
          </div>
          <label className="block">
            Reason
            <textarea
              required
              minLength={10}
              maxLength={1000}
              value={reason}
              onChange={event => setReason(event.target.value)}
              className={fieldClass}
            />
          </label>
          <button
            type="submit"
            disabled={busy || (!checkIn && !checkOut)}
            className={`${buttonClass} bg-primary text-white`}
          >
            {busy ? 'Submitting…' : 'Submit for admin approval'}
          </button>
        </form>
      )}
      {(showFilters || !admin) && (
        <form
          onSubmit={event => {
            event.preventDefault();
            setPage(1);
            setFilters({
              ...(from ? { from } : {}),
              ...(to ? { to } : {}),
              ...(admin && employeeId.trim() ? { employeeSearch: employeeId.trim() } : {}),
            });
          }}
          className="flex flex-wrap items-end gap-3 rounded-lg border border-slate-300 p-3 dark:border-slate-600"
        >
          {admin && (
            <label>
              Employee name, code or email
              <input
                value={employeeId}
                onChange={event => setEmployeeId(event.target.value)}
                className={fieldClass}
                placeholder="Search employees"
              />
            </label>
          )}
          <label>
            From
            <input
              type="date"
              value={from}
              onChange={event => setFrom(event.target.value)}
              className={fieldClass}
            />
          </label>
          <label>
            To
            <input
              type="date"
              value={to}
              onChange={event => setTo(event.target.value)}
              className={fieldClass}
            />
          </label>
          <button type="submit" className={buttonClass}>
            Apply filters
          </button>
          {(from || to || employeeId || Object.keys(filters).length > 0) && (
            <button
              type="button"
              className={buttonClass}
              onClick={() => {
                setFrom('');
                setTo('');
                setEmployeeId('');
                setFilters({});
                setPage(1);
              }}
            >
              Clear
            </button>
          )}
        </form>
      )}
      {error && (
        <p role="alert" className="text-red-700 dark:text-red-300">
          {error}
        </p>
      )}
      {message && (
        <p role="status" className="text-green-700 dark:text-green-300">
          {message}
        </p>
      )}
      {loading ? (
        <p role="status">Loading correction requests…</p>
      ) : !requests.length ? (
        <div className="rounded-xl border border-dashed border-slate-300 p-8 text-center dark:border-slate-600">
          <p className="font-medium">
            {status === 'pending' && !Object.keys(filters).length
              ? 'No pending corrections to review'
              : 'No correction requests found'}
          </p>
          <p className="mt-1 text-sm text-light-text/65 dark:text-dark-text/65">
            {status === 'pending' && !Object.keys(filters).length
              ? 'New employee requests will appear here.'
              : 'Try a different status or clear the filters.'}
          </p>
          {(status !== 'pending' || Object.keys(filters).length > 0) && (
            <button
              type="button"
              className="mt-3 text-sm font-medium text-primary underline"
              onClick={() => {
                setStatus('');
                setFilters({});
                setFrom('');
                setTo('');
                setEmployeeId('');
                setPage(1);
              }}
            >
              Show all requests
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {requests.map(item => (
            <article
              key={item._id}
              className="space-y-2 rounded-xl border border-slate-300 p-4 dark:border-slate-600"
            >
              <div className="flex flex-wrap justify-between gap-2">
                <h3 className="text-base font-semibold sm:text-lg">
                  {dateKey(item.date)} · {item.employee?.name || 'Employee'}{' '}
                  {item.employee?.employeeCode && `(${item.employee.employeeCode})`}
                </h3>
                <span className="font-medium capitalize">{item.status}</span>
              </div>
              <p className="break-words">{item.reason}</p>
              <p className="text-sm">
                Requested check-in:{' '}
                {item.proposed.checkInTime ? time(item.proposed.checkInTime) : 'Unchanged'} ·
                Checkout:{' '}
                {item.proposed.checkOutTime ? time(item.proposed.checkOutTime) : 'Unchanged'}
              </p>
              {item.reviewReason && <p className="text-sm">Admin response: {item.reviewReason}</p>}
              {(item.payrollLocked ||
                item.stale ||
                item.manualPayrollStatus ||
                item.conditions?.holiday ||
                item.payrollPending) && (
                <p className="text-sm text-amber-800 dark:text-amber-300">
                  {[
                    item.payrollLocked && 'Paid payroll: approval updates attendance only',
                    item.stale && 'Attendance changed: review the latest times before approval',
                    item.manualPayrollStatus && `Payroll override: ${item.manualPayrollStatus}`,
                    item.conditions?.holiday && 'Holiday rules apply',
                    item.payrollPending && 'Payroll recalculation pending',
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
              )}
              {admin ? (
                <button
                  type="button"
                  className={buttonClass}
                  onClick={() => {
                    setReview(item);
                    setReviewReason('');
                    setReviewError('');
                  }}
                >
                  Review details
                </button>
              ) : (
                item.status === 'pending' && (
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={busy}
                      className={buttonClass}
                      onClick={async () => {
                        setBusy(true);
                        setError('');
                        try {
                          const data = await send(`/corrections/${item._id}/withdraw`, 'PATCH', {
                            expectedRevision: item.revision,
                          });
                          changed(data.message);
                        } catch (failure) {
                          setError(failure.message);
                        } finally {
                          setBusy(false);
                        }
                      }}
                    >
                      Withdraw request
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      className={buttonClass}
                      onClick={() => deleteRequest(item)}
                    >
                      Delete request
                    </button>
                  </div>
                )
              )}
            </article>
          ))}
        </div>
      )}
      {total > 25 && (
        <div className="flex items-center gap-3">
          <button
            type="button"
            disabled={page <= 1 || loading}
            className={buttonClass}
            onClick={() => setPage(value => value - 1)}
          >
            Previous
          </button>
          <p>
            Page {page} · {total} requests
          </p>
          <button
            type="button"
            disabled={page * 25 >= total || loading}
            className={buttonClass}
            onClick={() => setPage(value => value + 1)}
          >
            Next
          </button>
        </div>
      )}
      {review && (
        <AttendanceDialog
          label="Review attendance correction"
          onClose={() => setReview(null)}
          busy={busy}
          wide
        >
          <section className="max-h-[90dvh] space-y-4 overflow-auto rounded-xl bg-white p-5 text-slate-900 dark:bg-slate-900 dark:text-white">
            <div className="flex justify-between gap-3">
              <h2 className="text-xl font-semibold">Review correction · {dateKey(review.date)}</h2>
              <button
                type="button"
                disabled={busy}
                className={buttonClass}
                onClick={() => setReview(null)}
              >
                Close
              </button>
            </div>
            <p>
              {review.employee?.name} · {review.employee?.employeeCode} · {review.employee?.email}
            </p>
            <p className="break-words">{review.reason}</p>
            <div className="hidden overflow-x-auto sm:block">
              <table className="w-full text-left">
                <thead>
                  <tr>
                    <th className="p-2">Punch</th>
                    <th className="p-2">At request</th>
                    <th className="p-2">Current</th>
                    <th className="p-2">Requested</th>
                  </tr>
                </thead>
                <tbody>
                  {punchFields.map(([field, label]) => (
                    <tr key={field}>
                      <th className="p-2">{label}</th>
                      <td className="p-2">{time(review.before?.[field])}</td>
                      <td className="p-2">{time(review.current?.[field])}</td>
                      <td className="p-2">
                        {review.proposed[field] ? time(review.proposed[field]) : 'Unchanged'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="space-y-3 sm:hidden">
              {punchFields.map(([field, label]) => (
                <div key={field} className="rounded-lg border p-3">
                  <h3 className="text-base font-semibold">{label}</h3>
                  <dl className="mt-2 space-y-2 text-sm">
                    <div>
                      <dt className="text-slate-500 dark:text-slate-300">At request</dt>
                      <dd>{time(review.before?.[field])}</dd>
                    </div>
                    <div>
                      <dt className="text-slate-500 dark:text-slate-300">Current</dt>
                      <dd>{time(review.current?.[field])}</dd>
                    </div>
                    <div>
                      <dt className="font-semibold text-primary dark:text-sky-300">Requested</dt>
                      <dd className="font-semibold">
                        {review.proposed[field] ? time(review.proposed[field]) : 'Unchanged'}
                      </dd>
                    </div>
                  </dl>
                </div>
              ))}
            </div>
            <p>
              Recorded break: {Math.round((review.current?.totalRecessDuration || 0) / 60000)}{' '}
              minutes. Leave, holiday and manual payroll rules are preserved.
            </p>
            {review.currentAttendanceId || review.attendance ? (
              <CheckInProof attendanceId={review.currentAttendanceId || review.attendance} />
            ) : (
              <p>Missed day: approval creates a manual record without camera or GPS evidence.</p>
            )}
            {review.payrollLocked && (
              <p role="status">
                This month’s payroll is paid. Approval updates attendance and its audit history; the
                paid payroll amount stays locked.
              </p>
            )}
            {review.stale && (
              <p role="status">
                Attendance changed after submission. Review the current times above before approving
                the requested correction.
              </p>
            )}
            {review.status === 'pending' && (
              <>
                <label className="block">
                  Admin response (required for rejection)
                  <textarea
                    value={reviewReason}
                    maxLength={1000}
                    onChange={event => setReviewReason(event.target.value)}
                    className={fieldClass}
                  />
                </label>
                <div className="flex flex-wrap gap-3">
                  <button
                    type="button"
                    className={`${buttonClass} bg-primary text-white`}
                    disabled={busy}
                    onClick={() => decide('approved')}
                  >
                    Approve requested times
                  </button>
                  <button
                    type="button"
                    className={buttonClass}
                    disabled={busy || reviewReason.trim().length < 10}
                    onClick={() => decide('rejected')}
                  >
                    Reject with reason
                  </button>
                  <button
                    type="button"
                    className={buttonClass}
                    disabled={busy}
                    onClick={() => deleteRequest(review, true)}
                  >
                    Delete pending request
                  </button>
                </div>
              </>
            )}
            {reviewError && (
              <p role="alert" className="text-red-700 dark:text-red-300">
                {reviewError}
              </p>
            )}
          </section>
        </AttendanceDialog>
      )}
    </section>
  );
}

export function CorrectionPendingBadge() {
  const [count, setCount] = useState(null);
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    const controller = new window.AbortController();
    let timer;
    let inFlight = false;
    const load = async () => {
      clearTimeout(timer);
      if (document.hidden || controller.signal.aborted || inFlight) return;
      inFlight = true;
      try {
        const response = await fetch(`${base}/corrections?status=pending&limit=1`, {
          headers: auth(),
          signal: controller.signal,
        });
        if (response.ok) {
          const data = await response.json();
          if (!controller.signal.aborted) setCount(data.pendingCount);
        }
      } catch {
        /* Keep the last known count while offline. */
      } finally {
        inFlight = false;
        if (!controller.signal.aborted && !document.hidden) timer = setTimeout(load, 60000);
      }
    };
    const updated = () => setRefresh(value => value + 1);
    document.addEventListener('visibilitychange', load);
    window.addEventListener('attendanceCorrectionsUpdated', updated);
    load();
    return () => {
      controller.abort();
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', load);
      window.removeEventListener('attendanceCorrectionsUpdated', updated);
    };
  }, [refresh]);
  return count === null ? null : (
    <span
      aria-live="polite"
      className="ml-2 rounded-full bg-amber-100 px-2 py-1 text-xs text-amber-900"
    >
      {count} pending
    </span>
  );
}
