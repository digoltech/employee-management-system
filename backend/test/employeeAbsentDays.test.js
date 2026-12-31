import { expect, test } from 'bun:test';

import { buildEmployeeAbsentDays } from '../src/utils/employeeAbsentDays.js';
import { getIstDayStartFromParts } from '../src/utils/timezoneUtils.js';

const day = (number) => getIstDayStartFromParts(2026, 11, number);
const asOf = new Date('2026-11-16T12:00:00+05:30');

test('current day is labelled separately and checkout pending is never a missing check-in', () => {
  const attendanceByDate = new Map([
    ['2026-11-13', { checkInTime: new Date('2026-11-13T09:00:00+05:30') }],
    [
      '2026-11-14',
      {
        checkInTime: new Date('2026-11-14T09:00:00+05:30'),
        manualPayrollStatus: 'absent',
      },
    ],
  ]);
  const result = buildEmployeeAbsentDays({
    start: day(13),
    end: day(17),
    attendanceByDate,
    asOf,
  });

  expect(result.totalAbsents).toBe(1);
  expect(result.absentDays.map(({ dateKey, status }) => [dateKey, status])).toEqual([
    ['2026-11-14', 'absent'],
    ['2026-11-16', 'current-day'],
  ]);
});

test('checked-in current day and holidays stay out of the absent list', () => {
  const attendanceByDate = new Map([
    ['2026-11-16', { checkInTime: new Date('2026-11-16T09:00:00+05:30') }],
  ]);
  const result = buildEmployeeAbsentDays({
    start: day(12),
    end: day(17),
    attendanceByDate,
    holidayDates: new Set(['2026-11-12']),
    asOf,
  });

  expect(result.absentDays.map(({ dateKey, status }) => [dateKey, status])).toEqual([
    ['2026-11-13', 'absent'],
    ['2026-11-14', 'absent'],
  ]);
  expect(result.totalAbsents).toBe(2);
});
