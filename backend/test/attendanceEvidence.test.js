import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'bun:test';
import { mkdtemp, readFile, rm, writeFile, mkdir } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import sharp from 'sharp';
import Attendance from '../src/models/attendanceSchema.js';
import Employee from '../src/models/employeeSchema.js';
import CheckInSession from '../src/models/checkInSessionSchema.js';
import MobileCheckInHandoff from '../src/models/mobileCheckInHandoffSchema.js';
import { getStartOfIstDay } from '../src/utils/dailyReportUtils.js';
import AdminAttendanceSettings from '../src/models/adminAttendanceSettingsSchema.js';
import attendanceRoute from '../src/routes/attendanceRoute.js';
import {
  cleanupAttendancePhotos,
  deletePhoto,
  deleteEmployeePhotos,
  evidenceStatus,
  initializeAttendanceEvidence,
  PHOTO_RETENTION_MS,
  photoPath,
  saveStampedSelfie,
  storageRoot,
  validateFreshEvidence,
} from '../src/services/attendanceEvidenceService.js';
import { retryCheckInFollowUps } from '../src/services/checkInFollowUpService.js';

let database;
let directory;
let server;
let base;
let jpeg;
let employee;
let token;
let counter = 0;
const oldStorage = process.env.ATTENDANCE_STORAGE_DIR;
const oldSecret = process.env.JWT_ACCESS_SECRET;

beforeAll(async () => {
  // Always use an isolated temporary MongoDB, never the configured application MONGO_URL.
  database = await MongoMemoryServer.create();
  await mongoose.connect(database.getUri());
  directory = await mkdtemp(path.join(os.tmpdir(), 'ems-selfie-'));
  process.env.ATTENDANCE_STORAGE_DIR = directory;
  process.env.JWT_ACCESS_SECRET = 'isolated-selfie-test-secret';
  await initializeAttendanceEvidence();
  await MobileCheckInHandoff.init();
  await AdminAttendanceSettings.create({});
  jpeg = await sharp({ create: { width: 480, height: 640, channels: 3, background: '#7295ab' } })
    .jpeg()
    .toBuffer();
  const app = express();
  app.use(express.json());
  app.use('/api/v1/attendance', attendanceRoute);
  server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  base = `http://127.0.0.1:${server.address().port}/api/v1/attendance`;
}, 60000);

