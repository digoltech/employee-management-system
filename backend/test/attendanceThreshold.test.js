import test from 'node:test';
import assert from 'node:assert/strict';
import { FULL_DAY_MINUTES, getWorkedDayStatus } from '../src/utils/attendanceTimeUtils.js';

test('seven worked hours is a full day; under four hours is absent', () => {
  const settings = { totalWorkingHours: 420, minAbsentHours: 240 };
  assert.equal(FULL_DAY_MINUTES, 420);
  assert.equal(getWorkedDayStatus(239, settings), 'absent');
  assert.equal(getWorkedDayStatus(240, settings), 'half-day');
  assert.equal(getWorkedDayStatus(419, settings), 'half-day');
  assert.equal(getWorkedDayStatus(420, settings), 'full-day');
  assert.equal(getWorkedDayStatus(421, settings), 'full-day');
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
