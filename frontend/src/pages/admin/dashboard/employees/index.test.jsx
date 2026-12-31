// eslint-disable-next-line import/no-unresolved -- Bun provides this module at runtime.
import { expect, test } from 'bun:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { StaticRouter } from 'react-router-dom';

import { EmployeeCard } from './index';

test('employee profile cards keep current and past profile routes clear', () => {
  const employee = {
    _id: '507f1f77bcf86cd799439011',
    name: 'Anu Sharma',
    employeeCode: 'A001',
    designation: 'Designer',
    department: 'Product',
    email: 'anu@example.com',
    phoneNumber: '+919876543210',
    relievedDate: '2026-10-01T00:00:00Z',
  };
  const current = renderToStaticMarkup(
    <StaticRouter>
      <EmployeeCard employee={employee} past={false} />
    </StaticRouter>
  );
  const past = renderToStaticMarkup(
    <StaticRouter>
      <EmployeeCard employee={employee} past />
    </StaticRouter>
  );
  expect(current).toContain('Anu Sharma');
  expect(current).toContain('View profile');
  expect(current).not.toContain('?past=1');
  expect(past).toContain('?past=1');
  expect(past).toContain('Relieved');
});
