import { CalendarDays, Clock, LogOut, Plane, UserCheck, Users, UserX } from 'lucide-react';
import React from 'react';
import { useNavigate } from 'react-router-dom';

export default function StatCard({ data, error = false, date }) {
  const navigate = useNavigate();
  if (error)
    return (
      <p role="alert" className="text-danger mb-6">
        Attendance statistics could not be loaded. Refresh to try again.
      </p>
    );
  const rows = Array.isArray(data?.summary) ? data.summary : [];
  const working = rows.filter(row => !['leave', 'holiday', 'absent'].includes(row.resolvedStatus));
  const items = [
    [
      'Checked in',
      data?.checkedIn ?? working.filter(row => row.hasCheckInPunch && !row.hasCheckOutPunch).length,
      Clock,
      'checked-in',
    ],
    [
      'Checked out',
      data?.checkedOut ?? working.filter(row => row.hasCheckInPunch && row.hasCheckOutPunch).length,
      LogOut,
      'checked-out',
    ],
    ['Present today', data?.present ?? 0, UserCheck, 'present', 'is-positive'],
    ['Late arrivals', data?.late ?? 0, Clock, 'attendance'],
    ['Absent today', data?.absent ?? 0, UserX, 'absent', 'is-negative'],
    [
      'On leave',
      data?.onLeave ?? rows.filter(row => row.resolvedStatus === 'leave').length,
      Plane,
      'attendance',
    ],
    ['On holiday', data?.onHoliday ?? 0, CalendarDays, 'holiday'],
    ['Total employees', data?.totalEmployees ?? 0, Users, 'attendance'],
  ];
  const render = ([label, value, Icon, tab, style]) => (
    <button
      key={label}
      type="button"
      className={style}
      onClick={() =>
        navigate(`/admin/dashboard/attendance?tab=${tab}${date ? '&date=' + date : ''}`)
      }
    >
      <span>
        <Icon size={18} aria-hidden="true" />
        {label}
      </span>
      <strong>{data ? value : '—'}</strong>
    </button>
  );
  return (
    <section className="admin-stat-board" aria-label="Attendance statistics" aria-busy={!data}>
      <div className="admin-stat-primary">{items.slice(0, 4).map(render)}</div>
      <div className="admin-stat-secondary">{items.slice(4).map(render)}</div>
    </section>
  );
}
