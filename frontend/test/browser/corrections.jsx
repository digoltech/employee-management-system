// Local-only fixture. Attendance calls are mocked and never reach a real API.
import '../../src/index.css';
import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import AttendanceCorrections from '../../src/components/attendanceCorrections';
import { useAttendanceEditReason } from '../../src/components/attendanceEditReason';

const id = '111111111111111111111111';
const employee = {
  _id: '222222222222222222222222',
  name: 'Attendance QA Employee',
  employeeCode: 'QA-42',
  email: 'qa@example.test',
};
const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
const baseline = {
  checkInTime: new Date(`${today}T09:00:00+05:30`).toISOString(),
  checkOutTime: new Date(`${today}T18:00:00+05:30`).toISOString(),
  totalRecessDuration: 3600000,
  revision: 0,
};
let requests = [
  {
    _id: id,
    date: new Date(`${today}T00:00:00+05:30`).toISOString(),
    employee,
    before: baseline,
    current: baseline,
    currentAttendanceId: id,
    proposed: { checkInTime: new Date(`${today}T08:30:00+05:30`).toISOString() },
    reason: 'The first punch was delayed by a camera permission issue.',
    status: 'pending',
    revision: 0,
    attendance: id,
    stale: false,
    payrollLocked: false,
    payrollPending: false,
  },
];
const originalFetch = window.fetch.bind(window);
window.fetch = async (input, options = {}) => {
  const url = new URL(String(input), window.location.origin);
  const json = (value, status = 200) =>
    new Response(JSON.stringify(value), {
      status,
      headers: { 'Content-Type': 'application/json' },
    });
  if (url.pathname.endsWith('/corrections') && (options.method || 'GET') === 'GET') {
    const status = url.searchParams.get('status');
    const list = requests.filter(item => !status || item.status === status);
    return json({
      requests: list,
      pendingCount: requests.filter(item => item.status === 'pending').length,
      total: list.length,
      page: 1,
      limit: 25,
    });
  }
  if (url.pathname.endsWith('/corrections') && options.method === 'POST') {
    const body = JSON.parse(options.body);
    requests = [
      {
        _id: '333333333333333333333333',
        ...body,
        employee,
        current: baseline,
        currentAttendanceId: id,
        before: baseline,
        proposed: { checkInTime: body.checkInTime, checkOutTime: body.checkOutTime },
        status: 'pending',
        revision: 0,
      },
      ...requests,
    ];
    return json({ message: 'Correction request submitted for admin review.' }, 201);
  }
  if (url.pathname.endsWith('/decision') || url.pathname.endsWith('/withdraw')) {
    const body = JSON.parse(options.body);
    const requestId = url.pathname.split('/').at(-2);
    const item = requests.find(request => request._id === requestId);
    if (item.payrollLocked && body.decision === 'approved')
      return json({ message: 'Payroll is paid. Changes are locked.' }, 409);
    if (
      body.decision === 'approved' &&
      (body.expectedAttendanceId !== item.currentAttendanceId ||
        body.expectedAttendanceRevision !== Number(item.current?.revision || 0))
    )
      return json({ message: 'Attendance changed since review. Refresh the list.' }, 409);
    item.status = body.decision || 'withdrawn';
    item.revision += 1;
    item.reviewReason = body.reason;
    return json({ message: `Request ${item.status}.` });
  }
  if (url.pathname.includes('/corrections/') && options.method === 'DELETE') {
    const requestId = url.pathname.split('/').at(-1);
    const item = requests.find(request => request._id === requestId);
    if (!item || item.status !== 'pending')
      return json({ message: 'Only pending requests can be deleted.' }, 409);
    requests = requests.filter(request => request._id !== requestId);
    return json({ message: 'Pending request deleted.' });
  }
  if (url.pathname.endsWith('/evidence'))
    return json({
      status: 'legacy',
      checkInTime: baseline.checkInTime,
      effectiveCheckInTime: baseline.checkInTime,
      revision: 0,
      identity: employee,
    });
  if (url.pathname.endsWith('/audit')) return json({ events: [], total: 0, page: 1, limit: 25 });
  if (url.pathname.includes('/attendance/'))
    return json({ message: 'Fixture endpoint unavailable' }, 404);
  return originalFetch(input, options);
};
function Fixture() {
  const [admin, setAdmin] = useState(false);
  const [key, setKey] = useState(0);
  const [message, setMessage] = useState('');
  const { requestReason, reasonDialog } = useAttendanceEditReason();
  return (
    <main className="mx-auto min-h-dvh max-w-6xl space-y-5 bg-light-bg p-5 text-light-text dark:bg-dark-bg dark:text-dark-text">
      <h1 className="text-2xl font-semibold">Attendance corrections QA</h1>
      <div className="flex flex-wrap gap-3">
        <button className="min-h-11 rounded border px-3" onClick={() => setAdmin(value => !value)}>
          {admin ? 'Switch to employee' : 'Switch to admin'}
        </button>
        <button
          className="min-h-11 rounded border px-3"
          onClick={() => {
            requests[0].payrollLocked = true;
            setKey(value => value + 1);
          }}
        >
          Simulate paid payroll
        </button>
        <button
          className="min-h-11 rounded border px-3"
          onClick={async () => {
            const reason = await requestReason();
            setMessage(reason ? `Change saved with reason: ${reason}` : 'Edit cancelled');
          }}
        >
          Simulate Attendance Master edit
        </button>
        <button
          className="min-h-11 rounded border px-3"
          onClick={() => document.documentElement.classList.toggle('dark')}
        >
          Toggle dark mode
        </button>
      </div>
      <p role="status">{message}</p>
      <AttendanceCorrections key={`${admin}/${key}`} admin={admin} />
      {reasonDialog}
    </main>
  );
}
createRoot(document.getElementById('root')).render(<Fixture />);
