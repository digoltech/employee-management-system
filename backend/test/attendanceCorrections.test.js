import cookieParser from 'cookie-parser';
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'bun:test';
import express from 'express';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import Employee from '../src/models/employeeSchema.js';
import Attendance from '../src/models/attendanceSchema.js';
import Audit from '../src/models/attendanceAuditSchema.js';
import Correction from '../src/models/attendanceCorrectionSchema.js';
import Period from '../src/models/attendancePeriodSchema.js';
import Payroll from '../src/models/payrollSchema.js';
import Settings from '../src/models/adminAttendanceSettingsSchema.js';
import PayrollSettings from '../src/models/payrollSettingsSchema.js';
import attendanceRoutes from '../src/routes/attendanceRoute.js';
import reportRoutes from '../src/routes/reportRoute.js';
import authRoutes from '../src/routes/authRoute.js';
import summaryRoutes from '../src/routes/attendanceSummaryRoute.js';
import { globalApiLimiter } from '../src/middleware/security.js';
import { getStartOfIstDay, getIstDayKey } from '../src/utils/timezoneUtils.js';
import {
  initializeAttendanceMutations,
  withAttendancePeriod,
  periodFor,
  runAttendanceRecalculation,
  waitForAttendanceRecalculations,
} from '../src/services/attendanceTransactionService.js';
import {
  applyAttendanceChange,
  mutateAttendance,
} from '../src/services/attendanceMutationService.js';
import { attendanceSnapshot } from '../src/utils/attendancePolicy.js';
import { isEmployeeEligible } from '../src/utils/employeeEligibility.js';

