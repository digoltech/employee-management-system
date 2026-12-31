import { format } from 'date-fns';
import React, { useEffect, useState } from 'react';

import Header from '../../../../components/pageHeader';
import AverageWorkingHours from './components/averageWorkingHours';
import EmployeeHolidayAlerts from './components/employeeHolidayAlerts';
import EmployeeLeaveAlerts from './components/employeeLeaveAlerts';
import StatCard from './components/statCard';

export default function AdminDashboardHome() {
  const [summary, setSummary] = useState(null);
  const [error, setError] = useState(false);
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
    load();
    const interval = window.setInterval(load, 60000);
    window.addEventListener('attendanceUpdated', load);
    return () => {
      active = false;
      clearInterval(interval);
      window.removeEventListener('attendanceUpdated', load);
    };
  }, []);
  return (
    <main className="min-h-screen">
      <div className="max-w-7xl mx-auto">
        <Header title="Workforce overview" description={format(new Date(), 'EEEE, d MMMM yyyy')} />
        <StatCard data={summary} error={error} />
        <div className={summary?.missingCheckIns ? 'admin-home-overview' : ''}>
          <div className="admin-home-chart">
            <AverageWorkingHours />
          </div>
          {Array.isArray(summary?.missingCheckIns) && (
            <section className="admin-followup">
              <h2>Needs follow-up · {summary.missingCheckIns.length}</h2>
              {summary.missingCheckIns.length ? (
                <ul>
                  {summary.missingCheckIns.map(person => (
                    <li key={person.id}>
                      <span>{person.name}</span>
                      <small>Expected {person.expectedAt} · No check-in</small>
                    </li>
                  ))}
                </ul>
              ) : (
                <p>Everyone due to check in has arrived.</p>
              )}
            </section>
          )}
        </div>
        <div className="admin-alert-grid">
          <EmployeeHolidayAlerts />
          <EmployeeLeaveAlerts />
        </div>
      </div>
    </main>
  );
}
