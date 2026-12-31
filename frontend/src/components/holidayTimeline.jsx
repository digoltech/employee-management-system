import { AlertCircle, CalendarDays, ChevronDown, ChevronUp, Loader2 } from 'lucide-react';
import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';

const BASE_URL = import.meta.env.VITE_BACKEND_URL;
const keyFormatter = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});
const dateFormatter = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata',
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});

const getDateKey = value => {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const parts = Object.fromEntries(
    keyFormatter.formatToParts(date).map(part => [part.type, part.value])
  );
  return `${parts.year}-${parts.month}-${parts.day}`;
};

const AdminHolidayCard = ({
  activeTab,
  setActiveTab,
  showAll,
  setShowAll,
  timeline,
  activeEntries,
  visibleEntries,
  loading,
  error,
}) => (
  <section
    className="rounded-lg bg-light-card dark:bg-dark-card"
    aria-labelledby="admin-holiday-heading"
  >
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-light-border p-4 dark:border-dark-border">
      <h2
        id="admin-holiday-heading"
        className="flex items-center gap-2 text-sm font-medium text-light-text dark:text-dark-text"
      >
        <CalendarDays className="h-4 w-4 text-primary" aria-hidden="true" />
        Employee Holidays ({activeEntries.length})
      </h2>
      <div className="flex gap-1" role="tablist" aria-label="Holiday period">
        {['upcoming', 'past'].map(tab => (
          <button
            key={tab}
            type="button"
            role="tab"
            aria-selected={activeTab === tab}
            onClick={() => {
              setActiveTab(tab);
              setShowAll(false);
            }}
            className={`rounded-md px-2.5 py-1.5 text-xs font-medium ${activeTab === tab ? 'bg-primary/10 text-primary' : 'text-light-text/65 hover:bg-light-bg dark:text-dark-text/65 dark:hover:bg-dark-bg'}`}
          >
            {tab === 'upcoming' ? 'Upcoming' : 'Past'} {timeline[tab].length}
          </button>
        ))}
      </div>
    </div>
    <div className="p-4" role="tabpanel">
      {loading ? (
        <p role="status" className="py-4 text-center text-sm">
          Loading holidays…
        </p>
      ) : error ? (
        <p role="alert" className="py-4 text-center text-sm text-danger">
          {error}
        </p>
      ) : !activeEntries.length ? (
        <p className="py-4 text-center text-sm text-light-text/70 dark:text-dark-text/70">
          No {activeTab} employee holidays
        </p>
      ) : (
        <>
          <ul>
            {visibleEntries.map((entry, index) => (
              <li
                key={`${entry.employee?._id || 'employee'}-${entry.dateKey}-${entry.name}-${index}`}
                className="border-b border-light-border py-3 last:border-b-0 dark:border-dark-border"
              >
                <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-sm text-light-text dark:text-dark-text">
                  <span>{entry.employee?.name || 'Employee'}</span>
                  <span className="text-xs">{entry.employee?.email}</span>
                </div>
                <p className="mt-1 text-sm text-primary">
                  {dateFormatter.format(new Date(entry.date))} · {entry.name || 'Holiday'}
                  <span className="ml-2 text-xs text-light-text/60 dark:text-dark-text/60">
                    {entry.source === 'floating' ? 'Floating' : 'Fixed'}
                  </span>
                </p>
              </li>
            ))}
          </ul>
          {activeEntries.length > 5 && (
            <button
              type="button"
              onClick={() => setShowAll(value => !value)}
              className="mt-2 text-sm font-medium text-primary hover:underline"
            >
              {showAll ? 'Show fewer' : `Show all ${activeEntries.length} holidays`}
            </button>
          )}
        </>
      )}
    </div>
  </section>
);

