import test from 'node:test';
import assert from 'node:assert/strict';
import { FULL_DAY_MINUTES, getWorkedDayStatus } from '../src/utils/attendanceTimeUtils.js';
import { attendanceLateness } from '../src/utils/attendancePolicy.js';

test('seven worked hours is a full day; under four hours is absent', () => {
  const settings = { totalWorkingHours: 420, minAbsentHours: 240 };
  assert.equal(FULL_DAY_MINUTES, 420);
  assert.equal(getWorkedDayStatus(239, settings), 'absent');
  assert.equal(getWorkedDayStatus(240, settings), 'half-day');
  assert.equal(getWorkedDayStatus(419, settings), 'half-day');
  assert.equal(getWorkedDayStatus(420, settings), 'full-day');
  assert.equal(getWorkedDayStatus(421, settings), 'full-day');
});

test('lateness shares grace boundaries, zero-grace overrides and nonnegative early-arrival minutes', () => {
  const employee = { predefinedCheckInTime: '09:30' };
  const settings = { lateByMinutes: 15 };
  const record = { date: new Date('2026-10-24T18:30:00Z') };
  assert.equal(
    attendanceLateness({ ...record, checkInTime: '2026-10-25T04:15:00Z' }, employee, settings)
      .lateCheckIn,
    false
  );
  assert.equal(
    attendanceLateness({ ...record, checkInTime: '2026-10-25T04:16:00Z' }, employee, settings)
      .lateCheckIn,
    true
  );
  assert.equal(
    attendanceLateness({ ...record, checkInTime: '2026-10-25T03:30:00Z' }, employee, settings)
      .lateByMinutes,
    0
  );
  assert.equal(
    attendanceLateness({ ...record, checkInTime: '2026-10-25T04:01:00Z' }, employee, settings, {
      penalties: { graceTime: '00:00' },
    }).lateCheckIn,
    true
  );
});

test('uses stored settings rather than forcing fixed thresholds or legacy full-day hours', () => {
  assert.equal(
    getWorkedDayStatus(420, { totalWorkingHours: 420, fullDayHours: 450, minAbsentHours: 240 }),
    'full-day'
  );
  assert.equal(
    getWorkedDayStatus(420, { totalWorkingHours: 480, minAbsentHours: 240 }),
    'half-day'
  );
  assert.equal(
    getWorkedDayStatus(239, { totalWorkingHours: 480, minAbsentHours: 180 }),
    'half-day'
  );
});
