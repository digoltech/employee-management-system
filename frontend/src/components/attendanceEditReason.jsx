import React, { useEffect, useRef, useState } from 'react';

import AttendanceDialog from './attendanceDialog';

export function useAttendanceEditReason() {
  const pending = useRef(null);
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const finish = value => {
    pending.current?.(value);
    pending.current = null;
    setOpen(false);
  };
  useEffect(
    () => () => {
      pending.current?.(null);
    },
    []
  );
  const requestReason = () =>
    new Promise(resolve => {
      pending.current?.(null);
      pending.current = resolve;
      setReason('');
      setOpen(true);
    });
  const reasonDialog = open && (
    <AttendanceDialog label="Reason for attendance change" onClose={() => finish(null)}>
      <form
        onSubmit={event => {
          event.preventDefault();
          finish(reason.trim());
        }}
        className="space-y-4 rounded-card bg-white p-5 text-slate-900 dark:bg-slate-900 dark:text-white"
      >
        <h2 className="text-xl font-semibold">Reason for attendance change (optional)</h2>
        <p className="text-sm">
          Add a reason if it helps explain this change. The original and updated values are recorded
          in the attendance audit history either way.
        </p>
        <label className="block">
          Reason (optional)
          <textarea
            maxLength={1000}
            value={reason}
            onChange={event => setReason(event.target.value)}
            className="mt-2 min-h-24 w-full rounded-ctl border bg-transparent p-3"
          />
        </label>
        <div className="flex gap-3">
          <button
            type="button"
            className="min-h-11 rounded border px-4"
            onClick={() => finish(null)}
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={reason.trim().length > 0 && reason.trim().length < 10}
            className="min-h-11 rounded bg-primary px-4 text-white disabled:opacity-50"
          >
            {reason.trim() ? 'Save change with reason' : 'Save without reason'}
          </button>
        </div>
      </form>
    </AttendanceDialog>
  );
  return { requestReason, reasonDialog };
}
