import React, { useEffect, useState } from 'react';

import SelfieCheckIn from '../components/selfieCheckIn';

export default function MobileCheckIn() {
  const [credential] = useState(() => window.location.hash.slice(1));
  const [employee, setEmployee] = useState(null);
  const [complete, setComplete] = useState(null);
  const [error, setError] = useState('');
  const [closed, setClosed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    window.history.replaceState(null, '', window.location.pathname);
    if (!/^[A-Za-z0-9_-]{43}$/.test(credential)) {
      setError('Scan a new QR from your signed-in PC. This link has no valid check-in credential.');
      return undefined;
    }
    const controller = new window.AbortController();
    const load = async () => {
      setError('');
      try {
        const response = await fetch(
          `${import.meta.env.VITE_BACKEND_URL}/attendance/mobile-handoff/status`,
          {
            headers: { Authorization: `CheckIn ${credential}` },
            signal: controller.signal,
          }
        );
        const result = await response.json();
        if (!response.ok) throw new Error(result.message || 'Unable to validate QR. Please retry.');
        if (controller.signal.aborted) return;
        if (result.checkedIn) setComplete(result);
        else setEmployee(result.employee);
      } catch (failure) {
        if (!controller.signal.aborted)
          setError(failure.message || 'Unable to validate QR. Please retry.');
      }
    };
    load();
    return () => controller.abort();
  }, [credential, attempt]);

  return (
    <div className="flex min-h-dvh flex-col items-center justify-center bg-slate-100 px-4 py-6 text-slate-900 dark:bg-slate-950 dark:text-white">
      <p className="mb-4 text-sm font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300">
        Employee attendance
      </p>
      {error ? (
        <section
          role="alert"
          className="w-full max-w-md rounded-card bg-white p-6 shadow dark:bg-slate-900"
        >
          <h1 className="text-xl font-semibold">Unable to open check-in</h1>
          <p className="my-4">{error}</p>
          <button
            type="button"
            className="min-h-11 rounded-ctl border px-4"
            onClick={() => setAttempt(value => value + 1)}
          >
            Retry
          </button>
          <p className="mt-3 text-sm">
            If the QR expired or was replaced, generate a new one on your PC and scan again.
          </p>
        </section>
      ) : complete ? (
        <section
          role="status"
          className="w-full max-w-md rounded-card bg-white p-6 shadow dark:bg-slate-900"
        >
          <h1 className="text-2xl font-semibold">You’re checked in</h1>
          {complete.checkInTime && (
            <p className="mt-3">
              {new Date(complete.checkInTime).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}{' '}
              IST
            </p>
          )}
          <p className="mt-3">
            Your attendance is saved. You can close this page; your PC will update automatically.
          </p>
        </section>
      ) : closed ? (
        <p>Check-in closed. Scan the current QR on your PC to start again.</p>
      ) : employee ? (
        <SelfieCheckIn
          credential={credential}
          employee={employee}
          autoStart
          embedded
          onClose={() => setClosed(true)}
          onSuccess={result => setComplete(result)}
        />
      ) : (
        <p role="status">Validating your check-in QR…</p>
      )}
    </div>
  );
}
