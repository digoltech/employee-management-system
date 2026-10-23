// Development-only UI fixture. All API requests are intercepted here; no real employee data is used.
import '../../src/index.css';
import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import SelfieCheckIn from '../../src/components/selfieCheckIn';
import MobileCheckInHandoff from '../../src/components/mobileCheckInHandoff';
import CheckInProof from '../../src/components/checkInProof';

let checkedIn = false;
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
  if (endpoint.endsWith('/attendance/status'))
    return checkedIn
      ? json({ data: { checkInTime: now.toISOString(), status: 'Checked In' } })
      : json({ message: 'Not checked in' }, 404);
  if (endpoint.endsWith('/evidence'))
    return json({
      status: 'expired',
      checkInTime: now.toISOString(),
      location: { latitude: 23.02, longitude: 72.57, accuracy: 15 },
      expiresAt: now.toISOString(),
    });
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

createRoot(document.getElementById('root')).render(<Fixture />);
