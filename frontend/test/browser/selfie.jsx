// Development-only UI fixture. All API requests are intercepted here; no real employee data is used.
import '../../src/index.css';
import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import SelfieCheckIn from '../../src/components/selfieCheckIn';
import MobileCheckInHandoff from '../../src/components/mobileCheckInHandoff';
import CheckInProof from '../../src/components/checkInProof';
import MobileCheckIn from '../../src/pages/mobileCheckIn';

let checkedIn = false;
let statusRequests = 0;
const qrLifetime = Number(new URLSearchParams(window.location.search).get('qrSeconds')) || 300;
window.__attendanceQa = {
  startedAt: Date.now(),
  get statusRequests() {
    return statusRequests;
  },
};
const employee = {
  name: 'Camera Test Employee',
  employeeCode: 'EMP-42',
  email: 'employee@example.test',
};
const credential = 'a'.repeat(43);
// Deterministic GPS for emulated browsers; real GPS permissions require physical-device QA.
navigator.geolocation.getCurrentPosition = success => {
  setTimeout(
    () =>
      success({
        coords: { latitude: 23.02, longitude: 72.57, accuracy: 15 },
        timestamp: Date.now(),
      }),
    50
  );
};
const originalFetch = window.fetch.bind(window);
window.fetch = async (url, options = {}) => {
  const endpoint = String(url);
  const now = new Date();
  const json = (body, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
  if (endpoint.endsWith('/attendance/mobile-handoff'))
    return json(
      {
        token: credential,
        expiresAt: new Date(now.getTime() + qrLifetime * 1000).toISOString(),
        serverTime: now.toISOString(),
      },
      201
    );
  if (endpoint.includes('/attendance/mobile-handoff/')) {
    if (options.headers?.Authorization !== `CheckIn ${credential}`)
      return json(
        { message: 'QR expired or replaced. Generate a new QR on your signed-in PC.' },
        401
      );
    if (endpoint.endsWith('/status'))
      return json({ checkedIn, employee, checkInTime: checkedIn ? now.toISOString() : null });
    if (endpoint.endsWith('/checkin-session'))
      return json(
        {
          sessionId: '111111111111111111111111',
          employee,
          serverTime: now.toISOString(),
          expiresAt: new Date(now.getTime() + 300000).toISOString(),
        },
        201
      );
    if (endpoint.endsWith('/checkin')) {
      if (!options.body?.get('selfie')?.size)
        return json({ message: 'Missing camera evidence' }, 400);
      checkedIn = true;
      return json({
        checkedIn: true,
        message: 'Your check-in is saved',
        checkInTime: now.toISOString(),
      });
    }
  }
  if (endpoint.endsWith('/attendance/checkin-session'))
    return json(
      {
        sessionId: '111111111111111111111111',
        serverTime: now.toISOString(),
        expiresAt: new Date(now.getTime() + 300000).toISOString(),
      },
      201
    );
  if (endpoint.endsWith('/attendance/checkin')) {
    const body = options.body;
    if (!(body instanceof FormData) || !body.get('selfie')?.size || !body.get('latitude'))
      return json({ message: 'Missing camera evidence' }, 400);
    checkedIn = true;
    return json({
      message: 'Check-in successful',
      attendance: { currentStatus: 'Checked In', checkInTime: now.toISOString() },
    });
  }
  if (endpoint.endsWith('/attendance/status')) {
    statusRequests += 1;
    return checkedIn
      ? json({ data: { checkInTime: now.toISOString(), status: 'Checked In' } })
      : json({ message: 'Not checked in' }, 404);
  }
  if (endpoint.endsWith('/evidence'))
    return json({
      status: new URLSearchParams(window.location.search).has('expired') ? 'expired' : 'available',
      identity: employee,
      checkInTime: now.toISOString(),
      capturedAt: now.toISOString(),
      location: { latitude: 23.02, longitude: 72.57, accuracy: 15 },
      expiresAt: now.toISOString(),
    });
  if (endpoint.endsWith('/evidence/image')) {
    const canvas = document.createElement('canvas');
    canvas.width = 640;
    canvas.height = 1000;
    const context = canvas.getContext('2d');
    context.fillStyle = '#7da0b7';
    context.fillRect(0, 0, 640, 800);
    context.fillStyle = '#d2e2eb';
    context.beginPath();
    context.arc(320, 270, 140, 0, Math.PI * 2);
    context.fill();
    context.beginPath();
    context.ellipse(320, 680, 230, 260, 0, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = '#111827';
    context.fillRect(0, 800, 640, 200);
    context.fillStyle = '#fff';
    context.font = '20px sans-serif';
    [
      employee.name,
      employee.email,
      `Check-in: ${now.toLocaleString('en-IN')} IST`,
      'GPS: 23.020000, 72.570000',
      'Location accuracy: +/- 15 m',
    ].forEach((line, index) => context.fillText(line, 20, 835 + index * 30));
    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg'));
    return new Response(blob, { headers: { 'Content-Type': 'image/jpeg' } });
  }
  if (endpoint.includes('/attendance/'))
    return json({ message: 'Fixture endpoint not found' }, 404);
  return originalFetch(url, options);
};

function Fixture() {
  const [capture, setCapture] = useState(false);
  const [message, setMessage] = useState('');
  return (
    <main className="mx-auto max-w-3xl p-6">
      <h1 className="mb-4 text-2xl">Selfie attendance QA</h1>
      <button className="rounded border p-3" onClick={() => setCapture(true)}>
        Start selfie check-in
      </button>
      <button
        className="ml-3 rounded border p-3"
        onClick={() => {
          navigator.geolocation.getCurrentPosition = (_success, failure) => failure({ code: 1 });
          setMessage('Location denial simulated');
        }}
      >
        Simulate location denial
      </button>
      <p role="status">{message}</p>
      <MobileCheckInHandoff
        onCheckedIn={() => setMessage('Desktop refreshed after phone check-in')}
      />
      <CheckInProof attendanceId="111111111111111111111111" />
      {capture && (
        <SelfieCheckIn
          onClose={() => setCapture(false)}
          onSuccess={result => {
            setCapture(false);
            setMessage(result.message);
          }}
        />
      )}
    </main>
  );
}

createRoot(document.getElementById('root')).render(
  new URLSearchParams(window.location.search).has('mobile') ? <MobileCheckIn /> : <Fixture />
);
