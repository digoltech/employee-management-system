import { afterAll, beforeAll, expect, test } from 'bun:test';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import Attendance from '../src/models/attendanceSchema.js';
import AttendanceAudit from '../src/models/attendanceAuditSchema.js';
import { initializeAttendanceMutations } from '../src/services/attendanceTransactionService.js';

let database;
beforeAll(async () => {
  database = await MongoMemoryServer.create();
  await mongoose.connect(database.getUri());
}, 60000);
afterAll(async () => {
  await mongoose.disconnect();
  if (database) await database.stop();
}, 30000);
test('standalone MongoDB fails mutation preflight without an unsafe fallback', async () => {
  let error;
  try {
    await initializeAttendanceMutations();
  } catch (failure) {
    error = failure;
  }
  expect(error?.status).toBe(503);
  expect(error?.code).toBe('TRANSACTIONS_REQUIRED');
  expect(await Attendance.countDocuments()).toBe(0);
  expect(await AttendanceAudit.countDocuments()).toBe(0);
});
