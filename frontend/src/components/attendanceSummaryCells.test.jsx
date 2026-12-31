// eslint-disable-next-line import/no-unresolved -- Bun provides this module at runtime.
import { expect, test } from 'bun:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { StaticRouter } from 'react-router-dom';

import AttendanceSummaryCells from './attendanceSummaryCells';

const render = record =>
  renderToStaticMarkup(
    <StaticRouter>
      <table>
        <tbody>
          <tr>
            <AttendanceSummaryCells
              record={record}
              selectedDate={new Date('2026-10-01T04:00:00Z')}
              onLocationClick={() => {}}
            />
          </tr>
        </tbody>
      </table>
    </StaticRouter>
  );

test('attendance table groups date and status, check-in proof, breaks, and checkout into five cells', () => {
  const html = render({
    _id: '507f1f77bcf86cd799439011',
    employeeName: 'Hafiza',
    date: '2026-10-01T04:00:00Z',
    realtimeStatus: 'Half Day',
    checkInTime: '2026-10-01T04:00:00Z',
    checkOutTime: '2026-10-01T11:00:00Z',
    checkInLocation: { latitude: 23.1, longitude: 72.5 },
    checkOutLocation: { latitude: 23.2, longitude: 72.6 },
    totalRecessDuration: 30 * 60000,
    totalWorkTime: 390,
    recessSessions: [
      {
        startTime: '2026-10-01T07:00:00Z',
        endTime: '2026-10-01T07:30:00Z',
        startLocation: { latitude: 23.3, longitude: 72.7 },
        endLocation: { latitude: 23.4, longitude: 72.8 },
      },
    ],
  });
  const cells = html.split('</td>');
  expect(cells).toHaveLength(6);
  expect(cells[1]).toContain('Half Day');
  expect(cells[1]).toContain('01-Oct-2026');
  expect(cells[1]).toContain('Thursday');
  expect(cells[2]).toContain('View check-in proof');
  expect(cells[2]).not.toContain('Check-in location');
  expect(cells[3]).toContain('Total break: 0h 30m');
  expect(cells[3]).toContain('Start:');
  expect(cells[3]).toContain('End:');
  expect(cells[3]).toContain('Start location:');
  expect(cells[3]).toContain('End location:');
  expect(cells[4]).toContain('Check-out location');
  expect(cells[4]).toContain('Total worked: 6h 30m');
});

test('attendance table shows pending checkout and break times even without locations', () => {
  const html = render({
    _id: '507f1f77bcf86cd799439012',
    employeeName: 'Example',
    checkInTime: '2026-10-01T04:00:00Z',
    checkOutTime: 'N/A',
    recessSessions: [{ startTime: '2026-10-01T07:00:00Z', endTime: null }],
    totalWorkTime: 120,
  });
  expect(html).toContain('Pending checkout');
  expect(html).toContain('End: Pending');
  expect(html).toContain('Worked so far: 2h 00m');
  expect(html).toContain('Not recorded');
  expect(html).not.toContain('Invalid Date');
});
