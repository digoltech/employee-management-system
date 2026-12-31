import {
  ArrowRight,
  BriefcaseBusiness,
  Building2,
  Mail,
  Phone,
  Plus,
  RefreshCw,
  Search,
  UserRound,
  Users,
  X,
} from 'lucide-react';
import React, { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';

import Header from '../../../../components/pageHeader';
import useEnsureUrlDefaults from '../../../../hooks/useEnsureUrlDefaults';
import useUrlState from '../../../../hooks/useUrlState';

const BASE_URL = import.meta.env.VITE_BACKEND_URL;

async function loadGroup(status, signal) {
  const employees = [];
  for (let page = 1, pages = 1; page <= pages; page += 1) {
    const params = new URLSearchParams({ status, page: String(page), limit: '200' });
    const response = await fetch(`${BASE_URL}/employee/all?${params}`, {
      headers: { Authorization: `Bearer ${localStorage.getItem('token')}` },
      signal,
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result.message || 'Unable to load employees.');
    employees.push(...(result.employees || []));
    pages = Math.max(1, Number(result.pagination?.totalPages || 1));
  }
  return employees;
}

export function EmployeeCard({ employee, past }) {
  const url = `/admin/dashboard/employees/${employee._id}${past ? '?past=1' : ''}`;
  return (
    <article className="flex min-w-0 flex-col rounded-xl border border-light-border bg-light-card p-4 text-light-text transition-colors hover:border-primary/50 dark:border-dark-border dark:bg-dark-card dark:text-dark-text">
      <div className="flex min-w-0 items-start gap-3">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
          <UserRound className="h-5 w-5" aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <Link
            to={url}
            className="block truncate text-base font-semibold hover:text-primary hover:underline"
          >
            {employee.name || 'Unnamed employee'}
          </Link>
          <p className="truncate text-sm text-light-text/65 dark:text-dark-text/65">
            {employee.designation || 'Designation not set'}
          </p>
        </div>
        <span
          className={`shrink-0 rounded-full px-2 py-1 text-xs font-medium ${past ? 'bg-warning/10 text-warning' : 'bg-success/10 text-success'}`}
        >
          {past ? 'Past' : 'Current'}
        </span>
      </div>
      <dl className="mt-4 grid min-w-0 gap-2 border-t border-light-border pt-3 text-sm dark:border-dark-border">
        {[
          [BriefcaseBusiness, 'Code', employee.employeeCode || 'Code pending'],
          [Building2, 'Department', employee.department || 'Department not set'],
          [Mail, 'Email', employee.email || 'Email not set'],
          [Phone, 'Phone', employee.phoneNumber || 'Phone not set'],
        ].map(([Icon, label, value]) => (
          <div key={label} className="flex min-w-0 items-center gap-2">
            <Icon className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
            <dt className="sr-only">{label}</dt>
            <dd className="truncate" title={value}>
              {value}
            </dd>
          </div>
        ))}
      </dl>
      {past && employee.relievedDate && (
        <p className="mt-3 text-xs text-light-text/65 dark:text-dark-text/65">
          Relieved {new Date(employee.relievedDate).toLocaleDateString('en-IN')}
        </p>
      )}
      <Link
        to={url}
        className="mt-4 inline-flex min-h-11 items-center justify-between rounded-lg border border-light-border px-3 text-sm font-medium text-primary hover:bg-primary/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary dark:border-dark-border"
      >
        View profile <ArrowRight className="h-4 w-4" aria-hidden="true" />
      </Link>
    </article>
  );
}

const employeeMatches = (employee, query, department) =>
  (department === 'all' || employee.department === department) &&
  (!query ||
    [
      employee.name,
      employee.employeeCode,
      employee.email,
      employee.phoneNumber,
      employee.designation,
    ].some(value =>
      String(value || '')
        .toLowerCase()
        .includes(query)
    ));

function EmployeeDirectoryResults({ employees, filtered, loading, error, tab, retry }) {
  if (error)
    return (
      <div role="alert" className="rounded-xl border border-danger/30 bg-danger/5 p-5 text-danger">
        {error}{' '}
        <button type="button" onClick={retry} className="ml-2 underline">
          Try again
        </button>
      </div>
    );
  if (loading)
    return (
      <div
        role="status"
        className="rounded-xl border border-light-border bg-light-card p-10 text-center dark:border-dark-border dark:bg-dark-card"
      >
        Loading employee profiles…
      </div>
    );
  if (filtered.length)
    return (
      <div role="tabpanel" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {filtered.map(employee => (
          <EmployeeCard key={employee._id} employee={employee} past={tab === 'past'} />
        ))}
      </div>
    );
  return (
    <div className="rounded-xl border border-light-border bg-light-card p-10 text-center dark:border-dark-border dark:bg-dark-card">
      <Users className="mx-auto h-7 w-7 text-primary/60" />
      <p className="mt-3 font-medium text-light-text dark:text-dark-text">
        {employees.length
          ? 'No employees match these filters'
          : `No ${tab === 'active' ? 'current' : 'past'} employees`}
      </p>
      <p className="mt-1 text-sm text-light-text/65 dark:text-dark-text/65">
        {employees.length
          ? 'Try another search or department.'
          : 'Employees will appear here when available.'}
      </p>
    </div>
  );
}

export default function AdminManageEmployees() {
  useEnsureUrlDefaults({ tab: 'active' });
  const [groups, setGroups] = useState({ active: [], past: [] });
  const [, setSearchParams] = useSearchParams();
  const [tab, setTab] = useUrlState('tab', 'active', {
    validate: value => ['active', 'past'].includes(value),
  });
  const [query, setQuery] = useUrlState('search', '', { replace: true });
  const [department, setDepartment] = useUrlState('department', 'all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    const controller = new window.AbortController();
    setLoading(true);
    setError('');
    Promise.all([loadGroup('active', controller.signal), loadGroup('past', controller.signal)])
      .then(([active, past]) => {
        if (!controller.signal.aborted) setGroups({ active, past });
        return null;
      })
      .catch(failure => {
        if (!controller.signal.aborted) setError(failure.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [refresh]);

  const employees = groups[tab];
  const departments = useMemo(
    () => [...new Set(employees.map(item => item.department).filter(Boolean))].sort(),
    [employees]
  );
  const filtered = useMemo(
    () => employees.filter(item => employeeMatches(item, query.trim().toLowerCase(), department)),
    [employees, query, department]
  );
  const retry = () => setRefresh(value => value + 1);
  const clear = () =>
    setSearchParams(previous => {
      const next = new URLSearchParams(previous);
      next.delete('search');
      next.delete('department');
      return next;
    });

  return (
    <main className="min-h-screen bg-light-bg px-4 py-4 dark:bg-dark-bg sm:px-6 sm:py-6 lg:ml-16">
      <div className="mx-auto max-w-7xl space-y-5">
        <Header
          title="Employees"
          description="Find and manage employee profiles."
          icon={<Users className="h-8 w-8 text-primary" />}
        />
        <div className="overflow-hidden rounded-xl border border-light-border bg-light-card dark:border-dark-border dark:bg-dark-card">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-light-border p-4 dark:border-dark-border">
            <div
              role="tablist"
              aria-label="Employee status"
              className="flex gap-1 rounded-lg bg-light-bg p-1 dark:bg-dark-bg"
            >
              {[
                ['active', 'Current'],
                ['past', 'Past'],
              ].map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  role="tab"
                  aria-selected={tab === value}
                  onClick={() => setTab(value)}
                  className={`min-h-10 rounded-md px-4 text-sm font-medium ${tab === value ? 'bg-primary text-white' : 'text-light-text/70 hover:bg-primary/10 dark:text-dark-text/70'}`}
                >
                  {label} <span className="ml-1 opacity-75">{groups[value].length}</span>
                </button>
              ))}
            </div>
            <Link
              to="/admin/dashboard/employees/add"
              className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-primary px-4 text-sm font-semibold text-white hover:bg-primary-dark"
            >
              <Plus className="h-4 w-4" /> Add employee
            </Link>
          </div>
          <div className="flex flex-wrap items-center gap-3 p-4">
            <label className="relative min-w-56 flex-1">
              <span className="sr-only">Search employees</span>
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-light-text/50 dark:text-dark-text/50" />
              <input
                type="search"
                value={query}
                onChange={event => setQuery(event.target.value)}
                placeholder="Search name, code, email, phone…"
                className="min-h-11 w-full rounded-lg border border-light-border bg-light-bg pl-10 pr-3 text-sm text-light-text focus:border-primary focus:outline-none dark:border-dark-border dark:bg-dark-bg dark:text-dark-text"
              />
            </label>
            <label className="sr-only" htmlFor="employee-department">
              Department
            </label>
            <select
              id="employee-department"
              value={department}
              onChange={event => setDepartment(event.target.value)}
              className="min-h-11 rounded-lg border border-light-border bg-light-bg px-3 text-sm text-light-text dark:border-dark-border dark:bg-dark-bg dark:text-dark-text"
            >
              <option value="all">All departments</option>
              {departments.map(value => (
                <option key={value} value={value}>
                  {value}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={retry}
              aria-label="Refresh employees"
              disabled={loading}
              className="flex min-h-11 min-w-11 items-center justify-center rounded-lg border border-light-border text-primary disabled:opacity-50 dark:border-dark-border"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>
        <div className="flex items-center justify-between gap-3 text-sm text-light-text/70 dark:text-dark-text/70">
          <p>
            {loading
              ? 'Loading employees…'
              : `${filtered.length} ${tab === 'active' ? 'current' : 'past'} ${filtered.length === 1 ? 'employee' : 'employees'}`}
          </p>
          {(query || department !== 'all') && (
            <button
              type="button"
              onClick={clear}
              className="inline-flex items-center gap-1 text-primary hover:underline"
            >
              <X className="h-4 w-4" /> Clear filters
            </button>
          )}
        </div>
        <EmployeeDirectoryResults
          employees={employees}
          filtered={filtered}
          loading={loading}
          error={error}
          tab={tab}
          retry={retry}
        />
      </div>
    </main>
  );
}
