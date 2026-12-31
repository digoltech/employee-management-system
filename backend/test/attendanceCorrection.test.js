import { afterAll, beforeAll, expect, test } from 'bun:test';
import mongoose from 'mongoose';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import Attendance from '../src/models/attendanceSchema.js';
import Correction from '../src/models/attendanceCorrectionSchema.js';
import Audit from '../src/models/attendanceAuditSchema.js';
import Employee from '../src/models/employeeSchema.js';
import LateCheckIn from '../src/models/lateCheckInSchema.js';
import Payroll from '../src/models/payrollSchema.js';
import {
  decideCorrection,
  deleteCorrection,
} from '../src/controllers/attendanceCorrectionController.js';
import { waitForAttendanceRecalculations } from '../src/services/attendanceTransactionService.js';

let replica;
beforeAll(async () => {
  replica = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  await mongoose.connect(replica.getUri());
});
afterAll(async () => {
  await waitForAttendanceRecalculations();
  await mongoose.disconnect();
  await replica.stop();
});

const response = () => ({
  statusCode: 200,
  status(code) {
    this.statusCode = code;
    return this;
  },
  json(body) {
    this.body = body;
    return this;
  },
});

test('admin approves a changed check-in after reviewing the latest attendance', async () => {
  const employee = await Employee.create({
    name: 'Correction Employee',
    employeeCode: 'CORRECTION-1',
    email: 'correction@example.test',
    phoneNumber: '1000000000',
    password: 'unused',
  });
  const date = new Date('2026-11-04T00:00:00+05:30');
  const original = new Date('2026-11-04T09:00:00+05:30');
  const latest = new Date('2026-11-04T09:15:00+05:30');
  const requested = new Date('2026-11-04T08:30:00+05:30');
  const checkout = new Date('2026-11-04T18:00:00+05:30');
  const attendance = await Attendance.create({
    employee: employee._id,
    employeeEmail: employee.email,
    date,
    checkInTime: original,
    checkOutTime: checkout,
    revision: 0,
    manualPayrollStatus: 'half-day',
    halfDay: true,
    lateCheckIn: true,
    totalWorkingTime: 100,
    totalRecessDuration: 3600000,
    recessSessions: [
      {
        startTime: new Date('2026-11-04T13:00:00+05:30'),
        endTime: new Date('2026-11-04T14:00:00+05:30'),
        duration: 3600000,
      },
    ],
  });
  await LateCheckIn.create({
    employee: employee._id,
    employeeEmail: employee.email,
    date,
    lateByMinutes: 20,
    predefinedCheckInTime: new Date('2026-11-04T09:30:00+05:30').toISOString(),
    actualCheckInTime: latest,
  });
  const correction = await Correction.create({
    employee: employee._id,
    date,
    attendance: attendance._id,
    baseRevision: 0,
    proposed: { checkInTime: requested },
    reason: 'Check-in camera failed at the entrance.',
  });
  attendance.checkInTime = latest;
  await attendance.save();

  const req = {
    params: { id: String(correction._id) },
    user: { _id: new mongoose.Types.ObjectId(), role: 'admin' },
    body: {
      decision: 'approved',
      expectedRevision: 0,
      expectedAttendanceId: String(attendance._id),
      expectedAttendanceRevision: 0,
    },
  };
  const stale = response();
  await decideCorrection(req, stale);
  expect(stale.statusCode).toBe(409);
  expect(stale.body.code).toBe('STALE_ATTENDANCE');

  req.body.expectedAttendanceRevision = 1;
  const approved = response();
  await decideCorrection(req, approved);
  expect(approved.statusCode).toBe(200);
  expect(approved.body.request.status).toBe('approved');
  const saved = await Attendance.findById(attendance._id);
  expect(saved.checkInTime.getTime()).toBe(requested.getTime());
  expect(saved.checkOutTime.getTime()).toBe(checkout.getTime());
  expect(saved.revision).toBe(2);
  expect(saved.totalWorkingTime).toBe(510);
  expect(saved.halfDay).toBe(false);
  expect(saved.manualPayrollStatus).toBeNull();
  expect(saved.lateCheckIn).toBe(false);
  expect(saved.currentStatus).toBe('Checked Out');
  expect(await LateCheckIn.countDocuments({ employee: employee._id, date })).toBe(0);

  const shorter = await Correction.create({
    employee: employee._id,
    date,
    attendance: attendance._id,
    baseRevision: 2,
    proposed: {
      checkInTime: new Date('2026-11-04T10:00:00+05:30'),
      checkOutTime: new Date('2026-11-04T15:00:00+05:30'),
    },
    reason: 'Correct both punches after checking the shift log.',
  });
  req.params.id = String(shorter._id);
  req.body.expectedAttendanceRevision = 2;
  const shortened = response();
  await decideCorrection(req, shortened);
  expect(shortened.statusCode).toBe(200);
  const halfDay = await Attendance.findById(attendance._id);
  expect(halfDay.totalWorkingTime).toBe(240);
  expect(halfDay.halfDay).toBe(true);
  expect(halfDay.lateCheckIn).toBe(true);
  const late = await LateCheckIn.find({ employee: employee._id, date });
  expect(late).toHaveLength(1);
  expect(late[0].lateByMinutes).toBe(30);

  const clipped = await Correction.create({
    employee: employee._id,
    date,
    attendance: attendance._id,
    baseRevision: 3,
    proposed: {
      checkInTime: new Date('2026-11-04T12:30:00+05:30'),
      checkOutTime: new Date('2026-11-04T13:30:00+05:30'),
    },
    reason: 'The actual shift was one hour around the break.',
  });
  req.params.id = String(clipped._id);
  req.body.expectedAttendanceRevision = 3;
  const clippedResult = response();
  await decideCorrection(req, clippedResult);
  expect(clippedResult.statusCode).toBe(200);
  const clippedAttendance = await Attendance.findById(attendance._id);
  expect(clippedAttendance.totalRecessDuration).toBe(1800000);
  expect(clippedAttendance.totalWorkingTime).toBe(30);
});

