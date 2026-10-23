import assert from 'node:assert/strict';
import test from 'node:test';

import { getAttendanceHighlight } from './attendanceHighlights';

test('half-day and late highlights use saved flags, never hours or inferred labels', () => {
  assert.equal(
    getAttendanceHighlight({ status: 'half-day', halfDay: false, totalWorkingTime: 300 }),
    ''
  );
  assert.equal(
    getAttendanceHighlight({ status: 'full-day', halfDay: true, totalWorkingTime: 480 }),
    'attendance-row-half-day'
  );
  assert.equal(
    getAttendanceHighlight({ checkInTime: '2026-10-23T05:00:00Z', lateCheckIn: false }),
    ''
  );
  assert.equal(getAttendanceHighlight({ lateCheckIn: true }), 'attendance-row-late');
});

test('holiday, early checkout and pending highlights retain their priority', () => {
  assert.equal(
    getAttendanceHighlight({ status: 'holiday', halfDay: true, lateCheckIn: true }),
    'attendance-row-holiday'
  );
  assert.equal(
    getAttendanceHighlight({ statusLabel: 'Absent (Early Checkout)', lateCheckIn: true }),
    'attendance-row-early-checkout'
  );
  assert.equal(
    getAttendanceHighlight({ statusLabel: 'Checkout Pending', halfDay: true, lateCheckIn: true }),
    'attendance-row-pending'
  );
});