const HolidayTimeline = ({ audience = 'employee' }) => {
  const isAdmin = audience === 'admin';
  const [holidays, setHolidays] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [activeTab, setActiveTab] = useState('upcoming');
  const [showAll, setShowAll] = useState(false);

  useEffect(() => {
    const controller = new window.AbortController();
    const fetchHolidays = async () => {
      try {
        const path = isAdmin ? '/holidays/employees-on-holiday?all=true' : '/holidays/me/timeline';
        const response = await fetch(`${BASE_URL}${path}`, {
          headers: { Authorization: `Bearer ${localStorage.getItem('token')}` },
          signal: controller.signal,
        });
        if (!response.ok) throw new Error('Could not load holidays. Please refresh to try again.');
        const data = await response.json();
        setHolidays(Array.isArray(data.holidays) ? data.holidays : []);
      } catch (err) {
        if (err.name !== 'AbortError') setError(err.message);
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    };
    fetchHolidays();
    return () => controller.abort();
  }, [isAdmin]);

  const todayKey = getDateKey(new Date());
  const timeline = useMemo(() => {
    const entries = holidays.flatMap(entry =>
      (entry.holidays || []).map(holiday => ({
        ...holiday,
        employee: entry.employee,
        dateKey: getDateKey(holiday.date),
      }))
    );
    return {
      upcoming: entries
        .filter(entry => entry.dateKey && entry.dateKey >= todayKey)
        .sort((a, b) => a.dateKey.localeCompare(b.dateKey)),
      past: entries
        .filter(entry => entry.dateKey && entry.dateKey < todayKey)
        .sort((a, b) => b.dateKey.localeCompare(a.dateKey)),
    };
  }, [holidays, todayKey]);

  const activeEntries = timeline[activeTab];
  const visibleEntries = showAll ? activeEntries : activeEntries.slice(0, 5);

  if (isAdmin)
    return (
      <AdminHolidayCard
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        showAll={showAll}
        setShowAll={setShowAll}
        timeline={timeline}
        activeEntries={activeEntries}
        visibleEntries={visibleEntries}
        loading={loading}
        error={error}
      />
    );

  return (
    <section
      className="overflow-hidden rounded-2xl border border-light-border bg-light-card shadow-sm dark:border-dark-border dark:bg-dark-card"
      aria-labelledby={`${audience}-holiday-heading`}
    >
      <div className="border-b border-light-border bg-gradient-to-r from-primary/10 via-secondary/5 to-transparent px-5 py-5 dark:border-dark-border sm:px-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary text-white shadow-sm">
              <CalendarDays className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <h2
                id={`${audience}-holiday-heading`}
                className="text-lg font-semibold text-light-text dark:text-dark-text"
              >
                {isAdmin ? 'Employee holidays' : 'Your holidays'}
              </h2>
              <p className="mt-1 text-sm text-light-text/70 dark:text-dark-text/70">
                Assigned fixed holidays and redeemed floating holidays, across all dates.
              </p>
            </div>
          </div>
          {!isAdmin && (
            <Link
              to="/employee/dashboard/holidays"
              className="inline-flex min-h-11 items-center rounded-lg px-3 text-sm font-semibold text-primary hover:bg-primary/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary dark:text-primary-light"
            >
              Manage holidays
            </Link>
          )}
        </div>
      </div>

      <div className="px-5 pt-4 sm:px-6">
        <div className="flex gap-2" role="tablist" aria-label="Holiday period">
          {['upcoming', 'past'].map(tab => (
            <button
              key={tab}
              type="button"
              role="tab"
              aria-selected={activeTab === tab}
              onClick={() => {
                setActiveTab(tab);
                setShowAll(false);
              }}
              className={`min-h-11 rounded-lg px-4 py-2 text-sm font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary ${activeTab === tab ? 'bg-primary text-white shadow-sm' : 'bg-light-bg text-light-text hover:bg-primary/10 dark:bg-dark-bg dark:text-dark-text'}`}
            >
              {tab === 'upcoming' ? 'Upcoming' : 'Past'}{' '}
              <span className="ml-1 opacity-80">{timeline[tab].length}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="px-5 pb-5 pt-4 sm:px-6" role="tabpanel">
        {loading ? (
          <div
            className="flex min-h-36 items-center justify-center gap-2 text-sm text-light-text/70 dark:text-dark-text/70"
            role="status"
          >
            <Loader2 className="h-5 w-5 animate-spin text-primary" aria-hidden="true" /> Loading
            holidays...
          </div>
        ) : error ? (
          <div
            className="flex min-h-36 items-center justify-center gap-2 text-sm text-danger"
            role="alert"
          >
            <AlertCircle className="h-5 w-5" aria-hidden="true" /> {error}
          </div>
        ) : activeEntries.length === 0 ? (
          <div className="flex min-h-36 flex-col items-center justify-center text-center">
            <CalendarDays className="mb-2 h-7 w-7 text-primary/60" aria-hidden="true" />
            <p className="font-medium text-light-text dark:text-dark-text">
              No {activeTab} holidays
            </p>
            <p className="mt-1 text-sm text-light-text/70 dark:text-dark-text/70">
              {activeTab === 'upcoming'
                ? 'New assigned holidays will appear here.'
                : 'Completed holidays will appear here.'}
            </p>
          </div>
        ) : (
          <>
            <ul className="space-y-2">
              {visibleEntries.map((entry, index) => {
                const date = new Date(entry.date);
                return (
                  <li
                    key={`${entry.employee?._id || 'employee'}-${entry.dateKey}-${entry.name}-${index}`}
                    className="flex flex-wrap items-center gap-3 rounded-xl border border-light-border bg-light-bg/60 px-4 py-3 dark:border-dark-border dark:bg-dark-bg/60 sm:flex-nowrap"
                  >
                    <div
                      className="flex h-12 w-12 shrink-0 flex-col items-center justify-center rounded-lg bg-primary/10 text-primary dark:text-primary-light"
                      aria-hidden="true"
                    >
                      <span className="text-[10px] font-bold uppercase leading-none">
                        {date.toLocaleDateString('en-IN', {
                          month: 'short',
                          timeZone: 'Asia/Kolkata',
                        })}
                      </span>
                      <span className="mt-1 text-lg font-bold leading-none">
                        {date.toLocaleDateString('en-IN', {
                          day: 'numeric',
                          timeZone: 'Asia/Kolkata',
                        })}
                      </span>
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold text-light-text dark:text-dark-text">
                        {entry.name || 'Holiday'}
                      </p>
                      <p className="mt-0.5 text-sm text-light-text/70 dark:text-dark-text/70">
                        {dateFormatter.format(date)}
                        {isAdmin && entry.employee?.name ? ` · ${entry.employee.name}` : ''}
                      </p>
                    </div>
                    <span className="rounded-full bg-primary/10 px-2.5 py-1 text-xs font-medium text-primary dark:text-primary-light">
                      {entry.source === 'floating' ? 'Redeemed floating' : 'Fixed'}
                    </span>
                  </li>
                );
              })}
            </ul>
            {activeEntries.length > 5 && (
              <button
                type="button"
                onClick={() => setShowAll(value => !value)}
                className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-lg px-3 text-sm font-semibold text-primary hover:bg-primary/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary dark:text-primary-light"
              >
                {showAll ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                {showAll ? 'Show fewer' : `Show all ${activeEntries.length} holidays`}
              </button>
            )}
          </>
        )}
      </div>
    </section>
  );
};

export default HolidayTimeline;
