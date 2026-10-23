import React, { useEffect, useState } from 'react';

import AttendanceDialog from './attendanceDialog';

function ProofDetails({ attendanceId, onClose }) {
  const [proof, setProof] = useState(null);
  const [photo, setPhoto] = useState('');
  const [error, setError] = useState('');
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
    <AttendanceDialog label="Check-in proof" onClose={onClose}>
      <section className="max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-xl bg-white p-5 text-gray-900 dark:bg-gray-900 dark:text-white">
        <div className="flex items-center justify-between gap-4">
          <h2 className="text-xl font-semibold">Check-in proof</h2>
          <button type="button" onClick={onClose} className="rounded border px-3 py-2">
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
        {photo && (
          <img
            src={photo}
            alt="Saved check-in selfie with time and GPS stamp"
            className="my-4 max-h-[55dvh] w-full object-contain"
          />
        )}
        {proof && (
          <div className="my-3 space-y-2 text-sm">
            <p>
              Check-in:{' '}
              {new Date(proof.acceptedAt || proof.checkInTime).toLocaleString('en-IN', {
                timeZone: 'Asia/Kolkata',
              })}{' '}
              IST
            </p>
            {hasLocation && (
              <>
                <p>
                  GPS: {location.latitude}, {location.longitude}
                </p>
                <p>
                  Accuracy:{' '}
                  {Number.isFinite(location.accuracy)
                    ? `±${Math.round(location.accuracy)} m`
                    : 'Not recorded'}
                </p>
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
                  timeZone: 'Asia/Kolkata',
                })}
                .
              </p>
            )}
          </div>
        )}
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
