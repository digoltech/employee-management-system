import React from 'react';
import { Link } from 'react-router-dom';

const available = value =>
  typeof value === 'string' && value.trim() && !['-', '—', 'N/A'].includes(value.trim());

export default function EmployeeDetails({
  employee = {},
  fallback = {},
  link = true,
  inline = false,
  children,
}) {
  const nested = typeof employee?.employee === 'object' ? employee.employee : {};
  const sources = [employee, nested, fallback];
  const field = (...keys) =>
    sources.flatMap(source => keys.map(key => source?.[key])).find(available);
  const id = employee?.employeeId || nested?._id || fallback?._id || employee?._id;
  const name = field('employeeName', 'name') || '—';
  const details = [
    ['Code', field('employeeCode')],
    ['Email', field('employeeEmail', 'email')],
    ['Dept.', field('department')],
    ['Role', field('role')],
    ['Designation', field('designation')],
  ];
  const nameNode =
    link && id ? (
      <Link
        to={`/admin/dashboard/employees/${id}`}
        className="text-inherit hover:text-primary hover:underline"
      >
        {name}
      </Link>
    ) : (
      name
    );
  if (inline)
    return (
      <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-sm text-light-text dark:text-dark-text">
        <span className="font-semibold">{nameNode}</span>
        {details
          .filter(([, value]) => value)
          .map(([label, value]) => (
            <span key={label} className="min-w-0 text-xs text-light-text/70 dark:text-dark-text/70">
              <span className="font-medium">{label}: </span>
              <span className="break-all">{value}</span>
            </span>
          ))}
        {children}
      </div>
    );
  return (
    <div className="min-w-0 space-y-1 whitespace-normal break-words [overflow-wrap:anywhere] text-light-text dark:text-dark-text">
      <div className="font-medium">{nameNode}</div>
      {details
        .filter(([, value]) => value)
        .map(([label, value]) => (
          <div
            key={label}
            className="text-xs break-words text-light-text/70 dark:text-dark-text/70"
          >
            <span className="font-medium">{label}: </span>
            <span className={label === 'Email' ? 'break-all' : ''}>{value}</span>
          </div>
        ))}
      {children}
    </div>
  );
}