test('admin approval updates attendance without changing paid payroll', async () => {
  const employee = await Employee.create({
    name: 'Paid Correction Employee',
    employeeCode: 'CORRECTION-PAID',
    email: 'paid-correction@example.test',
    phoneNumber: '1000000002',
    password: 'unused',
  });
  const date = new Date('2026-10-05T00:00:00+05:30');
  const attendance = await Attendance.create({
    employee: employee._id,
    employeeEmail: employee.email,
    date,
    checkInTime: new Date('2026-10-05T09:30:00+05:30'),
    checkOutTime: new Date('2026-10-05T18:00:00+05:30'),
    revision: 0,
  });
  const payroll = await Payroll.create({
    employee: employee._id,
    month: 10,
    year: 2026,
    status: 'paid',
    totalSalary: 12345,
  });
  const correction = await Correction.create({
    employee: employee._id,
    date,
    attendance: attendance._id,
    baseRevision: 0,
    proposed: { checkInTime: new Date('2026-10-05T09:00:00+05:30') },
    reason: 'Admin verified the actual arrival time.',
  });
  const result = response();
  await decideCorrection(
    {
      params: { id: String(correction._id) },
      user: { _id: new mongoose.Types.ObjectId(), role: 'admin' },
      body: {
        decision: 'approved',
        expectedRevision: 0,
        expectedAttendanceId: String(attendance._id),
        expectedAttendanceRevision: 0,
      },
    },
    result
  );
  expect(result.statusCode).toBe(200);
  expect(result.body.payrollPending).toBe(false);
  expect((await Attendance.findById(attendance._id)).checkInTime.getTime()).toBe(
    new Date('2026-10-05T09:00:00+05:30').getTime()
  );
  expect((await Payroll.findById(payroll._id)).totalSalary).toBe(12345);
  expect(
    await Audit.countDocuments({ request: correction._id, action: 'attendance_changed' })
  ).toBe(1);
});

test('only the owner or admin can delete a pending request', async () => {
  const owner = await Employee.create({
    name: 'Request Owner',
    employeeCode: 'CORRECTION-2',
    email: 'owner@example.test',
    phoneNumber: '1000000001',
    password: 'unused',
  });
  const other = new mongoose.Types.ObjectId();
  const date = new Date('2026-11-03T00:00:00+05:30');
  const makeRequest = () =>
    Correction.create({
      employee: owner._id,
      date,
      baseRevision: 0,
      proposed: { checkInTime: new Date('2026-11-03T09:00:00+05:30') },
      reason: 'I need the missed check-in corrected.',
    });
  const item = await makeRequest();
  const req = {
    params: { id: String(item._id) },
    user: { _id: other, role: 'employee' },
    body: { expectedRevision: 0 },
  };
  const denied = response();
  await deleteCorrection(req, denied);
  expect(denied.statusCode).toBe(409);
  expect(await Correction.exists({ _id: item._id })).toBeTruthy();

  req.user._id = owner._id;
  const deleted = response();
  await deleteCorrection(req, deleted);
  expect(deleted.statusCode).toBe(200);
  expect(await Correction.exists({ _id: item._id })).toBeNull();
  expect(await Audit.exists({ request: item._id, action: 'request_deleted' })).toBeTruthy();

  const adminItem = await makeRequest();
  req.params.id = String(adminItem._id);
  req.user = { _id: other, role: 'admin' };
  const adminDeleted = response();
  await deleteCorrection(req, adminDeleted);
  expect(adminDeleted.statusCode).toBe(200);

  const approved = await Correction.create({
    employee: owner._id,
    date,
    baseRevision: 0,
    proposed: { checkInTime: new Date('2026-11-03T09:00:00+05:30') },
    reason: 'This approved request must remain in history.',
    status: 'approved',
  });
  req.params.id = String(approved._id);
  const protectedResult = response();
  await deleteCorrection(req, protectedResult);
  expect(protectedResult.statusCode).toBe(409);
  expect(await Correction.exists({ _id: approved._id })).toBeTruthy();
});
