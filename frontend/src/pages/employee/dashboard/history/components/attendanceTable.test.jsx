// eslint-disable-next-line import/no-unresolved -- Bun provides this module at runtime.
import { expect, test } from 'bun:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { StaticRouter } from 'react-router-dom';

import AttendanceTable from './attendanceTable';

test('employee history uses the same five grouped attendance columns', () => {
  const html = renderToStaticMarkup(
    <StaticRouter>
      <AttendanceTable
        filteredRecords={[
          {
            _id: '507f1f77bcf86cd799439011',
            date: '2026-10-14T04:00:00Z',
            currentStatus: 'Short Day',
            checkInTime: '2026-10-14T04:00:00Z',
            checkOutTime: '2026-10-14T08:00:00Z',
            totalWorkingTime: 210,
            totalRecessDuration: 30 * 60000,
            recessSessions: [
              { startTime: '2026-10-14T06:00:00Z', endTime: '2026-10-14T06:30:00Z' },
            ],
          },
        ]}
        sortConfig={{ key: 'date', direction: 'ascending' }}
        handleSort={() => {}}
        onLocationClick={() => {}}
        onRequestCorrection={() => {}}
        employeeDetails={<span>Employee</span>}
      />
    </StaticRouter>
  );
  expect(html.match(/<th\b/g)).toHaveLength(5);
  expect(html).toContain('Check-in data');
  const cells = html.split('</td>');
  expect(cells).toHaveLength(6);
  expect(cells[1]).toContain('Short Day');
  expect(cells[1]).toContain('14-Oct-2026');
  expect(cells[1]).toContain('Request correction');
  expect(cells[2]).toContain('View check-in proof');
  expect(cells[3]).toContain('Total break: 0h 30m');
  expect(cells[3]).toContain('Start:');
  expect(cells[3]).toContain('End:');
  expect(cells[4]).toContain('Total worked: 3h 30m');
});
