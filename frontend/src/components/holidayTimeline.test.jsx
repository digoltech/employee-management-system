// eslint-disable-next-line import/no-unresolved -- Bun provides this module at runtime.
import { expect, test } from 'bun:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { StaticRouter } from 'react-router-dom';

import HolidayTimeline from './holidayTimeline';

test('admin holidays use the compact dashboard card while employee holidays retain their view', () => {
  const admin = renderToStaticMarkup(
    <StaticRouter>
      <HolidayTimeline audience="admin" />
    </StaticRouter>
  );
  const employee = renderToStaticMarkup(
    <StaticRouter>
      <HolidayTimeline />
    </StaticRouter>
  );
  expect(admin).toContain('Employee Holidays (0)');
  expect(admin).toContain('Upcoming');
  expect(admin).not.toContain('Assigned fixed holidays and redeemed floating holidays');
  expect(employee).toContain('Your holidays');
});
