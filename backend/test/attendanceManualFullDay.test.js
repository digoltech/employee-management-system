import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getManualFullDayTimes,
  calculateWorkingMinutes,
  FULL_DAY_MINUTES,
} from '../src/utils/attendanceTimeUtils.js';
import { getStartOfIstDay } from '../src/utils/timezoneUtils.js';

const checkInTime = new Date('2026-10-23T04:00:00Z');
const hour = 3600000;

test('manual full day adds one hour of break only when missing, including repeated overrides', () => {
  const first = getManualFullDayTimes({}, checkInTime);
  const repeated = getManualFullDayTimes(first, checkInTime);
  assert.equal(first.totalRecessDuration, hour);
  assert.deepEqual(repeated, first);
  assert.equal(
    calculateWorkingMinutes({ ...first, dayStart: getStartOfIstDay(checkInTime) }),
    FULL_DAY_MINUTES
  );
});

test('manual full day preserves recorded breaks rather than adding another hour', () => {
  const result = getManualFullDayTimes({ totalRecessDuration: 45 * 60000 }, checkInTime);
  assert.equal(result.totalRecessDuration, 45 * 60000);
  assert.equal(result.checkOutTime - checkInTime, (FULL_DAY_MINUTES + 45) * 60000);
});

test('manual full day recovers an existing break from recess sessions', () => {
  const result = getManualFullDayTimes({ recessSessions: [{ duration: 30 * 60000 }] }, checkInTime);
  assert.equal(result.totalRecessDuration, 30 * 60000);
});
