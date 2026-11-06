import { afterAll, beforeAll, expect, test } from 'bun:test';
import mongoose from 'mongoose';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import Attendance from '../src/models/attendanceSchema.js';
import Correction from '../src/models/attendanceCorrectionSchema.js';
import Employee from '../src/models/employeeSchema.js';
import { decideCorrection } from '../src/controllers/attendanceCorrectionController.js';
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
});
