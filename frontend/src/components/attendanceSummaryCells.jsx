import { Clock, Coffee, Timer } from 'lucide-react';
import React from 'react';

import CheckInProof from './checkInProof';
import DateDay from './dateDay';
import EmployeeDetails from './employeeDetails';

const statusColor = status => {
  const lower = String(status || '').toLowerCase();
  if (lower.startsWith('holiday')) return 'text-sky-600 bg-sky-100';
  if (lower === 'leave' || lower === 'on leave') return 'text-blue-600 bg-blue-100';
  if (lower === 'present') return 'text-success bg-success/10';
  if (['checked in', 'checked-in', 'checkedin', 'in recess'].includes(lower))
    return 'text-primary bg-primary/10';
  if (lower === 'absent') return 'text-danger bg-danger/10';
  if (lower === 'late') return 'text-warning bg-warning/10';
  if (lower === 'half day' || lower === 'short day' || lower === 'checkout pending')
    return 'text-warning bg-info/10';
  return 'text-light-text dark:text-dark-text bg-light-bg/10 dark:bg-dark-bg/10';
};

const validTime = value =>
  Boolean(value && value !== 'N/A' && !Number.isNaN(new Date(value).getTime()));
const clock = value =>
  validTime(value)
    ? new Date(value).toLocaleTimeString('en-IN', {
        timeZone: 'Asia/Kolkata',
        hour: '2-digit',
        minute: '2-digit',
      })
    : 'Not recorded';
const duration = minutes => {
  const total = Math.max(0, Math.floor(Number(minutes || 0)));
  return `${Math.floor(total / 60)}h ${String(total % 60).padStart(2, '0')}m`;
};
const hasLocation = location =>
  location &&
  typeof location === 'object' &&
  Number.isFinite(location.latitude) &&
  Number.isFinite(location.longitude);

function LocationValue({ location, type, label, onOpen }) {
  if (!hasLocation(location))
    return <span className="text-light-text/60 dark:text-dark-text/60">Not recorded</span>;
  return (
    <button
      type="button"
      onClick={() => onOpen(location, type)}
      className="text-left text-primary hover:underline break-all"
      aria-label={`View ${label} location on map`}
    >
      {location.latitude}, {location.longitude}
    </button>
  );
}

const breakSessions = record => {
  if (record.recessSessions?.length) return record.recessSessions;
  if (
    record.recessStartTime ||
    record.recessEndTime ||
    hasLocation(record.recessStartLocation) ||
    hasLocation(record.recessEndLocation)
  ) {
    return [
      {
        startTime: record.recessStartTime,
        endTime: record.recessEndTime,
        startLocation: record.recessStartLocation,
        endLocation: record.recessEndLocation,
      },
    ];
  }
  return [];
};

export default function AttendanceSummaryCells({
  record,
  selectedDate,
  onLocationClick,
  employeeDetails,
  dayAction,
}) {
  const status = record.realtimeStatus || record.currentStatus || record.statusLabel || 'Unknown';
  const checkInTime = validTime(record.checkInTime)
    ? record.checkInTime
    : record.originalCheckInTime;
  const hasCheckIn = validTime(checkInTime);
  const hasCheckOut = validTime(record.checkOutTime);
  const sessions = breakSessions(record);

  return (
    <>
      <td className="px-4 py-3 align-top">
        {employeeDetails || <EmployeeDetails employee={record} />}
      </td>
      <td className="px-4 py-3 align-top">
        <div className="space-y-2">
          <span
            className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${statusColor(status)}`}
          >
            {status}
          </span>
          <DateDay value={record.date || selectedDate} />
          {dayAction}
        </div>
      </td>
      <td className="px-4 py-3 align-top text-light-text dark:text-dark-text">
        <div className="min-w-52 space-y-2">
          <div className="flex items-center gap-2 font-semibold">
            <Clock
              className={`h-4 w-4 shrink-0 ${record.lateCheckIn ? 'text-warning' : 'text-success'}`}
            />
            <span>{clock(checkInTime)}</span>
          </div>
          {record.source === 'admin_manual' || record.corrected ? (
            <p className="text-xs text-amber-700 dark:text-amber-300">
              {record.correctedViaPayroll
                ? 'Corrected via payroll'
                : record.source === 'admin_manual'
                  ? 'Manual entry'
                  : 'Corrected'}
            </p>
          ) : null}
          {record.lateCheckIn ? (
            <span className="inline-flex rounded-full bg-warning/20 px-2 py-0.5 text-xs font-medium text-warning">
              Late check-in
            </span>
          ) : null}
          <div className="text-xs">
            <CheckInProof attendanceId={record._id} />
          </div>
        </div>
      </td>
      <td className="px-4 py-3 align-top text-light-text dark:text-dark-text">
        <div className="min-w-72 space-y-2">
          <div className="flex items-center gap-2 font-semibold">
            <Coffee className="h-4 w-4 shrink-0 text-warning" />
            <span>Total break: {duration(Number(record.totalRecessDuration || 0) / 60000)}</span>
          </div>
          {sessions.length ? (
            sessions.map((session, index) => (
              <div
                key={`${record._id || 'attendance'}-break-${index}`}
                className="rounded-lg border border-light-border/70 p-2 text-xs dark:border-dark-border/70"
              >
                <p className="mb-1 font-semibold">Break {index + 1}</p>
                <p>Start: {clock(session.startTime)}</p>
                <p>End: {validTime(session.endTime) ? clock(session.endTime) : 'Pending'}</p>
                <div className="mt-1">
                  <span className="text-light-text/60 dark:text-dark-text/60">
                    Start location:{' '}
                  </span>
                  <LocationValue
                    location={session.startLocation}
                    type="recessStart"
                    label={`break ${index + 1} start`}
                    onOpen={onLocationClick}
                  />
                </div>
                <div>
                  <span className="text-light-text/60 dark:text-dark-text/60">End location: </span>
                  <LocationValue
                    location={session.endLocation}
                    type="recessEnd"
                    label={`break ${index + 1} end`}
                    onOpen={onLocationClick}
                  />
                </div>
              </div>
            ))
          ) : (
            <p className="text-xs text-light-text/60 dark:text-dark-text/60">
              No break start or end recorded
            </p>
          )}
        </div>
      </td>
      <td className="px-4 py-3 align-top text-light-text dark:text-dark-text">
        <div className="min-w-52 space-y-2">
          <div className="flex items-center gap-2 font-semibold">
            <Clock className="h-4 w-4 shrink-0 text-danger" />
            <span>
              {hasCheckOut
                ? clock(record.checkOutTime)
                : hasCheckIn
                  ? 'Pending checkout'
                  : 'Not recorded'}
            </span>
          </div>
          <div className="text-xs">
            <span className="block text-light-text/60 dark:text-dark-text/60">
              Check-out location
            </span>
            <LocationValue
              location={record.checkOutLocation}
              type="checkOut"
              label="check-out"
              onOpen={onLocationClick}
            />
          </div>
          <div className="flex items-center gap-2 border-t border-light-border/70 pt-2 text-xs dark:border-dark-border/70">
            <Timer className="h-4 w-4 shrink-0 text-primary" />
            <span>
              {hasCheckOut || !hasCheckIn ? 'Total worked' : 'Worked so far'}:{' '}
              {duration(record.totalWorkTime ?? record.totalWorkingTime)}
            </span>
          </div>
        </div>
      </td>
    </>
  );
}
