import { expect, test } from 'bun:test';
import { classifyPayrollDays } from '../src/utils/payrollDayClassification.js';
import { resolveAttendanceCredit } from '../src/utils/attendancePolicy.js';
import { validatePayrollLeaveOffset } from '../src/utils/payrollCalculation.js';
import {
  attendanceTimingEvidence,
  classifyLegacyPayrollBreakdown,
  reconcileBreakdown,
} from '../src/utils/payrollBreakdown.js';

const ist = (day) => new Date(`2026-10-${String(day).padStart(2, '0')}T09:30:00+05:30`);
const record = (day, extra = {}) => ({
  date: ist(day),
  checkInTime: ist(day),
  checkOutTime: new Date(ist(day).getTime() + 8 * 3600000),
  totalWorkingTime: 420,
  ...extra,
});

test('checkout pending earns a full day, while a checked-out short day is separate from absence', () => {
  expect(resolveAttendanceCredit(record(1, { checkOutTime: null, totalWorkingTime: 0 }))).toBe(
    'full-day'
  );
  expect(resolveAttendanceCredit(record(1, { totalWorkingTime: 60 }))).toBe('short-day');
  expect(resolveAttendanceCredit(record(1, { checkInTime: null }))).toBe('absent');
  expect(resolveAttendanceCredit(record(1, { manualPayrollStatus: 'absent' }))).toBe('absent');
});

test('payroll categories keep leave, short days, upcoming days and holidays out of absent days', () => {
  const result = classifyPayrollDays({
    month: 10,
    year: 2026,
    asOf: new Date('2026-10-10T12:00:00+05:30'),
    holidayDays: new Set(['2026-10-05']),
    attendance: [
      record(1, { checkOutTime: null, totalWorkingTime: 0 }),
      record(6, { totalWorkingTime: 60 }),
      record(9, { manualPayrollStatus: 'absent' }),
    ],
    paidLeaveEntries: [
      { leave: { _id: 'unpaid' }, days: 0, eligibleDateKeys: ['2026-10-07'] },
      { leave: { _id: 'paid' }, days: 1, eligibleDateKeys: ['2026-10-08'] },
    ],
  });
  const byDate = Object.fromEntries(result.days.map((day) => [day.date, day]));
  expect(byDate['2026-10-01'].kind).toBe('full-day');
  expect(byDate['2026-10-01'].checkoutPending).toBe(true);
  expect(byDate['2026-10-02'].kind).toBe('absent');
  expect(byDate['2026-10-05']).toBeUndefined();
  expect(byDate['2026-10-06'].kind).toBe('short-day');
  expect(byDate['2026-10-07'].kind).toBe('unpaid-leave');
  expect(byDate['2026-10-08'].kind).toBe('paid-leave');
  expect(byDate['2026-10-09'].kind).toBe('absent');
  expect(byDate['2026-10-10'].kind).toBe('pending');
  expect(byDate['2026-10-11']).toBeUndefined();
  expect(result.absentDays).toBe(3);
  expect(result.checkoutPendingDays).toBe(1);
  expect(result.unpaidLeaveDays).toBe(1);
  expect(result.shortDays).toBe(1);
  expect(result.paidLeaves).toBe(1);
});

test('leave offset uses whole days, never exceeds penalty or available quota', () => {
  const option = { maximumSelectableDays: 2 };
  expect(validatePayrollLeaveOffset({ days: 1, grossPenalty: 1000, dailyWage: 1000, option })).toBe(
    1000
  );
  expect(() =>
    validatePayrollLeaveOffset({ days: 0.5, grossPenalty: 1000, dailyWage: 1000, option })
  ).toThrow();
  expect(() =>
    validatePayrollLeaveOffset({ days: 2, grossPenalty: 1500, dailyWage: 1000, option })
  ).toThrow();
  expect(() =>
    validatePayrollLeaveOffset({
      days: 1,
      grossPenalty: 1000,
      dailyWage: 1000,
      option: { maximumSelectableDays: 0 },
    })
  ).toThrow();
});

test('days before joining do not count as absences', () => {
  const result = classifyPayrollDays({
    month: 10,
    year: 2026,
    employee: { joinedDate: new Date('2026-10-05T09:00:00+05:30') },
    asOf: new Date('2026-10-06T20:00:00+05:30'),
  });
  expect(result.beforeJoiningDays).toBe(3);
  expect(result.days.find((day) => day.date === '2026-10-03').kind).toBe('before-joining');
  expect(result.days.find((day) => day.date === '2026-10-05').kind).toBe('absent');
});

test('older saved evidence is classified without changing historical amounts', () => {
  const items = [
    { date: '2026-10-01', reason: 'No credited attendance / unpaid day', quantity: 1, amount: 100 },
    { date: null, reason: 'Unpaid portion of approved leave: personal', quantity: 1, amount: 100 },
    { date: '2026-10-03', reason: 'Absent after early checkout', quantity: 1, amount: 100 },
    {
      date: '2026-10-04',
      reason: 'Checkout pending / no credited attendance',
      quantity: 1,
      amount: 100,
    },
  ];
  const saved = {
    month: 10,
    year: 2026,
    unpaidDays: 4,
    dailyWage: 100,
    processedAt: new Date('2026-10-31T20:00:00+05:30'),
  };
  const old = {
    month: 10,
    year: 2026,
    components: {
      unpaidDays: { label: 'Unpaid days', unit: 'days', total: 4, amountTotal: 400, items },
    },
  };
  const classified = classifyLegacyPayrollBreakdown(reconcileBreakdown(old, saved, 'saved'), saved);
  expect(classified.components.absentDays.total).toBe(1);
  expect(classified.components.unpaidLeaveDays.total).toBe(1);
  expect(classified.components.shortDays.total).toBe(1);
  expect(classified.components.legacyUnclassifiedDays.total).toBe(1);
  expect(classified.components.unpaidDays).toBeUndefined();
  expect(
    Object.values(classified.components).reduce((sum, part) => sum + part.amountTotal, 0)
  ).toBe(400);
});

test('dated payroll evidence preserves recorded punches, recess, and worked minutes', () => {
  const checkInTime = ist(14);
  const checkOutTime = new Date(checkInTime.getTime() + 7 * 3600000);
  const startTime = new Date(checkInTime.getTime() + 3 * 3600000);
  const endTime = new Date(startTime.getTime() + 30 * 60000);
  const evidence = attendanceTimingEvidence({
    checkInTime,
    checkOutTime,
    totalWorkingTime: 390,
    totalRecessDuration: 30 * 60000,
    recessSessions: [{ startTime, endTime, duration: 30 * 60000 }],
  });
  expect(evidence).toEqual({
    checkInTime,
    checkOutTime,
    totalWorkingTime: 390,
    totalRecessDuration: 30 * 60000,
    recessSessions: [{ startTime, endTime }],
  });
  expect(
    attendanceTimingEvidence({ checkInTime, checkOutTime: null, totalWorkingTime: 0 })
      .totalWorkingTime
  ).toBeNull();
  expect(attendanceTimingEvidence({ checkInTime, generatedForLeave: true })).toBeNull();
});