afterAll(async () => {
  if (server) {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
  await mongoose.disconnect();
  if (database) await database.stop();
  if (directory) await rm(directory, { recursive: true, force: true });
  if (oldStorage === undefined) delete process.env.ATTENDANCE_STORAGE_DIR;
  else process.env.ATTENDANCE_STORAGE_DIR = oldStorage;
  if (oldSecret === undefined) delete process.env.JWT_ACCESS_SECRET;
  else process.env.JWT_ACCESS_SECRET = oldSecret;
}, 30000);

beforeEach(async () => {
  await Attendance.deleteMany({});
  await CheckInSession.deleteMany({});
  await MobileCheckInHandoff.deleteMany({});
  counter += 1;
  employee = await Employee.create({
    name: 'Camera Test',
    email: `selfie-${counter}@example.test`,
    employeeCode: `TEST${counter}`,
    phoneNumber: `test-${counter}`,
    password: 'test-hash',
    predefinedCheckInTime: '00:00',
  });
  token = jwt.sign(
    { _id: String(employee._id), email: employee.email, role: 'employee' },
    process.env.JWT_ACCESS_SECRET
  );
});

const authorization = () => ({ Authorization: `Bearer ${token}` });
async function session() {
  // Insert directly so integration requests aren't obscured by the production 10/minute limiter.
  const issuedAt = new Date();
  return CheckInSession.create({
    employee: employee._id,
    issuedAt,
    expiresAt: new Date(Date.now() + 300000),
  });
}
function body(captureSession, overrides = {}, buffer = jpeg) {
  const data = new FormData();
  data.append('selfie', new Blob([buffer], { type: 'image/jpeg' }), 'selfie.jpg');
  const fields = {
    sessionId: String(captureSession._id),
    latitude: 0,
    longitude: 0,
    accuracy: 32,
    capturedAt: new Date().toISOString(),
    locationObservedAt: new Date().toISOString(),
    ...overrides,
  };
  for (const [key, value] of Object.entries(fields)) data.append(key, String(value));
  return data;
}
const submit = (data) =>
  fetch(`${base}/checkin`, { method: 'POST', headers: authorization(), body: data });

async function mobileCredential() {
  const response = await fetch(`${base}/mobile-handoff`, {
    method: 'POST',
    headers: authorization(),
  });
  expect(response.status).toBe(201);
  return response.json();
}
const mobileHeaders = (credential) => ({ Authorization: `CheckIn ${credential.token}` });
const mobileStatus = (credential) =>
  fetch(`${base}/mobile-handoff/status`, { headers: mobileHeaders(credential) });
async function mobileSession(credential) {
  const response = await fetch(`${base}/mobile-handoff/checkin-session`, {
    method: 'POST',
    headers: mobileHeaders(credential),
  });
  expect(response.status).toBe(201);
  const result = await response.json();
  return { _id: result.sessionId };
}
const mobileSubmit = (credential, captureSession, overrides) =>
  fetch(`${base}/mobile-handoff/checkin`, {
    method: 'POST',
    headers: mobileHeaders(credential),
    body: body(captureSession, overrides),
  });

describe('private selfie attendance', () => {
  test('issues an authenticated, employee-bound five-minute capture session', async () => {
    expect((await fetch(`${base}/checkin-session`, { method: 'POST' })).status).toBe(401);
    const response = await fetch(`${base}/checkin-session`, {
      method: 'POST',
      headers: authorization(),
    });
    expect(response.status).toBe(201);
    const data = await response.json();
    expect(new Date(data.expiresAt) - new Date(data.serverTime)).toBe(300000);
    expect(String((await CheckInSession.findById(data.sessionId)).employee)).toBe(
      String(employee._id)
    );
  });

  test('accepts and stamps a JPEG, retains zero coordinates, and supports identical retry', async () => {
    const captureSession = await session();
    const response = await submit(body(captureSession));
    expect(response.status).toBe(200);
    const data = await response.json();
    expect(data.attendance.checkInLocation.latitude).toBe(0);
    expect(data.attendance.checkInLocation.accuracy).toBe(32);
    expect(data.attendance.checkInEvidence.storageKey).toBeUndefined();
    const record = await Attendance.findById(data.attendance._id).select(
      '+checkInEvidence.storageKey'
    );
    const image = await sharp(
      await readFile(photoPath(record.checkInEvidence.storageKey))
    ).metadata();
    expect(image.format).toBe('jpeg');
    expect(image.exif).toBeUndefined();
    expect(image.height).toBeGreaterThan(640);
    expect(record.checkInEvidence.expiresAt - record.checkInTime).toBe(PHOTO_RETENTION_MS);
    expect((await submit(body(captureSession))).status).toBe(200);
    expect(await Attendance.countDocuments({ employee: employee._id })).toBe(1);
    expect((await CheckInSession.findById(captureSession._id)).state).toBe('consumed');
  });

  test('applies EXIF orientation before stamping and writes a clean JPEG', async () => {
    const orientedJpeg = await sharp(jpeg).withMetadata({ orientation: 6 }).jpeg().toBuffer();
    const saved = await saveStampedSelfie(
      orientedJpeg,
      employee.employeeCode,
      { latitude: 0, longitude: 0, accuracy: 5 },
      new Date('2026-03-01T12:00:00.000Z')
    );
    try {
      const stored = await readFile(photoPath(saved.storageKey));
      const metadata = await sharp(stored).metadata();
      expect(metadata.width).toBe(640);
      expect(metadata.height).toBeGreaterThan(480);
      expect(metadata.format).toBe('jpeg');
      expect(metadata.orientation).toBeUndefined();
    } finally {
      await deletePhoto(saved.storageKey);
    }
  });

  test('rejects coordinates-only, missing photo, expired sessions and corrupt JPEGs', async () => {
    expect(
      (
        await fetch(`${base}/checkin`, {
          method: 'POST',
          headers: { ...authorization(), 'Content-Type': 'application/json' },
          body: JSON.stringify({ latitude: 1, longitude: 2 }),
        })
      ).status
    ).toBe(400);
    const noPhoto = new FormData();
    expect((await submit(noPhoto)).status).toBe(400);
    const expired = await session();
    await CheckInSession.updateOne(
      { _id: expired._id },
      { expiresAt: new Date(Date.now() - 1000) }
    );
    expect((await submit(body(expired))).status).toBe(409);
    expect((await submit(body(await session(), {}, Buffer.from('not a JPEG')))).status).toBe(400);
    expect(await Attendance.countDocuments({ employee: employee._id })).toBe(0);
  });

  test('checks freshness, ranges, session ownership, image dimensions and upload limit', async () => {
    const captureSession = await session();
    expect(
      (
        await submit(
          body(captureSession, { capturedAt: new Date(Date.now() - 61000).toISOString() })
        )
      ).status
    ).toBe(400);
    expect((await submit(body(captureSession, { latitude: 100 }))).status).toBe(400);
    expect((await submit(body(captureSession, { latitude: '' }))).status).toBe(400);
    await CheckInSession.updateOne(
      { _id: captureSession._id },
      { employee: new mongoose.Types.ObjectId() }
    );
    expect((await submit(body(captureSession))).status).toBe(409);
    const tiny = await sharp({ create: { width: 20, height: 20, channels: 3, background: 'red' } })
      .jpeg()
      .toBuffer();
    expect((await submit(body(await session(), {}, tiny))).status).toBe(400);
    const oversizedPixels = await sharp({
      create: { width: 5000, height: 4000, channels: 3, background: 'red' },
    })
      .jpeg()
      .toBuffer();
    expect((await submit(body(await session(), {}, oversizedPixels))).status).toBe(400);
    expect(
      (await submit(body(await session(), {}, Buffer.alloc(5 * 1024 * 1024 + 1)))).status
    ).toBe(400);
  });

  test('atomic session claim and unique employee/date index prevent concurrent duplicates', async () => {
    // Use controllers behind an auth-only test route to avoid the unrelated rate limiter.
    const { checkIn } = await import('../src/controllers/attendanceController.js');
    const attempts = [await session(), await session()];
    const invoke = async (captureSession) => {
      let code;
      await checkIn(
        {
          user: { _id: employee._id, email: employee.email },
          body: {
            sessionId: String(captureSession._id),
            latitude: 0,
            longitude: 0,
            accuracy: 20,
            capturedAt: new Date().toISOString(),
            locationObservedAt: new Date().toISOString(),
          },
          file: { buffer: jpeg },
        },
        {
          status(value) {
            code = value;
            return this;
          },
          json() {},
        }
      );
      return code;
    };
    const results = await Promise.all(attempts.map(invoke));
    expect(results.sort()).toEqual([200, 409]);
    expect(await Attendance.countDocuments({ employee: employee._id })).toBe(1);
    const claim = await session();
    const claims = await Promise.all(
      [1, 2].map(() =>
        CheckInSession.findOneAndUpdate(
          { _id: claim._id, state: 'issued' },
          { state: 'processing' }
        )
      )
    );
    expect(claims.filter(Boolean)).toHaveLength(1);
  });

  test('proof access is owner/admin only and 90-day expiry preserves metadata', async () => {
    // Direct model fixture avoids exhausting HTTP capture limits across this test file.
    const acceptedAt = new Date();
    const saved = await saveStampedSelfie(
      jpeg,
      employee.employeeCode,
      { latitude: 0, longitude: 0, accuracy: 12 },
      acceptedAt
    );
    const record = await Attendance.create({
      employee: employee._id,
      employeeEmail: employee.email,
      date: acceptedAt,
      checkInTime: acceptedAt,
      checkInLocation: { latitude: 0, longitude: 0, accuracy: 12 },
      checkInEvidence: {
        ...saved,
        sessionId: new mongoose.Types.ObjectId(),
        acceptedAt,
        capturedAt: acceptedAt,
      },
    });
    const endpoint = `${base}/${record._id}/evidence`;
    expect((await fetch(endpoint)).status).toBe(401);
    expect((await fetch(`${endpoint}/image`, { headers: authorization() })).status).toBe(200);
    const otherToken = jwt.sign(
      { _id: String(new mongoose.Types.ObjectId()), role: 'admin' },
      process.env.JWT_ACCESS_SECRET
    );
    expect(
      (await fetch(endpoint, { headers: { Authorization: `Bearer ${otherToken}` } })).status
    ).toBe(200);
    const outsider = await Employee.create({
      name: 'Other',
      email: `other-${counter}@example.test`,
      phoneNumber: `other-${counter}`,
      password: 'x',
    });
    const outsiderToken = jwt.sign(
      { _id: String(outsider._id), role: 'employee' },
      process.env.JWT_ACCESS_SECRET
    );
    expect(
      (await fetch(endpoint, { headers: { Authorization: `Bearer ${outsiderToken}` } })).status
    ).toBe(403);
    await Attendance.updateOne(
      { _id: record._id },
      { 'checkInEvidence.expiresAt': new Date(Date.now() - 1) }
    );
    const expired = await fetch(`${endpoint}/image`, { headers: authorization() });
    expect(expired.status).toBe(410);
    expect(expired.headers.get('cache-control')).toBe('private, no-store');
    await cleanupAttendancePhotos();
    await cleanupAttendancePhotos();
    const retained = await Attendance.findById(record._id).select('+checkInEvidence.storageKey');
    expect(retained.checkInTime.getTime()).toBe(acceptedAt.getTime());
    expect(retained.checkInLocation.accuracy).toBe(12);
    expect(retained.checkInEvidence.storageKey).toBeUndefined();
    expect(evidenceStatus(retained)).toBe('expired');
    await expect(readFile(photoPath(saved.storageKey))).rejects.toThrow();
  });

  test('storage failures do not create attendance; sessions can retry', async () => {
    const captureSession = await session();
    const blocker = path.join(directory, 'not-a-directory');
    await writeFile(blocker, 'x');
    process.env.ATTENDANCE_STORAGE_DIR = blocker;
    const { checkIn } = await import('../src/controllers/attendanceController.js');
    let status;
    await checkIn(
      {
        user: { _id: employee._id, email: employee.email },
        body: {
          sessionId: String(captureSession._id),
          latitude: 0,
          longitude: 0,
          accuracy: 20,
          capturedAt: new Date().toISOString(),
          locationObservedAt: new Date().toISOString(),
        },
        file: { buffer: jpeg },
      },
      {
        status(value) {
          status = value;
          return this;
        },
        json() {},
      }
    );
    process.env.ATTENDANCE_STORAGE_DIR = directory;
    expect(status).toBe(503);
    expect(await Attendance.countDocuments({ employee: employee._id })).toBe(0);
    expect((await CheckInSession.findById(captureSession._id)).state).toBe('issued');
  });

  test('failed unlinks retry and employee deletion removes photos, not retained evidence fields', async () => {
    const saved = await saveStampedSelfie(
      jpeg,
      'TEST',
      { latitude: 0, longitude: 0, accuracy: 9 },
      new Date()
    );
    const record = await Attendance.create({
      employee: employee._id,
      employeeEmail: employee.email,
      date: new Date(),
      checkInTime: new Date(),
      checkInLocation: { latitude: 0, longitude: 0 },
      checkInEvidence: {
        ...saved,
        sessionId: new mongoose.Types.ObjectId(),
        expiresAt: new Date(Date.now() - 1),
      },
    });
    await rm(photoPath(saved.storageKey));
    await mkdir(photoPath(saved.storageKey)); // A directory at the file path forces unlink failure on every platform.
    await cleanupAttendancePhotos();
    expect(
      (await Attendance.findById(record._id).select('+checkInEvidence.storageKey')).checkInEvidence
        .storageKey
    ).toBe(saved.storageKey);
    await rm(photoPath(saved.storageKey), { recursive: true });
    await writeFile(photoPath(saved.storageKey), jpeg);
    await deleteEmployeePhotos(employee._id);
    await expect(readFile(photoPath(saved.storageKey))).rejects.toThrow();
    await cleanupAttendancePhotos();
    expect((await Attendance.findById(record._id)).checkInEvidence.status).toBe('expired');
  });

  test('follow-up failure leaves accepted attendance for background retry', async () => {
    const { checkIn } = await import('../src/controllers/attendanceController.js');
    const Payroll = (await import('../src/models/salarySchema.js')).default;
    const original = Payroll.findOne;
    Payroll.findOne = () => {
      throw new Error('Simulated payroll outage');
    };
    let status;
    const captureSession = await session();
    try {
      await checkIn(
        {
          user: { _id: employee._id, email: employee.email },
          body: {
            sessionId: String(captureSession._id),
            latitude: 0,
            longitude: 0,
            accuracy: 20,
            capturedAt: new Date().toISOString(),
            locationObservedAt: new Date().toISOString(),
          },
          file: { buffer: jpeg },
        },
        {
          status(value) {
            status = value;
            return this;
          },
          json() {},
        }
      );
    } finally {
      Payroll.findOne = original;
    }
    expect(status).toBe(200);
    expect((await Attendance.findOne({ employee: employee._id })).checkInFollowUp.pending).toBe(
      true
    );
    await retryCheckInFollowUps();
    expect((await Attendance.findOne({ employee: employee._id })).checkInFollowUp.pending).toBe(
      false
    );
  });

  test('a lost database write acknowledgement preserves the saved photo and attendance', async () => {
    const { checkIn } = await import('../src/controllers/attendanceController.js');
    const original = Attendance.prototype.save;
    Attendance.prototype.save = async function (...args) {
      await original.apply(this, args);
      throw new Error('Write acknowledgement lost');
    };
    const captureSession = await session();
    let status;
    try {
      await checkIn(
        {
          user: { _id: employee._id, email: employee.email },
          body: {
            sessionId: String(captureSession._id),
            latitude: 0,
            longitude: 0,
            accuracy: 20,
            capturedAt: new Date().toISOString(),
            locationObservedAt: new Date().toISOString(),
          },
          file: { buffer: jpeg },
        },
        {
          status(value) {
            status = value;
            return this;
          },
          json() {},
        }
      );
    } finally {
      Attendance.prototype.save = original;
    }
    expect(status).toBe(200);
    const record = await Attendance.findOne({ employee: employee._id }).select(
      '+checkInEvidence.storageKey'
    );
    expect((await readFile(photoPath(record.checkInEvidence.storageKey))).length).toBeGreaterThan(
      0
    );
    await retryCheckInFollowUps();
    expect((await Attendance.findById(record._id)).checkInFollowUp.pending).toBe(false);
  });

  test('index audit stops on duplicates without deleting data', async () => {
    await Attendance.collection.dropIndex('unique_employee_attendance_date');
    const fixture = {
      employee: employee._id,
      employeeEmail: employee.email,
      date: new Date(),
      checkInTime: new Date(),
    };
    await Attendance.collection.insertMany([
      { ...fixture, date: new Date('2026-10-23T04:00:00.000Z') },
      { ...fixture, date: new Date('2026-10-23T05:00:00.000Z') },
    ]);
    let auditError;
    try {
      await initializeAttendanceEvidence();
    } catch (error) {
      auditError = error;
    }
    expect(auditError?.message).toContain('migration stopped');
    expect(await Attendance.countDocuments({ employee: employee._id })).toBe(2);
    await Attendance.deleteMany({ employee: employee._id });
    await initializeAttendanceEvidence();
  });

  test('storage boundaries, legacy evidence and timestamp validation', () => {
    const now = new Date();
    const evidence = {
      checkInEvidence: { sessionId: 'test', expiresAt: now, status: 'available' },
    };
    expect(evidenceStatus(evidence, new Date(now.getTime() - 1))).toBe('available');
    expect(evidenceStatus(evidence, now)).toBe('expired');
    expect(evidenceStatus({ checkInTime: new Date() })).toBe('legacy');
    expect(() => photoPath('../secret.jpg')).toThrow();
    const current = process.env.ATTENDANCE_STORAGE_DIR;
    process.env.ATTENDANCE_STORAGE_DIR = path.resolve(import.meta.dir, '..');
    expect(() => storageRoot()).toThrow('outside');
    process.env.ATTENDANCE_STORAGE_DIR = current;
    expect(() =>
      validateFreshEvidence(
        { capturedAt: new Date(Date.now() + 60000).toISOString() },
        { issuedAt: new Date() }
      )
    ).toThrow();
  });
});

describe('login-free mobile check-in', () => {
  test('issues only to a signed-in employee, stores a hash, and caps expiry at IST midnight', async () => {
    expect((await fetch(`${base}/mobile-handoff`, { method: 'POST' })).status).toBe(401);
    const adminToken = jwt.sign(
      { _id: String(employee._id), role: 'admin' },
      process.env.JWT_ACCESS_SECRET
    );
    expect(
      (
        await fetch(`${base}/mobile-handoff`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${adminToken}` },
        })
      ).status
    ).toBe(403);
    const credential = await mobileCredential();
    expect(credential.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    const stored = await MobileCheckInHandoff.findOne({ employee: employee._id }).select(
      '+tokenHash'
    );
    expect(stored.tokenHash).not.toBe(credential.token);
    expect(stored.tokenHash).toHaveLength(64);
    expect(stored.date.getTime()).toBe(getStartOfIstDay().getTime());
    expect(stored.expiresAt.getTime()).toBeLessThanOrEqual(stored.date.getTime() + 86400000);
    expect(new Date(credential.expiresAt) - new Date(credential.serverTime)).toBeLessThanOrEqual(
      300000
    );
  });

  test('checks in without a login JWT, returns minimal status, and preserves identity snapshots', async () => {
    const credential = await mobileCredential();
    const initial = await mobileStatus(credential);
    expect(initial.headers.get('cache-control')).toBe('no-store');
    expect((await initial.json()).employee.email).toBe(employee.email);
    const captureSession = await mobileSession(credential);
    const response = await mobileSubmit(credential, captureSession);
    expect(response.status).toBe(200);
    expect(Object.keys(await response.json()).sort()).toEqual([
      'checkInTime',
      'checkedIn',
      'message',
    ]);
    expect((await mobileSubmit(credential, captureSession)).status).toBe(200);
    expect((await (await mobileStatus(credential)).json()).checkedIn).toBe(true);
    expect(
      (
        await fetch(`${base}/mobile-handoff/checkin-session`, {
          method: 'POST',
          headers: mobileHeaders(credential),
        })
      ).status
    ).toBe(409);
    expect(
      (
        await (
          await fetch(`${base}/mobile-handoff`, { method: 'POST', headers: authorization() })
        ).json()
      ).checkedIn
    ).toBe(true);
    expect(await Attendance.countDocuments({ employee: employee._id })).toBe(1);
    const record = await Attendance.findOne({ employee: employee._id });
    expect(record.checkInEvidence.identity.email).toBe(employee.email);
    await Employee.updateOne(
      { _id: employee._id },
      { name: 'Changed name', email: 'changed@example.test' }
    );
    const proof = await fetch(`${base}/${record._id}/evidence`, { headers: authorization() });
    const data = await proof.json();
    expect(data.identity.name).toBe('Camera Test');
    expect(data.identity.email).toBe(employee.email);
    expect(JSON.stringify(data)).not.toContain('tokenHash');
    // Historical attendance can store a time within the IST day instead of midnight.
    await Attendance.updateOne(
      { _id: record._id },
      {
        $set: { date: new Date(record.date.getTime() + 3600000) },
      }
    );
    expect((await (await mobileStatus(credential)).json()).checkedIn).toBe(true);
    expect(
      (
        await (
          await fetch(`${base}/mobile-handoff`, {
            method: 'POST',
            headers: authorization(),
          })
        ).json()
      ).checkedIn
    ).toBe(true);
  });

  test('regeneration invalidates both old tokens and pending capture sessions', async () => {
    const old = await mobileCredential();
    const captureSession = await mobileSession(old);
    const current = await mobileCredential();
    expect(old.token).not.toBe(current.token);
    expect(await MobileCheckInHandoff.countDocuments({ employee: employee._id })).toBe(1);
    expect((await mobileStatus(old)).status).toBe(401);
    expect((await mobileSubmit(old, captureSession)).status).toBe(401);
    expect((await mobileSubmit(current, captureSession)).status).toBe(403);
    expect((await mobileSubmit(current, await mobileSession(current))).status).toBe(200);
  });

  test('rejects expired, previous-day, malformed and inactive credentials', async () => {
    const credential = await mobileCredential();
    expect((await mobileStatus({ token: 'wrong' })).status).toBe(401);
    expect((await mobileStatus({ token: 'a'.repeat(43) })).status).toBe(401);
    await MobileCheckInHandoff.updateOne(
      { employee: employee._id },
      { expiresAt: new Date(Date.now() - 1) }
    );
    expect((await mobileStatus(credential)).status).toBe(401);
    await MobileCheckInHandoff.updateOne(
      { employee: employee._id },
      {
        expiresAt: new Date(Date.now() + 300000),
        date: new Date(getStartOfIstDay().getTime() - 86400000),
      }
    );
    expect((await mobileStatus(credential)).status).toBe(401);
    await MobileCheckInHandoff.updateOne({ employee: employee._id }, { date: getStartOfIstDay() });
    await Employee.updateOne({ _id: employee._id }, { isActive: false });
    expect((await mobileStatus(credential)).status).toBe(403);
    await Employee.updateOne(
      { _id: employee._id },
      { isActive: true, employmentStatus: 'relieved' }
    );
    expect((await mobileStatus(credential)).status).toBe(403);
  });

  test('cannot use account sessions or another employee session, and grants no normal API access', async () => {
    const credential = await mobileCredential();
    const otherSession = await session();
    expect((await mobileSubmit(credential, otherSession)).status).toBe(403);
    const captureSession = await mobileSession(credential);
    await CheckInSession.updateOne(
      { _id: captureSession._id },
      { employee: new mongoose.Types.ObjectId() }
    );
    expect((await mobileSubmit(credential, captureSession)).status).toBe(403);
    for (const endpoint of [
      '/status',
      '/111111111111111111111111/evidence',
      '/111111111111111111111111/evidence/image',
    ]) {
      expect(
        (await fetch(`${base}${endpoint}`, { headers: mobileHeaders(credential) })).status
      ).toBe(401);
    }
    for (const endpoint of ['/checkout', '/start-recess', '/end-recess', '/checkin-session']) {
      expect(
        (await fetch(`${base}${endpoint}`, { method: 'POST', headers: mobileHeaders(credential) }))
          .status
      ).toBe(401);
    }
    expect(
      (await fetch(`${base}/status`, { headers: { Authorization: `Bearer ${credential.token}` } }))
        .status
    ).toBe(400);
  });

  test('concurrent submission, stale evidence and retries preserve one daily attendance', async () => {
    const credential = await mobileCredential();
    const captureSession = await mobileSession(credential);
    expect(
      (
        await mobileSubmit(credential, captureSession, {
          capturedAt: new Date(Date.now() - 61000).toISOString(),
        })
      ).status
    ).toBe(400);
    expect(await Attendance.countDocuments({ employee: employee._id })).toBe(0);
    const responses = await Promise.all([
      mobileSubmit(credential, captureSession),
      mobileSubmit(credential, captureSession),
    ]);
    expect(responses.some((response) => response.status === 200)).toBe(true);
    expect(responses.every((response) => [200, 409].includes(response.status))).toBe(true);
    expect(await Attendance.countDocuments({ employee: employee._id })).toBe(1);
    expect((await mobileSubmit(credential, captureSession)).status).toBe(200);
  });

  test('a submission lease blocks QR regeneration and a stale lease can recover', async () => {
    const credential = await mobileCredential();
    await MobileCheckInHandoff.updateOne(
      { employee: employee._id },
      { processingUntil: new Date(Date.now() + 120000) }
    );
    expect(
      (await fetch(`${base}/mobile-handoff`, { method: 'POST', headers: authorization() })).status
    ).toBe(409);
    expect((await mobileStatus(credential)).status).toBe(200);
    await MobileCheckInHandoff.updateOne(
      { employee: employee._id },
      { processingUntil: new Date(Date.now() - 1) }
    );
    const current = await mobileCredential();
    expect((await mobileStatus(credential)).status).toBe(401);
    expect((await mobileStatus(current)).status).toBe(200);
  });

  test('long and XML-special identity text expands the footer without covering the photo', async () => {
    const saved = await saveStampedSelfie(
      jpeg,
      {
        name: '<Admin> & "Employee" '.repeat(12),
        employeeCode: 'EMP-42',
        email: `${'long-address-'.repeat(12)}@example.test`,
      },
      { latitude: 23.02, longitude: 72.57, accuracy: 152, capturedAt: new Date().toISOString() },
      new Date()
    );
    try {
      const image = sharp(await readFile(photoPath(saved.storageKey)));
      const metadata = await image.metadata();
      expect(metadata.width).toBe(640);
      expect(metadata.height).toBeGreaterThan(1000);
      const top = await sharp(
        await image.extract({ left: 0, top: 0, width: 640, height: 800 }).toBuffer()
      ).stats();
      expect(top.channels[0].mean).toBeGreaterThan(90);
      expect(saved.identity.email).toContain('@example.test');
    } finally {
      await deletePhoto(saved.storageKey);
    }
  });

  test('IP limiting runs before credential validation', async () => {
    let limited;
    for (let index = 0; index < 301; index++) {
      limited = await mobileStatus({ token: 'invalid' });
      if (limited.status === 429) break;
    }
    expect(limited.status).toBe(429);
  });
});
