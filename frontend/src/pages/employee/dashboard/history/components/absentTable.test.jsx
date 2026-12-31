// eslint-disable-next-line import/no-unresolved -- Bun provides this module at runtime.
import { expect, test } from 'bun:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import AbsentTable from './absentTable';

test('employee absence history distinguishes today and only offers corrections for absences', () => {
  const html = renderToStaticMarkup(
    <AbsentTable
      filteredAbsentDays={[
        { date: '2026-11-09T00:00:00Z', dateKey: '2026-11-09', status: 'absent' },
        { date: '2026-11-16T00:00:00Z', dateKey: '2026-11-16', status: 'current-day' },
      ]}
      sortConfig={{ key: 'date', direction: 'ascending' }}
      handleSort={() => {}}
      onRequestCorrection={() => {}}
      employeeDetails={<span>Employee</span>}
    />
  );
  expect(html.match(/<th\b/g)).toHaveLength(3);
  expect(html.match(/<td\b/g)).toHaveLength(6);
  expect(html).toContain('Current day');
  expect(html).toContain('Attendance is still in progress');
  expect(html.match(/Request correction/g)).toHaveLength(1);
});
