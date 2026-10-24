import React from 'react';
import { Link } from 'react-router-dom';

const available = value =>
  typeof value === 'string' && value.trim() && !['-', '—', 'N/A'].includes(value.trim());

export default function EmployeeDetails({ employee = {}, fallback = {}, link = true, children }) {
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
  return (
    <div className="min-w-0 space-y-1 whitespace-normal break-words [overflow-wrap:anywhere] text-light-text dark:text-dark-text">
      <div className="font-medium">
        {link && id ? (
          <Link
            to={`/admin/dashboard/employees/${id}`}
            className="text-inherit hover:text-primary hover:underline"
          >
            {name}
          </Link>
        ) : (
          name
        )}
      </div>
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