let db, server, base, employee, admin, record, token, day;
const oldSecret = process.env.JWT_ACCESS_SECRET;
const reason = 'Correcting a missed or inaccurate attendance punch';
const headers = () => ({ 'Content-Type': 'application/json', Authorization: `Bearer ${token}` });
const call = (path, method = 'GET', body) =>
  fetch(`${base}${path}`, {
    method,
    headers: headers(),
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
const loginAs = (role) => {
  token = jwt.sign(
    { _id: String(role === 'admin' ? admin : employee._id), role, email: employee.email },
    process.env.JWT_ACCESS_SECRET
  );
};
const proposal = () => ({
  date: getIstDayKey(day),
  checkInTime: new Date(day.getTime() + 8 * 3600000).toISOString(),
  reason,
});
async function request() {
  loginAs('employee');
  const response = await call('/attendance/corrections', 'POST', proposal());
  expect(response.status).toBe(201);
  return (await response.json()).request;
}
beforeAll(async () => {
  db = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: 'wiredTiger' } });
  await mongoose.connect(db.getUri());
  process.env.JWT_ACCESS_SECRET = 'isolated-correction-test';
  await initializeAttendanceMutations();
  await Attendance.collection.createIndex({ employee: 1, date: 1 }, { unique: true });
  const app = express();
  app.use(express.json());
  app.use(cookieParser());
  app.use(globalApiLimiter);
  app.use('/attendance', attendanceRoutes);
  app.use('/attendance-summary', summaryRoutes);
  app.use('/reports', reportRoutes);
  app.use('/auth', authRoutes);
  server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
}, 180000);
beforeEach(async () => {
  await waitForAttendanceRecalculations();
  for (const model of Object.values(mongoose.models)) await model.deleteMany({});
  await Settings.create({});
  await PayrollSettings.create({});
  admin = new mongoose.Types.ObjectId();
  employee = await Employee.create({
    name: 'Correction Test',
    email: 'correction@example.test',
    employeeCode: 'CORR-1',
    phoneNumber: 'test',
    password: 'unused',
    predefinedCheckInTime: '09:30',
  });
  day = getStartOfIstDay(new Date(Date.now() - 86400000));
  record = await Attendance.create({
    employee: employee._id,
    employeeEmail: employee.email,
    date: day,
    checkInTime: new Date(day.getTime() + 10 * 3600000),
    checkOutTime: new Date(day.getTime() + 18 * 3600000),
    totalRecessDuration: 3600000,
    totalWorkingTime: 420,
    source: 'camera',
    checkInEvidence: {
      capturedAt: new Date(day.getTime() + 10 * 3600000),
      acceptedAt: new Date(day.getTime() + 10 * 3600000),
      storageKey: 'private-key',
    },
  });
  loginAs('employee');
});
afterAll(async () => {
  await waitForAttendanceRecalculations();
  if (server) {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
  await mongoose.disconnect();
  if (db) await db.stop();
  if (oldSecret === undefined) delete process.env.JWT_ACCESS_SECRET;
  else process.env.JWT_ACCESS_SECRET = oldSecret;
}, 30000);

describe('transactional attendance corrections', () => {
  test('approval preserves evidence, records before/after and queues payroll exactly once', async () => {
    const item = await request();
    loginAs('admin');
    const response = await call(`/attendance/corrections/${item._id}/decision`, 'POST', {
      decision: 'approved',
      expectedRevision: 0,
    });
    expect(response.status).toBe(200);
    const saved = await Attendance.findById(record._id).select('+checkInEvidence.storageKey');
    expect(saved.revision).toBe(1);
    expect(saved.totalWorkingTime).toBe(540);
    expect(saved.lateCheckIn).toBe(false);
    expect(saved.checkInEvidence.storageKey).toBe('private-key');
    expect(saved.checkInEvidence.acceptedAt.getTime()).toBe(
      record.checkInEvidence.acceptedAt.getTime()
    );
    expect(saved.originalPunches.baseline.checkInTime.getTime()).toBe(record.checkInTime.getTime());
    expect(await Audit.countDocuments({ action: 'attendance_changed' })).toBe(1);
    expect(await Period.countDocuments()).toBe(1);
    expect(
      (
        await call(`/attendance/corrections/${item._id}/decision`, 'POST', {
          decision: 'approved',
          expectedRevision: 0,
        })
      ).status
    ).toBe(409);
    expect(await Audit.countDocuments({ action: 'attendance_changed' })).toBe(1);
    loginAs('employee');
    const audit = await call(`/attendance/${record._id}/audit`);
    expect(audit.status).toBe(200);
    expect(JSON.stringify(await audit.json())).not.toContain('private-key');
  });
  test('validates a partial edit against the existing interval and keeps revisions unchanged on failure', async () => {
    loginAs('admin');
    for (const changes of [
      { checkInTime: new Date(day.getTime() + 20 * 3600000) },
      { totalRecessDuration: 9 * 3600000 },
    ]) {
      const response = await call(`/attendance/update-attendance/${record._id}`, 'PUT', {
        ...changes,
        reason,
        expectedRevision: 0,
      });
      expect(response.status).toBe(400);
    }
    expect((await Attendance.findById(record._id)).revision).toBe(0);
    expect(await Audit.countDocuments()).toBe(0);
  });
  test('rollback leaves neither attendance changes nor audit or payroll jobs', async () => {
    await expect(
      withAttendancePeriod(periodFor(employee._id, day), async () => {
        await applyAttendanceChange({
          employeeId: employee._id,
          date: day,
          expectedRevision: 0,
          actor: { _id: admin, role: 'admin' },
          reason,
          changes: { checkInTime: new Date(day.getTime() + 9 * 3600000) },
        });
        throw new Error('forced rollback');
      })
    ).rejects.toThrow('forced rollback');
    expect((await Attendance.findById(record._id)).revision).toBe(0);
    expect(await Audit.countDocuments()).toBe(0);
    expect(await Period.countDocuments()).toBe(0);
  });
  test('pending uniqueness, ownership, rejection and withdrawal are enforced', async () => {
    const item = await request();
    expect((await call('/attendance/corrections', 'POST', proposal())).status).toBe(409);
    const other = await Employee.create({
      name: 'Other employee',
      email: 'other@example.test',
      employeeCode: 'OTHER',
      phoneNumber: 'other-phone',
      password: 'unused',
    });
    token = jwt.sign({ _id: String(other._id), role: 'employee' }, process.env.JWT_ACCESS_SECRET);
    expect(
      (await call(`/attendance/corrections/${item._id}/withdraw`, 'PATCH', { expectedRevision: 0 }))
        .status
    ).toBe(409);
    expect((await (await call('/attendance/corrections')).json()).requests).toHaveLength(0);
    expect((await call(`/attendance/${record._id}/audit`)).status).toBe(403);
    loginAs('employee');
    expect(
      (await call(`/attendance/corrections/${item._id}/withdraw`, 'PATCH', { expectedRevision: 0 }))
        .status
    ).toBe(200);
    const second = await request();
    loginAs('admin');
    expect(
      (
        await call(`/attendance/corrections/${second._id}/decision`, 'POST', {
          decision: 'rejected',
          expectedRevision: 0,
          reason: 'short',
        })
      ).status
    ).toBe(400);
    expect(
      (
        await call(`/attendance/corrections/${second._id}/decision`, 'POST', {
          decision: 'rejected',
          expectedRevision: 0,
          reason,
        })
      ).status
    ).toBe(200);
    expect((await Attendance.findById(record._id)).revision).toBe(0);
  });
  test('stale requests cannot overwrite a later checkout or admin edit', async () => {
    const item = await request();
    record.checkOutTime = new Date(day.getTime() + 19 * 3600000);
    await record.save();
    expect(record.revision).toBe(1);
    loginAs('admin');
    expect(
      (
        await call(`/attendance/corrections/${item._id}/decision`, 'POST', {
          decision: 'approved',
          expectedRevision: 0,
        })
      ).status
    ).toBe(409);
    expect((await Correction.findById(item._id)).status).toBe('pending');
    expect((await (await call('/attendance/corrections')).json()).requests[0].stale).toBe(true);
  });
  test('paid periods block requests and both admin edit paths', async () => {
    await Payroll.create({ ...periodFor(employee._id, day), status: 'paid' });
    expect((await call('/attendance/corrections', 'POST', proposal())).status).toBe(409);
    loginAs('admin');
    expect(
      (
        await call(`/attendance/update-attendance/${record._id}`, 'PUT', {
          checkInTime: proposal().checkInTime,
          expectedRevision: 0,
          reason,
        })
      ).status
    ).toBe(409);
    expect(
      (
        await call('/reports/attendance-master/status', 'PATCH', {
          employeeId: String(employee._id),
          date: getIstDayKey(day),
          status: 'full-day',
          expectedRevision: 0,
          reason,
        })
      ).status
    ).toBe(409);
  });
  test('a missed day has manual provenance and no invented selfie/GPS', async () => {
    await Attendance.deleteMany({});
    expect((await call('/attendance/corrections', 'POST', proposal())).status).toBe(400);
    const response = await call('/attendance/corrections', 'POST', {
      ...proposal(),
      checkOutTime: new Date(day.getTime() + 18 * 3600000).toISOString(),
    });
    expect(response.status).toBe(201);
    const item = (await response.json()).request;
    loginAs('admin');
    expect(
      (
        await call(`/attendance/corrections/${item._id}/decision`, 'POST', {
          decision: 'approved',
          expectedRevision: 0,
        })
      ).status
    ).toBe(200);
    const saved = await Attendance.findOne();
    expect(saved.source).toBe('admin_manual');
    expect(saved.checkInEvidence).toBeUndefined();
    expect(saved.checkInLocation?.latitude).toBeUndefined();
  });
  test('enforces IST request window, future times and strict fields', async () => {
    const today = getStartOfIstDay();
    for (const delta of [-31, 1])
      expect(
        (
          await call('/attendance/corrections', 'POST', {
            ...proposal(),
            date: getIstDayKey(new Date(today.getTime() + delta * 86400000)),
          })
        ).status
      ).toBe(400);
    expect(
      (await call('/attendance/corrections', 'POST', { ...proposal(), employee: String(admin) }))
        .status
    ).toBe(400);
    const boundary = new Date(today.getTime() - 30 * 86400000);
    expect(
      (
        await call('/attendance/corrections', 'POST', {
          date: getIstDayKey(boundary),
          checkInTime: new Date(boundary.getTime() + 9 * 3600000).toISOString(),
          checkOutTime: new Date(boundary.getTime() + 18 * 3600000).toISOString(),
          reason,
        })
      ).status
    ).toBe(201);
  });
  test('payroll writes serialize with corrections and cannot bypass pending recalculation', async () => {
    const period = periodFor(employee._id, day);
    await mutateAttendance({
      employeeId: employee._id,
      date: day,
      expectedRevision: 0,
      actor: { _id: admin, role: 'admin' },
      reason,
      changes: { checkInTime: new Date(day.getTime() + 9 * 3600000) },
    });
    let blocked;
    try {
      await withAttendancePeriod(period, () => Payroll.create({ ...period, status: 'paid' }), {
        payrollWrite: true,
      });
    } catch (error) {
      blocked = error;
    }
    expect(blocked?.code).toBe('PAYROLL_PENDING');
    await runAttendanceRecalculation(period);
    expect((await Period.findOne(period)).payrollPending).toBe(false);
    await withAttendancePeriod(
      period,
      () => Payroll.updateOne(period, { $set: { status: 'paid' } }),
      { payrollWrite: true }
    );
    let paidError;
    try {
      await mutateAttendance({
        employeeId: employee._id,
        date: day,
        expectedRevision: 1,
        actor: { _id: admin, role: 'admin' },
        reason,
        changes: { checkInTime: proposal().checkInTime },
      });
    } catch (error) {
      paidError = error;
    }
    expect(paidError?.code).toBe('PAYROLL_LOCKED');
  }, 30000);
  test('disabled employees cannot use existing JWTs or refresh sessions', async () => {
    await Employee.updateOne({ _id: employee._id }, { isActive: false });
    expect((await call('/attendance/status')).status).toBe(403);
    const refresh = jwt.sign(
      { _id: String(employee._id) },
      process.env.JWT_REFRESH_SECRET || 'isolated-refresh'
    );
    const oldRefresh = process.env.JWT_REFRESH_SECRET;
    process.env.JWT_REFRESH_SECRET = 'isolated-refresh';
    const actualRefresh = jwt.sign({ _id: String(employee._id) }, 'isolated-refresh');
    const response = await fetch(`${base}/auth/refresh-token`, {
      method: 'POST',
      headers: { Cookie: `refreshToken=${actualRefresh}` },
    });
    expect(response.status).toBe(403);
    expect(
      (await call('/auth/login', 'POST', { identifier: employee.email, password: 'any-password' }))
        .status
    ).toBe(403);
    expect((await call('/attendance/mobile-handoff', 'POST', {})).status).toBe(403);
    if (oldRefresh === undefined) delete process.env.JWT_REFRESH_SECRET;
    else process.env.JWT_REFRESH_SECRET = oldRefresh;
    expect(refresh.length).toBeGreaterThan(0);
    expect(isEmployeeEligible({ role: 'employee', employmentStatus: 'active' })).toBe(true);
  });
  test('shared policy includes elapsed active breaks and preserves explicit overrides', () => {
    const asOf = new Date(day.getTime() + 15 * 3600000);
    const live = {
      date: day,
      checkInTime: new Date(day.getTime() + 9 * 3600000),
      isRecess: true,
      recessStartTime: new Date(day.getTime() + 14 * 3600000),
      totalRecessDuration: 3600000,
    };
    expect(attendanceSnapshot(live, {}, { asOf, recalculate: true }).totalWorkingTime).toBe(240);
    expect(
      attendanceSnapshot({ ...live, manualPayrollStatus: 'leave' }, {}, { asOf })
        .payrollCreditStatus
    ).toBe('leave');
  });
  test('competing approval and payroll payment serialize without a partial result', async () => {
    const period = periodFor(employee._id, day);
    const results = await Promise.allSettled([
      mutateAttendance({
        employeeId: employee._id,
        date: day,
        expectedRevision: 0,
        actor: { _id: admin, role: 'admin' },
        reason,
        changes: { checkInTime: proposal().checkInTime },
      }),
      withAttendancePeriod(period, () => Payroll.create({ ...period, status: 'paid' }), {
        payrollWrite: true,
      }),
    ]);
    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    const paid = await Payroll.exists({ ...period, status: 'paid' });
    expect((await Attendance.findById(record._id)).revision).toBe(paid ? 0 : 1);
    expect(await Audit.countDocuments({ action: 'attendance_changed' })).toBe(paid ? 0 : 1);
  });
  test('optimistic concurrency prevents a live save from overwriting a correction', async () => {
    await mutateAttendance({
      employeeId: employee._id,
      date: day,
      expectedRevision: 0,
      actor: { _id: admin, role: 'admin' },
      reason,
      changes: { checkInTime: proposal().checkInTime },
    });
    record.checkOutTime = new Date(day.getTime() + 19 * 3600000);
    let error;
    try {
      await record.save();
    } catch (failure) {
      error = failure;
    }
    expect(error?.name).toBe('VersionError');
  });
  test('monthly attendance enforces employee ownership', async () => {
    const period = periodFor(employee._id, day);
    expect(
      (
        await call(
          `/attendance-summary/monthly?employeeId=${admin}&month=${period.month}&year=${period.year}`
        )
      ).status
    ).toBe(403);
    const response = await call(
      `/attendance-summary/monthly?employeeId=${employee._id}&month=${period.month}&year=${period.year}`
    );
    expect(response.status).toBe(200);
    const data = await response.json();
    expect(data.records[0].revision).toBe(0);
    expect(data.records[0].presenceStatus).toBe('Checked Out');
    expect(data.records[0].payrollCreditStatus).toBe('full-day');
    expect(data.totalWorkingMinutes).toBe(420);
  });
  test('shared office IP does not share authenticated employee read budgets', async () => {
    for (let index = 0; index < 4; index++) {
      loginAs('admin');
      token = jwt.sign(
        { _id: String(new mongoose.Types.ObjectId()), role: 'admin' },
        process.env.JWT_ACCESS_SECRET
      );
      for (let read = 0; read < 80; read++) {
        const response = await call('/attendance/corrections?limit=1');
        expect(response.status).toBe(200);
        await response.arrayBuffer();
      }
    }
    loginAs('employee');
    let last;
    for (let index = 0; index < 241; index++) {
      last = await call('/attendance/corrections?limit=1');
      await last.arrayBuffer();
    }
    expect(last.status).toBe(429);
    expect(last.headers.get('Retry-After')).toBeTruthy();
  }, 30000);
  test('failed recalculation preserves attendance and the durable job until a successful retry', async () => {
    const period = periodFor(employee._id, day);
    await Payroll.create({
      ...period,
      status: 'unpaid',
      calculationBreakdown: { overrides: { loanAmount: -1 } },
    });
    await mutateAttendance({
      employeeId: employee._id,
      date: day,
      expectedRevision: 0,
      actor: { _id: admin, role: 'admin' },
      reason,
      changes: { checkInTime: proposal().checkInTime },
    });
    let failure;
    try {
      await runAttendanceRecalculation(period);
    } catch (error) {
      failure = error;
    }
    expect(failure).toBeDefined();
    expect((await Attendance.findById(record._id)).revision).toBe(1);
    expect((await Period.findOne(period)).payrollPending).toBe(true);
    expect(await Audit.countDocuments({ action: 'attendance_changed' })).toBe(1);
    await Payroll.updateOne(period, { $set: { 'calculationBreakdown.overrides': {} } });
    await runAttendanceRecalculation(period);
    expect((await Period.findOne(period)).payrollPending).toBe(false);
  });
});
