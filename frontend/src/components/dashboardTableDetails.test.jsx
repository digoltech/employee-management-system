// eslint-disable-next-line import/no-unresolved -- Bun provides this module at runtime.
import { describe, expect, test } from 'bun:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import DateDay from './dateDay';
import EmployeeDetails from './employeeDetails';

describe('dashboard table details', () => {
  test('combines nested daily-report employee details with directory fallback', () => {
    const html = renderToStaticMarkup(
      <EmployeeDetails
        link={false}
        employee={{
          employee: { name: 'Asha', employeeCode: 'EMP-12', email: 'asha@example.test' },
        }}
        fallback={{ department: 'Design', role: 'employee', designation: 'Designer' }}
      />
    );
    for (const value of ['Asha', 'EMP-12', 'asha@example.test', 'Design', 'employee', 'Designer']) {
      expect(html).toContain(value);
    }
  });

  test('omits unavailable optional fields and uses real fallback values', () => {
    const html = renderToStaticMarkup(
      <EmployeeDetails
        link={false}
        employee={{ name: 'Asha', department: '-', email: 'N/A' }}
        fallback={{ department: 'Design' }}
      />
    );
    expect(html).toContain('Design');
    expect(html).not.toContain('Email:');
    expect(html).not.toContain('Role:');
    expect(html).not.toContain('Designation:');
  });

  test('shows date and weekday together in IST at a UTC day boundary', () => {
    const html = renderToStaticMarkup(<DateDay value="2026-10-22T20:00:00Z" />);
    expect(html).toContain('23');
    expect(html).toContain('Oct');
    expect(html).toContain('2026');
    expect(html).toContain('Friday');
  });

  test('handles absent or invalid dates without Invalid Date text', () => {
    expect(renderToStaticMarkup(<DateDay value={null} />)).toContain('—');
    expect(renderToStaticMarkup(<DateDay value="N/A" />)).toContain('—');
  });
});
