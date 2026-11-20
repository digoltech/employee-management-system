import { afterAll, beforeAll, expect, test } from 'bun:test';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import DailyReport from '../src/models/dailyReportSchema.js';
import Attendance from '../src/models/attendanceSchema.js';
import { checkOut } from '../src/controllers/attendanceController.js';
import {
  createDailyReport,
  updateOwnDailyReport,
} from '../src/controllers/dailyReportController.js';
import { getIstDayKey, getStartOfIstDay } from '../src/utils/dailyReportUtils.js';

let mongo;
beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
});
afterAll(async () => {
  await mongoose.disconnect();
  await mongo.stop();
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

test('saving daily work creates a draft and editing a submitted report marks it edited', async () => {
  const employeeId = new mongoose.Types.ObjectId();
  await Attendance.create({
    employee: employeeId,
    employeeEmail: 'draft@example.test',
    date: getStartOfIstDay(),
    checkInTime: new Date(),
  });
  const req = { user: { _id: employeeId, role: 'employee' }, body: { report: 'Task one' } };
  const saved = response();
  await createDailyReport(req, saved);
  expect(saved.statusCode).toBe(200);
  expect(saved.body.dailyReport.status).toBe('draft');
  expect(saved.body.dailyReport.editedAt).toBeNull();

  const draft = await DailyReport.findById(saved.body.dailyReport._id);
  draft.status = 'submitted';
  draft.submittedAt = new Date();
  await draft.save();

  const edited = response();
  await updateOwnDailyReport(
    { ...req, params: { reportId: draft.id }, body: { report: 'Task one\nTask two' } },
    edited
  );
  expect(edited.statusCode).toBe(200);
  expect(edited.body.dailyReport.status).toBe('submitted');
  expect(edited.body.dailyReport.editedAt).toBeInstanceOf(Date);

  const originalEditTime = edited.body.dailyReport.editedAt.getTime();
  const unchanged = response();
  await updateOwnDailyReport(
    { ...req, params: { reportId: draft.id }, body: { report: 'Task one\nTask two' } },
    unchanged
  );
  expect(unchanged.body.dailyReport.editedAt.getTime()).toBe(originalEditTime);
});

test('reports created before draft status existed remain editable as submitted reports', async () => {
  const employeeId = new mongoose.Types.ObjectId();
  const legacy = await DailyReport.create({
    employee: employeeId,
    dayKey: getIstDayKey(),
    reportDate: getStartOfIstDay(),
    reportText: 'Old work',
    createdBy: employeeId,
    createdByRole: 'employee',
  });
  const edited = response();
  await updateOwnDailyReport(
    {
      user: { _id: employeeId, role: 'employee' },
      params: { reportId: legacy.id },
      body: { report: 'Updated old work' },
    },
    edited
  );
  expect(edited.body.dailyReport.status).toBeUndefined();
  expect(edited.body.dailyReport.editedAt).toBeInstanceOf(Date);
});

test('checkout submits saved daily work', async () => {
  const employeeId = new mongoose.Types.ObjectId();
  await Attendance.create({
    employee: employeeId,
    employeeEmail: 'checkout@example.test',
    date: getStartOfIstDay(),
    checkInTime: new Date(Date.now() - 60 * 60 * 1000),
  });
  const saved = response();
  await createDailyReport(
    {
      user: { _id: employeeId, role: 'employee' },
      body: { report: 'Completed task' },
    },
    saved
  );
  const checkout = response();
  await checkOut({ user: { _id: employeeId }, body: { latitude: 1, longitude: 1 } }, checkout);
  expect(checkout.statusCode).toBe(200);
  const report = await DailyReport.findById(saved.body.dailyReport._id);
  expect(report.status).toBe('submitted');
  expect(report.submittedAt).toBeInstanceOf(Date);
});

test('employee can add a report for a checked-in past date', async () => {
  const employeeId = new mongoose.Types.ObjectId();
  await Attendance.create({
    employee: employeeId,
    employeeEmail: 'past@example.test',
    date: new Date('2026-11-03T18:30:00.000Z'),
    checkInTime: new Date('2026-11-04T03:30:00.000Z'),
    checkOutTime: new Date('2026-11-04T12:30:00.000Z'),
  });
  const saved = response();
  await createDailyReport(
    {
      user: { _id: employeeId, role: 'employee' },
      body: { report: 'Past task', reportDate: '2026-11-04' },
    },
    saved
  );
  expect(saved.statusCode).toBe(200);
  expect(saved.body.dailyReport.dayKey).toBe('2026-11-04');
  expect(saved.body.dailyReport.status).toBe('submitted');
});

test('employee cannot add work for a date without check-in', async () => {
  const denied = response();
  await createDailyReport(
    {
      user: { _id: new mongoose.Types.ObjectId(), role: 'employee' },
      body: { report: 'Unverified task', reportDate: '2026-11-04' },
    },
    denied
  );
  expect(denied.statusCode).toBe(400);
});
