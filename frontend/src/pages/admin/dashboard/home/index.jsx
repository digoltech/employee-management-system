import { format } from 'date-fns';
import {
  CalendarDays,
  CheckCircle,
  Clock,
  LayoutDashboard,
  LogOut,
  Plane,
  UserCheck,
  Users,
  UserX,
} from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';

import Header from '../../../../components/pageHeader';
import {
  Button,
  Card,
  EmptyState,
  ErrorState,
  LoadingState,
  StatCard,
  StatGrid,
} from '../../../../components/ui';
import AverageWorkingHours from './components/averageWorkingHours';
import EmployeeHolidayAlerts from './components/employeeHolidayAlerts';
import EmployeeLeaveAlerts from './components/employeeLeaveAlerts';

export default function AdminDashboardHome() {
  const navigate = useNavigate();
  const [summary, setSummary] = useState(null);
  const [error, setError] = useState(false);
  const loadRef = useRef(null);

  useEffect(() => {
    let active = true;
    let requestVersion = 0;
    const load = async () => {
      const request = ++requestVersion;
      try {
        const date = format(new Date(), 'yyyy-MM-dd');
        const response = await fetch(
          `${import.meta.env.VITE_BACKEND_URL}/attendance-summary/date?date=${date}&includeFollowUp=1`,
          {
            headers: { Authorization: `Bearer ${localStorage.getItem('token')}` },
          }
        );
        if (!response.ok) throw new Error('Unable to load attendance');
        const data = await response.json();
        if (active && request === requestVersion) {
          setSummary(data);
          setError(false);
        }
      } catch {
        if (active && request === requestVersion) setError(true);
      }
    };
    loadRef.current = load;
    load();
    const interval = window.setInterval(load, 60000);
    window.addEventListener('attendanceUpdated', load);
    return () => {
      active = false;
      loadRef.current = null;
      clearInterval(interval);
      window.removeEventListener('attendanceUpdated', load);
    };
  }, []);

  // The poller above is the page's only refetch; expose it for the retry action.
  const retry = () => {
    if (loadRef.current) loadRef.current();
  };

  const rows = Array.isArray(summary?.summary) ? summary.summary : [];
  const working = rows.filter(row => !['leave', 'holiday', 'absent'].includes(row.resolvedStatus));
  const stats = [
    {
      label: 'Checked in',
      value:
        summary?.checkedIn ??
        working.filter(row => row.hasCheckInPunch && !row.hasCheckOutPunch).length,
      icon: <Clock />,
      tone: 'info',
      tab: 'checked-in',
    },
    {
      label: 'Checked out',
      value:
        summary?.checkedOut ??
        working.filter(row => row.hasCheckInPunch && row.hasCheckOutPunch).length,
      icon: <LogOut />,
      tone: 'slate',
      tab: 'checked-out',
    },
    {
      label: 'Present today',
      value: summary?.present ?? 0,
      icon: <UserCheck />,
      tone: 'success',
      tab: 'present',
    },
    {
      label: 'Late arrivals',
      value: summary?.late ?? 0,
      icon: <Clock />,
      tone: 'warning',
      tab: 'attendance',
    },
    {
      label: 'Absent today',
      value: summary?.absent ?? 0,
      icon: <UserX />,
      tone: 'danger',
      tab: 'absent',
    },
    {
      label: 'On leave',
      value: summary?.onLeave ?? rows.filter(row => row.resolvedStatus === 'leave').length,
      icon: <Plane />,
      tone: 'info',
      tab: 'attendance',
    },
    {
      label: 'On holiday',
      value: summary?.onHoliday ?? 0,
      icon: <CalendarDays />,
      tone: 'brand',
      tab: 'holiday',
    },
    {
      label: 'Total employees',
      value: summary?.totalEmployees ?? 0,
      icon: <Users />,
      tone: 'slate',
      tab: 'attendance',
    },
  ];
  const isEmpty = Boolean(summary) && rows.length === 0 && summary.totalEmployees === 0;
  const hasFollowUp = Array.isArray(summary?.missingCheckIns);

  return (
    <main className="min-h-screen">
      <div className="mx-auto max-w-7xl space-y-5">
        <Header
          title="Workforce overview"
          description={format(new Date(), 'EEEE, d MMMM yyyy')}
          icon={<LayoutDashboard />}
        />

        {/* Attendance statistics */}
        <section aria-label="Attendance statistics" aria-busy={!summary}>
          {error ? (
            <Card>
              <ErrorState
                title="Attendance statistics could not be loaded"
                description="Attendance statistics could not be loaded. Refresh to try again."
                action={
                  <Button variant="primary" onClick={retry}>
                    Retry
                  </Button>
                }
              />
            </Card>
          ) : !summary ? (
            <Card>
              <LoadingState label="Loading attendance statistics…" />
            </Card>
          ) : isEmpty ? (
            <Card>
              <EmptyState
                icon={<CalendarDays />}
                title="No attendance data yet"
                description="Attendance for today will show up here once employees start checking in."
              />
            </Card>
          ) : (
            <StatGrid>
              {stats.map(stat => (
                <StatCard
                  key={stat.label}
                  label={stat.label}
                  value={stat.value}
                  icon={stat.icon}
                  tone={stat.tone}
                  onClick={() => navigate(`/admin/dashboard/attendance?tab=${stat.tab}`)}
                />
              ))}
            </StatGrid>
          )}
        </section>

        {/* Weekly working hours + follow-up queue */}
        <div
          className={hasFollowUp ? 'grid gap-4 lg:grid-cols-[minmax(0,1.8fr)_minmax(0,1fr)]' : ''}
        >
          <AverageWorkingHours />
          {hasFollowUp && (
            <Card>
              <Card.Header
                title={`Needs follow-up · ${summary.missingCheckIns.length}`}
                sub="Expected check-ins with no punch yet"
              />
              {summary.missingCheckIns.length ? (
                <ul className="divide-y divide-light-border dark:divide-dark-border">
                  {summary.missingCheckIns.map(person => (
                    <li
                      key={person.id}
                      className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 py-3 first:pt-0 last:pb-0"
                    >
                      <span className="min-w-0 break-words text-sm font-medium text-light-text dark:text-dark-text">
                        {person.name}
                      </span>
                      <small className="break-words text-xs font-medium text-amber-600 dark:text-amber-300">
                        Expected {person.expectedAt} · No check-in
                      </small>
                    </li>
                  ))}
                </ul>
              ) : (
                <EmptyState
                  icon={<CheckCircle />}
                  title="Everyone has checked in"
                  description="Everyone due to check in has arrived."
                />
              )}
            </Card>
          )}
        </div>

        {/* Holiday & leave alerts */}
        <div className="grid gap-4 md:grid-cols-2">
          <EmployeeHolidayAlerts />
          <EmployeeLeaveAlerts />
        </div>
      </div>
    </main>
  );
}
