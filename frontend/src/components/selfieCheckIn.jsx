/* global FormData */
/* eslint-disable import/order -- simple-import-sort groups relative imports together. */
import React, { useEffect, useRef, useState } from 'react';

import {
  cameraJpeg,
  evidenceIsFresh,
  requestFreshLocation,
  stopCamera,
} from '../utils/selfieCapture';
import AttendanceDialog from './attendanceDialog';

const headers = () => ({ Authorization: `Bearer ${localStorage.getItem('token')}` });
const baseUrl = import.meta.env.VITE_BACKEND_URL;

const cameraError = error => {
  if (error.name === 'NotAllowedError')
    return 'Camera permission denied. Allow camera access for this site in browser settings, then retry.';
  if (error.name === 'NotFoundError')
    return 'No camera found. Open this page on a phone with a front camera.';
  if (error.name === 'NotReadableError')
    return 'Camera is busy. Close other apps using it and retry.';
  return error.message || 'Could not open the camera. Please retry.';
};

export default function SelfieCheckIn({
  onClose,
  onSuccess,
  credential,
  autoStart = false,
  employee,
  embedded = false,
}) {
  const requestHeaders = () =>
    credential ? { Authorization: `CheckIn ${credential}` } : headers();
  const endpoint = credential ? `${baseUrl}/attendance/mobile-handoff` : `${baseUrl}/attendance`;
  const initialLocation = useRef(null);
  const autoStarted = useRef(false);
  const video = useRef(null);
  const stream = useRef(null);
  const mounted = useRef(true);
  const busyRef = useRef(false);
  const [session, setSession] = useState(null);
  const [capture, setCapture] = useState(null);
  const [preview, setPreview] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [now, setNow] = useState(Date.now());
  const [cameraReady, setCameraReady] = useState(false);
  const [locationStatus, setLocationStatus] = useState(
    'Location will be requested with your camera.'
  );

  useEffect(() => {
    mounted.current = true;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    const hide = () => {
      if (document.hidden) {
        stopCamera(stream.current);
        stream.current = null;
        setCameraReady(false);
      }
    };
    document.addEventListener('visibilitychange', hide);
    return () => {
      mounted.current = false;
      stopCamera(stream.current);
      clearInterval(timer);
      document.removeEventListener('visibilitychange', hide);
    };
  }, []);

  useEffect(() => {
    if (!capture) {
      setPreview('');
      return undefined;
    }
    const url = URL.createObjectURL(capture.blob);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [capture]);

  const start = async () => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setError('');
    setCapture(null);
    setCameraReady(false);
    stopCamera(stream.current);
    try {
      if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia)
        throw new Error(
          'Camera check-in needs HTTPS. Open the secure company site in your phone browser.'
        );
      const startedAt = Date.now();
      const response = await fetch(`${endpoint}/checkin-session`, {
        method: 'POST',
        headers: requestHeaders(),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message);
      const offset = new Date(result.serverTime).getTime() - (startedAt + Date.now()) / 2;
      if (!mounted.current) return;
      setSession({ ...result, offset });
      setLocationStatus('Getting a fresh GPS fix…');
      initialLocation.current = requestFreshLocation(offset)
        .then(location => {
          if (mounted.current)
            setLocationStatus(`GPS ready · accuracy ±${Math.round(location.accuracy)} m`);
          return location;
        })
        .catch(failure => {
          if (mounted.current) setLocationStatus(failure.message);
          return null;
        });
      const media = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: 'user', width: { ideal: 960 }, height: { ideal: 1280 } },
      });
      if (!mounted.current || document.hidden) {
        stopCamera(media);
        return;
      }
      stream.current = media;
      video.current.srcObject = media;
      await video.current.play();
      setCameraReady(true);
    } catch (failure) {
      stopCamera(stream.current);
      stream.current = null;
      if (mounted.current) setError(cameraError(failure));
    } finally {
      busyRef.current = false;
      if (mounted.current) setBusy(false);
    }
  };

  useEffect(() => {
    if (autoStart && !autoStarted.current) {
      autoStarted.current = true;
      start();
    }
    // Only bootstrap once; explicit retries use the latest start handler.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoStart]);

  const takePhoto = async () => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setError('');
    try {
      const initial = await initialLocation.current;
      const age = initial
        ? Date.now() + session.offset - new Date(initial.locationObservedAt).getTime()
        : Infinity;
      const location =
        age >= -5000 && age < 15000 ? initial : await requestFreshLocation(session.offset);
      if (!mounted.current || !stream.current?.active || document.hidden)
        throw new Error('Camera was paused. Open the camera again.');
      const blob = await cameraJpeg(video.current);
      const evidence = {
        ...location,
        blob,
        capturedAt: new Date(Date.now() + session.offset).toISOString(),
      };
      if (!mounted.current) return;
      setCapture(evidence);
      stopCamera(stream.current);
      stream.current = null;
      setCameraReady(false);
    } catch (failure) {
      if (mounted.current) setError(failure.message);
    } finally {
      busyRef.current = false;
      if (mounted.current) setBusy(false);
    }
  };

  const submit = async () => {
    if (busyRef.current) return;
    if (!evidenceIsFresh(capture, Date.now() + session.offset)) {
      setError('Selfie or GPS is older than 60 seconds. Retake to continue.');
      return;
    }
    busyRef.current = true;
    setBusy(true);
    setError('');
    try {
      const data = new FormData();
      data.append('selfie', capture.blob, 'selfie.jpg');
      data.append('sessionId', session.sessionId);
      for (const field of ['latitude', 'longitude', 'accuracy', 'capturedAt', 'locationObservedAt'])
        data.append(field, String(capture[field]));
      const response = await fetch(`${endpoint}/checkin`, {
        method: 'POST',
        headers: requestHeaders(),
        body: data,
      });
      const result = await response.json();
      if (!response.ok)
        throw new Error(result.message || 'Check-in failed. Retry or retake your selfie.');
      if (mounted.current) onSuccess(result);
    } catch (failure) {
      // The upload may have committed even when its response was lost.
      try {
        const status = await fetch(`${endpoint}/status`, { headers: requestHeaders() });
        if (status.ok) {
          const result = await status.json();
          if (mounted.current && (result.checkedIn || result.data?.checkInTime)) {
            onSuccess({ message: 'Your check-in is saved', attendance: result.data });
            return;
          }
        }
      } catch {
        /* Leave the captured image available for a retry. */
      }
      if (mounted.current)
        setError(failure.message || 'Upload failed. Check your connection and retry.');
    } finally {
      busyRef.current = false;
      if (mounted.current) setBusy(false);
    }
  };

  const fresh = session && evidenceIsFresh(capture, now + session.offset);
  const expired = session && now + session.offset >= new Date(session.expiresAt).getTime();
  useEffect(() => {
    if (expired) {
      stopCamera(stream.current);
      stream.current = null;
      setCameraReady(false);
    }
  }, [expired]);
  const Wrapper = embedded ? React.Fragment : AttendanceDialog;
  const wrapperProps = embedded ? {} : { label: 'Selfie check-in', onClose, busy };
  return (
    <Wrapper {...wrapperProps}>
      <section className="max-h-[95dvh] w-full max-w-md overflow-y-auto rounded-2xl border border-slate-200 bg-white p-5 text-gray-900 shadow-xl dark:border-slate-700 dark:bg-gray-900 dark:text-white">
        <div className="flex items-center justify-between gap-4">
          <h2 id="selfie-title" className="text-xl font-semibold">
            Selfie check-in
          </h2>
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            className="rounded border px-3 py-2"
          >
            Close
          </button>
        </div>
        {employee && (
          <div className="mt-4 rounded-xl bg-slate-100 p-3 dark:bg-slate-800">
            <p className="font-semibold">{employee.name}</p>
            <p className="break-all text-sm">
              {employee.employeeCode} · {employee.email}
            </p>
          </div>
        )}
        <p className="my-3 text-sm">
          Allow camera and location access. Your selfie is stored privately for 90 days. Attendance
          time and location stay in your history.
        </p>
        <p role="status" className="mb-3 text-sm text-slate-600 dark:text-slate-300">
          {locationStatus}
        </p>
        {session && (
          <p className="mb-2 font-mono text-sm">
            {new Date(now + session.offset).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}{' '}
            IST
          </p>
        )}
        <video
          ref={video}
          autoPlay
          muted
          playsInline
          aria-label="Live front camera"
          className={`${capture ? 'hidden' : ''} max-h-[40dvh] w-full rounded-lg bg-gray-950 object-contain`}
        />
        {preview && (
          <img
            src={preview}
            alt="Your captured check-in selfie"
            className="max-h-[40dvh] w-full rounded-lg object-contain"
          />
        )}
        {capture && (
          <p className="my-3 text-sm">
            GPS: {capture.latitude.toFixed(6)}, {capture.longitude.toFixed(6)} · accuracy ±
            {Math.round(capture.accuracy)} m
            {capture.accuracy > 100
              ? ' — low accuracy; move near a window and retake for a better fix.'
              : ''}
          </p>
        )}
        {capture && !fresh && (
          <p className="my-2 text-amber-600">Capture expired. Retake your selfie and location.</p>
        )}
        {expired && (
          <p className="my-2 text-amber-700 dark:text-amber-300">
            {credential
              ? 'QR expired. Generate a new QR on your PC and scan again.'
              : 'Session expired. Open the camera again.'}
          </p>
        )}
        {error && (
          <p role="alert" className="my-3 text-red-600">
            {error}
          </p>
        )}
        <div className="mt-4 flex flex-wrap gap-3">
          {(!cameraReady || capture || expired) && (
            <button
              type="button"
              onClick={start}
              disabled={busy || (Boolean(credential) && expired)}
              className="rounded-lg border px-4 py-3"
            >
              {capture ? 'Retake selfie' : 'Start camera and location'}
            </button>
          )}
          {cameraReady && !capture && !expired && (
            <button
              type="button"
              onClick={takePhoto}
              disabled={busy}
              className="rounded-lg bg-primary px-4 py-3 text-white"
            >
              Capture selfie
            </button>
          )}
          {capture && (
            <button
              type="button"
              onClick={submit}
              disabled={busy || !fresh || expired}
              className="rounded-lg bg-primary px-4 py-3 text-white disabled:opacity-50"
            >
              Submit check-in
            </button>
          )}
        </div>
        {busy && (
          <p role="status" className="mt-3 text-sm">
            Please wait… getting camera, location, or saving check-in.
          </p>
        )}
      </section>
    </Wrapper>
  );
}
