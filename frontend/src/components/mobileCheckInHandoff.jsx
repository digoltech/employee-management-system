import React, { useEffect, useRef, useState } from 'react';

export default function MobileCheckInHandoff({ onCheckedIn }) {
  const [qr, setQr] = useState('');
  const [message, setMessage] = useState('');
  const [handoff, setHandoff] = useState(null);
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(Date.now());
  const [checkedIn, setCheckedIn] = useState(false);
  const generating = useRef(false);
  const mounted = useRef(false);
  const callback = useRef(onCheckedIn);
  callback.current = onCheckedIn;
  const link = handoff ? `${window.location.origin}/mobile-check-in#${handoff.token}` : '';
  const remaining = handoff
    ? Math.max(0, Math.ceil((new Date(handoff.expiresAt).getTime() - now - handoff.offset) / 1000))
    : 0;
  const generate = async () => {
    if (generating.current) return;
    generating.current = true;
    setBusy(true);
    setMessage('');
    setQr('');
    setHandoff(null);
    const startedAt = Date.now();
    try {
      const response = await fetch(
        `${import.meta.env.VITE_BACKEND_URL}/attendance/mobile-handoff`,
        {
          method: 'POST',
          headers: { Authorization: `Bearer ${localStorage.getItem('token')}` },
        }
      );
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || 'Unable to generate QR. Please retry.');
      if (!mounted.current) return;
      setNow(Date.now());
      if (result.checkedIn) {
        setCheckedIn(true);
        callback.current();
      } else {
        setHandoff({
          ...result,
          offset: new Date(result.serverTime).getTime() - (startedAt + Date.now()) / 2,
        });
      }
    } catch (failure) {
      if (mounted.current) setMessage(failure.message || 'Unable to generate QR. Please retry.');
    } finally {
      generating.current = false;
      if (mounted.current) setBusy(false);
    }
  };

  useEffect(() => {
    mounted.current = true;
    generate();
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => {
      mounted.current = false;
      clearInterval(timer);
    };
    // Generate only when this handoff screen opens or the employee explicitly regenerates.
  }, []);

  useEffect(() => {
    if (!link) return undefined;
    let active = true;
    import('qrcode')
      .then(async module => {
        const url = await module.default.toDataURL(link, { width: 220, margin: 2 });
        if (active) setQr(url);
        return url;
      })
      .catch(() => {
        if (active) setMessage('QR unavailable. Use Copy mobile link or generate a new QR.');
      });
    return () => {
      active = false;
    };
  }, [link]);

  useEffect(() => {
    if (!handoff || checkedIn) return undefined;
    let active = true;
    let complete = false;
    let inFlight = false;
    let timer;
    let failures = 0;
    const expiresAt = new Date(handoff.expiresAt).getTime();
    const controller = new window.AbortController();
    const check = async () => {
      clearTimeout(timer);
      if (!active || complete || inFlight || Date.now() + handoff.offset >= expiresAt) return;
      if (document.hidden) return;
      inFlight = true;
      let delay = 5000;
      try {
        const response = await fetch(`${import.meta.env.VITE_BACKEND_URL}/attendance/status`, {
          headers: { Authorization: `Bearer ${localStorage.getItem('token')}` },
          signal: controller.signal,
        });
        if (response.ok) {
          failures = 0;
          const { data } = await response.json();
          if (active && data?.checkInTime) {
            complete = true;
            setCheckedIn(true);
            setHandoff(null);
            setQr('');
            callback.current();
          }
        } else if (response.status !== 404) {
          failures += 1;
          const retryAfter = response.headers.get('Retry-After');
          const retryMs = retryAfter
            ? /^\d+$/.test(retryAfter)
              ? Number(retryAfter) * 1000
              : Date.parse(retryAfter) - Date.now()
            : 0;
          delay = Math.max(
            Math.min(30000, 5000 * 2 ** failures),
            Number.isFinite(retryMs) ? retryMs : 0
          );
        }
      } catch {
        failures += 1;
        delay = Math.min(30000, 5000 * 2 ** failures);
      } finally {
        inFlight = false;
        if (active && !complete && !document.hidden && Date.now() + handoff.offset < expiresAt)
          timer = setTimeout(check, delay);
      }
    };
    timer = setTimeout(check, 5000);
    document.addEventListener('visibilitychange', check);
    return () => {
      active = false;
      controller.abort();
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', check);
    };
  }, [handoff, checkedIn]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setMessage('Link copied.');
    } catch {
      setMessage('Select and copy the link below.');
    }
  };

  return (
    <section className="my-5 rounded-card border border-light-border bg-light-card p-5 text-light-text dark:border-dark-border dark:bg-dark-card dark:text-dark-text">
      <h2 className="text-xl font-semibold">
        {checkedIn ? 'You’re checked in' : 'Scan to check in on your phone'}
      </h2>
      {!checkedIn && (
        <>
          <p className="my-2">
            No mobile login needed. Scan, allow camera and location, then capture, review and submit
            your selfie.
          </p>
          {qr && remaining > 0 && (
            <div className="my-4 inline-block rounded-card border border-slate-200 bg-white p-3 shadow-sm">
              <img
                src={qr}
                width="220"
                height="220"
                alt="QR code to open mobile attendance check-in"
              />
            </div>
          )}
          {handoff && (
            <p className="mb-3 text-sm font-medium" role="status">
              {remaining > 0
                ? `Expires in ${Math.floor(remaining / 60)}:${String(remaining % 60).padStart(2, '0')}`
                : 'QR expired. Generate a new one to continue.'}
            </p>
          )}
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={generate}
              disabled={busy}
              className="min-h-11 rounded-ctl bg-primary px-4 py-2 text-white disabled:opacity-50"
            >
              {busy ? 'Generating QR…' : 'Generate new QR'}
            </button>
            <button
              type="button"
              onClick={copy}
              disabled={!link || remaining <= 0 || busy}
              className="min-h-11 rounded-ctl border px-4 py-2 disabled:opacity-50"
            >
              Copy mobile link
            </button>
          </div>
          <p className="mt-3 text-sm text-slate-600 dark:text-slate-300">
            Personal, single-use QR for today. Keep it private. Generating a new QR replaces the
            previous one.
          </p>
        </>
      )}
      <p role="status" className="mt-2 text-sm">
        {message}
      </p>
    </section>
  );
}
