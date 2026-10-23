import { afterAll, beforeAll, expect, test } from 'bun:test';
import express from 'express';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import Attendance from '../src/models/attendanceSchema.js';
import Employee from '../src/models/employeeSchema.js';
import AdminAttendanceSettings from '../src/models/adminAttendanceSettingsSchema.js';
import { getAttendanceMaster } from '../src/controllers/reportController.js';
import { getAttendanceSettings } from '../src/controllers/adminController.js';

let database;
let server;
let base;
let employee;

beforeAll(async () => {
  // Isolated database only: never connect to the configured application database.
  database = await MongoMemoryServer.create();
  await mongoose.connect(database.getUri());
  await AdminAttendanceSettings.create({
    totalWorkingHours: 420,
    fullDayHours: 450,
    minAbsentHours: 240,
    lateByMinutes: 15,
  });
  employee = await Employee.create({
    name: 'Report Test',
    employeeCode: 'REPORT-TEST',
    email: 'report@example.test',
    phoneNumber: '9000000000',
    password: 'test-only',
    predefinedCheckInTime: '09:30',
  });
  for (const [day, minutes, halfDay, lateCheckIn] of [
    [19, 420, false, false],
    [20, 480, true, false],
    [21, 180, false, true],
  ]) {
    const checkInTime = new Date(`2026-10-${day}T05:00:00Z`);
    await Attendance.create({
      employee: employee._id,
      employeeEmail: employee.email,
      date: checkInTime,
      checkInTime,
      checkOutTime: new Date(checkInTime.getTime() + minutes * 60000),
      totalWorkingTime: minutes,
      halfDay,
      lateCheckIn,
    });
  }
  const app = express();
  app.get('/reports', getAttendanceMaster);
  app.get('/settings', getAttendanceSettings);
  server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
}, 180000);

afterAll(async () => {
  if (server) await new Promise((resolve) => server.close(resolve));
  await mongoose.disconnect();
  if (database) await database.stop();
});

test('report preserves stored half-day and late flags and uses configured required working minutes', async () => {
  const response = await fetch(
    `${base}/reports?startDate=2026-10-19&endDate=2026-10-21&employeeId=${employee._id}`
  );
  expect(response.status).toBe(200);
  const { rows } = await response.json();
  expect(rows.map((row) => [row.date, row.status, row.halfDay, row.lateCheckIn])).toEqual([
    ['2026-10-19', 'full-day', false, false],
    ['2026-10-20', 'half-day', true, false],
    ['2026-10-21', 'absent', false, true],
  ]);
  expect(rows[2].statusLabel).toBe('Absent (Early Checkout)');
  expect(await Attendance.countDocuments()).toBe(3);
  const stored = await Attendance.find().sort({ date: 1 }).lean();
  expect(stored.map((record) => [record.halfDay, record.lateCheckIn])).toEqual([
    [false, false],
    [true, false],
    [false, true],
  ]);
});

test('reading settings does not overwrite saved full-day configuration', async () => {
  const response = await fetch(`${base}/settings`);
  expect(response.status).toBe(200);
  const { settings } = await response.json();
  expect(settings.totalWorkingHours).toBe(420);
  expect(settings.fullDayHours).toBe(450);
  expect(settings.lateByMinutes).toBe(15);
  expect(settings.minAbsentHours).toBe(240);
  expect((await AdminAttendanceSettings.findOne().lean()).fullDayHours).toBe(450);
});
