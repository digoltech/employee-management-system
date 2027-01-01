import React, { useEffect, useState } from 'react';

const format = value =>
  value == null
    ? 'Not recorded'
    : typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(value)
      ? new Date(value).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }) + ' IST'
      : String(value);
const fieldLabels = {
  checkInTime: 'Check-in',
  checkOutTime: 'Checkout',
  totalRecessDuration: 'Break duration',
  totalWorkingTime: 'Worked time',
  manualPayrollStatus: 'Payroll override',
  lateCheckIn: 'Late arrival',
  halfDay: 'Half day',
};
const fieldValue = (key, value) =>
  value == null
    ? 'Not recorded'
    : key === 'totalRecessDuration'
      ? `${Math.round(Number(value) / 60000)} minutes`
      : key === 'totalWorkingTime'
        ? `${value} minutes`
        : typeof value === 'boolean'
          ? value
            ? 'Yes'
            : 'No'
          : format(value);
export default function AttendanceAudit({ attendanceId }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [page, setPage] = useState(1);
  useEffect(() => {
    const controller = new window.AbortController();
    const load = async () => {
      try {
        const response = await fetch(
          `${import.meta.env.VITE_BACKEND_URL}/attendance/${attendanceId}/audit?page=${page}&limit=25`,
          {
            headers: { Authorization: `Bearer ${localStorage.getItem('token')}` },
            signal: controller.signal,
          }
        );
        const result = await response.json();
        if (!response.ok) throw new Error(result.message);
        if (!controller.signal.aborted) setData(result);
      } catch (failure) {
        if (!controller.signal.aborted) setError(failure.message);
      }
    };
    load();
    return () => controller.abort();
  }, [attendanceId, page]);
  return (
    <section className="space-y-3 border-t pt-4" aria-label="Attendance change history">
      <h3 className="font-semibold">Change history</h3>
      {error && <p role="alert">{error}</p>}
      {!data && !error && <p role="status">Loading history…</p>}
      {data?.originalPunches && (
        <p className="text-sm">
          {data.originalPunches.description}. Original camera evidence remains unchanged.
        </p>
      )}
      {data?.events.map(event => (
        <article key={event._id} className="rounded-ctl border p-3 text-sm">
          <p className="font-semibold">
            {event.action.replaceAll('_', ' ')} · {format(event.at)}
          </p>
          <p>Changed by: {event.actorLabel || event.actorRole}</p>
          <p className="break-words">{event.reason}</p>
          {event.action === 'attendance_changed' && (
            <dl className="mt-2 space-y-1">
              {[
                'checkInTime',
                'checkOutTime',
                'totalRecessDuration',
                'totalWorkingTime',
                'manualPayrollStatus',
                'lateCheckIn',
                'halfDay',
              ]
                .filter(
                  key => JSON.stringify(event.before?.[key]) !== JSON.stringify(event.after?.[key])
                )
                .map(key => (
                  <div key={key}>
                    <dt className="font-medium">{fieldLabels[key]}</dt>
                    <dd>
                      {fieldValue(key, event.before?.[key])} → {fieldValue(key, event.after?.[key])}
                    </dd>
                  </div>
                ))}
            </dl>
          )}
        </article>
      ))}
      {data && !data.total && (
        <p className="text-sm">No recorded corrections for this attendance.</p>
      )}
      {data && data.total > 25 && (
        <div className="flex gap-3">
          <button
            type="button"
            disabled={page === 1}
            onClick={() => setPage(value => value - 1)}
            className="min-h-11 rounded border px-3"
          >
            Previous
          </button>
          <span>Page {page}</span>
          <button
            type="button"
            disabled={page * 25 >= data.total}
            onClick={() => setPage(value => value + 1)}
            className="min-h-11 rounded border px-3"
          >
            Next
          </button>
        </div>
      )}
    </section>
  );
}
