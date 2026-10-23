import React, { useEffect, useRef, useState } from 'react';

export default function MobileCheckInHandoff({ onCheckedIn }) {
  const [qr, setQr] = useState('');
  const [message, setMessage] = useState('');
  const callback = useRef(onCheckedIn);
  callback.current = onCheckedIn;
  const link = `${window.location.origin}/employee/dashboard/attendance`;

  useEffect(() => {
    let active = true;
    import('qrcode')
      .then(async module => {
        const url = await module.default.toDataURL(link, { width: 220, margin: 2 });
        if (active) setQr(url);
        return url;
      })
      .catch(() => {
        if (active) setMessage('QR unavailable. Use the link below.');
      });
    return () => {
      active = false;
    };
  }, [link]);

  useEffect(() => {
    let active = true;
    let complete = false;
    let inFlight = false;
    const controller = new window.AbortController();
    const check = async () => {
      if (!active || complete || document.hidden || inFlight) return;
      inFlight = true;
      try {
        const response = await fetch(`${import.meta.env.VITE_BACKEND_URL}/attendance/status`, {
          headers: { Authorization: `Bearer ${localStorage.getItem('token')}` },
          signal: controller.signal,
        });
        if (response.ok) {
          const { data } = await response.json();
          if (active && data?.checkInTime) {
            complete = true;
            callback.current();
          }
        }
      } catch {
        /* Keep handoff available while offline. */
      } finally {
        inFlight = false;
      }
    };
    const interval = setInterval(check, 5000);
    document.addEventListener('visibilitychange', check);
    return () => {
      active = false;
      controller.abort();
      clearInterval(interval);
      document.removeEventListener('visibilitychange', check);
    };
  }, []);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setMessage('Link copied.');
    } catch {
      setMessage('Select and copy the link below.');
    }
  };

  return (
    <section className="my-5 rounded-xl border border-light-border bg-light-card p-5 text-light-text dark:border-dark-border dark:bg-dark-card dark:text-dark-text">
      <h2 className="text-xl font-semibold">Open on your mobile to check in</h2>
      <p className="my-2">
        Scan this QR code, sign in on your phone, and take a selfie with location enabled. This
        screen updates after check-in.
      </p>
      {qr && (
        <img src={qr} width="220" height="220" alt="QR code to open mobile attendance check-in" />
      )}
      <a href={link} className="my-2 block break-all text-primary underline">
        {link}
      </a>
      <button type="button" onClick={copy} className="rounded border px-4 py-2">
        Copy mobile link
      </button>
      <p role="status" className="mt-2 text-sm">
        {message}
      </p>
    </section>
  );
}
