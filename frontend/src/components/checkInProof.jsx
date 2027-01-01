import React, { useEffect, useState } from 'react';

import AttendanceAudit from './attendanceAudit';
import AttendanceDialog from './attendanceDialog';

const IST = 'Asia/Kolkata';

function ProofDetails({ attendanceId, onClose }) {
  const [proof, setProof] = useState(null);
  const [photo, setPhoto] = useState('');
  const [error, setError] = useState('');
  const [zoom, setZoom] = useState(1);
  useEffect(() => {
    const controller = new window.AbortController();
    let url;
    let active = true;
    const load = async () => {
      const options = {
        headers: { Authorization: `Bearer ${localStorage.getItem('token')}` },
        signal: controller.signal,
      };
      const endpoint = `${import.meta.env.VITE_BACKEND_URL}/attendance/${attendanceId}/evidence`;
      try {
        const response = await fetch(endpoint, options);
        const data = await response.json();
        if (!response.ok) throw new Error(data.message);
        if (!active) return;
        setProof(data);
        if (data.status === 'available') {
          const image = await fetch(`${endpoint}/image`, options);
          if (!image.ok)
            throw new Error('Photo unavailable. The attendance details below are retained.');
          const blob = await image.blob();
          if (!active) return;
          url = URL.createObjectURL(blob);
          setPhoto(url);
        }
      } catch (failure) {
        if (active) setError(failure.message);
      }
    };
    load();
    return () => {
      active = false;
      controller.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [attendanceId]);

  const location = proof?.location;
  const hasLocation = Number.isFinite(location?.latitude) && Number.isFinite(location?.longitude);
  return (
    <AttendanceDialog label="Check-in proof" onClose={onClose} wide>
      <section className="max-h-[94dvh] w-full overflow-y-auto rounded-card border border-slate-200 bg-white p-4 text-gray-900 shadow-2xl dark:border-slate-700 dark:bg-gray-900 dark:text-white sm:p-6">
        <div className="flex items-center justify-between gap-4">
          <h2 className="text-xl font-semibold">Check-in proof</h2>
          <button
            type="button"
            onClick={onClose}
            className="min-h-11 rounded-ctl border px-4 py-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
          >
            Close
          </button>
        </div>
        {!proof && !error && (
          <p role="status" className="my-4">
            Loading proof…
          </p>
        )}
        {error && (
          <p role="alert" className="my-3 text-red-600">
            {error}
          </p>
        )}
        <div className="mt-4 grid min-w-0 gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
          <div className="min-w-0 rounded-card border border-slate-200 bg-slate-100 p-3 dark:border-slate-700 dark:bg-slate-950">
            {photo ? (
              <>
                <div
                  className="mb-3 flex flex-wrap items-center gap-2"
                  aria-label="Photo zoom controls"
                >
                  <button
                    type="button"
                    onClick={() => setZoom(1)}
                    className="min-h-11 rounded-ctl border bg-white px-3 text-slate-900"
                  >
                    Fit / reset
                  </button>
                  <button
                    type="button"
                    aria-label="Zoom out"
                    disabled={zoom <= 1}
                    onClick={() => setZoom(value => Math.max(1, value - 0.5))}
                    className="min-h-11 min-w-11 rounded-ctl border bg-white text-slate-900 disabled:opacity-40"
                  >
                    −
                  </button>
                  <output className="min-w-12 text-center text-sm" aria-live="polite">
                    {Math.round(zoom * 100)}%
                  </output>
                  <button
                    type="button"
                    aria-label="Zoom in"
                    disabled={zoom >= 4}
                    onClick={() => setZoom(value => Math.min(4, value + 0.5))}
                    className="min-h-11 min-w-11 rounded-ctl border bg-white text-slate-900 disabled:opacity-40"
                  >
                    +
                  </button>
                </div>
                <div
                  tabIndex={0}
                  role="region"
                  aria-label="Check-in photo; scroll to view when enlarged"
                  className="h-[55dvh] overflow-auto rounded-ctl bg-slate-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary lg:h-[65dvh]"
                >
                  <div
                    className="flex min-h-full items-start justify-center"
                    style={{ width: `${zoom * 100}%`, height: `${zoom * 100}%` }}
                  >
                    <img
                      src={photo}
                      alt="Saved check-in selfie with identity, time and GPS stamp"
                      className="h-full w-full object-contain"
                    />
                  </div>
                </div>
              </>
            ) : (
              <p
                role="status"
                className="flex min-h-48 items-center justify-center p-6 text-center text-sm text-slate-600 dark:text-slate-300"
              >
                {proof?.status === 'expired'
                  ? 'Selfie retention period ended'
                  : proof?.status === 'legacy'
                    ? 'No selfie recorded'
                    : proof && error
                      ? 'Photo unavailable'
                      : 'Loading photo…'}
              </p>
            )}
          </div>
          {proof && (
            <div className="min-w-0 space-y-4 rounded-card border border-slate-200 p-4 text-sm dark:border-slate-700">
              <h3 className="text-base font-semibold">Attendance details</h3>
              {proof.corrected && (
                <div className="rounded-ctl bg-amber-50 p-3 text-amber-900 dark:bg-amber-950 dark:text-amber-200">
                  <p>Attendance corrected · revision {proof.revision}</p>
                  <p>The image shows original capture evidence.</p>
                  <p>
                    Effective check-in:{' '}
                    {new Date(proof.effectiveCheckInTime).toLocaleString('en-IN', {
                      timeZone: IST,
                    })}{' '}
                    IST
                  </p>
                  {proof.effectiveCheckOutTime && (
                    <p>
                      Effective checkout:{' '}
                      {new Date(proof.effectiveCheckOutTime).toLocaleString('en-IN', {
                        timeZone: IST,
                      })}{' '}
                      IST
                    </p>
                  )}
                </div>
              )}
              {proof.source === 'admin_manual' && (
                <p>Manual attendance: no camera evidence was captured.</p>
              )}
              {proof.identity?.name && (
                <p className="break-words text-lg font-semibold">{proof.identity.name}</p>
              )}
              {proof.identity?.employeeCode && (
                <p className="break-all">Employee: {proof.identity.employeeCode}</p>
              )}
              {proof.identity?.email && <p className="break-all">Email: {proof.identity.email}</p>}
              <p>
                Check-in:{' '}
                {new Date(proof.acceptedAt || proof.checkInTime).toLocaleString('en-IN', {
                  timeZone: IST,
                })}{' '}
                IST
              </p>
              {proof.capturedAt && (
                <p>
                  Captured: {new Date(proof.capturedAt).toLocaleString('en-IN', { timeZone: IST })}{' '}
                  IST
                </p>
              )}
              {hasLocation && (
                <>
                  <p>
                    GPS: {location.latitude}, {location.longitude}
                  </p>
                  <p
                    className={location.accuracy > 100 ? 'text-amber-700 dark:text-amber-300' : ''}
                  >
                    Accuracy:{' '}
                    {Number.isFinite(location.accuracy)
                      ? `±${Math.round(location.accuracy)} m`
                      : 'Not recorded'}
                  </p>
                  {location.accuracy > 100 && (
                    <p className="text-amber-700 dark:text-amber-300">
                      Low GPS accuracy — this location is approximate.
                    </p>
                  )}
                  <a
                    href={`https://www.google.com/maps?q=${location.latitude},${location.longitude}`}
                    target="_blank"
                    rel="noreferrer"
                    className="block text-primary underline"
                  >
                    View location on map
                  </a>
                </>
              )}
              {proof.status === 'expired' && (
                <p>Selfie deleted after 90 days. Attendance time and location are retained.</p>
              )}
              {proof.status === 'legacy' && (
                <p>No selfie was recorded for this historical attendance.</p>
              )}
              {proof.status === 'available' && (
                <p>
                  Photo available until{' '}
                  {new Date(proof.expiresAt).toLocaleDateString('en-IN', {
                    timeZone: IST,
                  })}
                  .
                </p>
              )}
            </div>
          )}
        </div>
        <AttendanceAudit attendanceId={attendanceId} />
      </section>
    </AttendanceDialog>
  );
}

export default function CheckInProof({ attendanceId }) {
  const [open, setOpen] = useState(false);
  if (!/^[a-f0-9]{24}$/i.test(attendanceId || '')) return null;
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="text-primary underline">
        View check-in proof
      </button>
      {open && <ProofDetails attendanceId={attendanceId} onClose={() => setOpen(false)} />}
    </>
  );
}
