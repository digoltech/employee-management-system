import { afterAll, beforeAll, beforeEach, expect, test } from 'bun:test';
import express from 'express';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import payrollRoutes from '../src/routes/payrollRoute.js';
import Employee from '../src/models/employeeSchema.js';
import Attendance from '../src/models/attendanceSchema.js';
import Salary from '../src/models/salarySchema.js';
import Payroll from '../src/models/payrollSchema.js';
import PayrollSettings from '../src/models/payrollSettingsSchema.js';
import PayslipSettings from '../src/models/payslipSettingsSchema.js';
import AdminAttendanceSettings from '../src/models/adminAttendanceSettingsSchema.js';
import LateCheckIn from '../src/models/lateCheckInSchema.js';
import LoanAdvance from '../src/models/loanAdvanceSchema.js';
import ExtraAllowance from '../src/models/extraAllowanceSchema.js';
import Leave from '../src/models/leaveSchema.js';
import HolidayTemplate from '../src/models/holidayTemplateSchema.js';
import TemplateAssignment from '../src/models/templateAssignmentSchema.js';
import { buildCalculationBreakdown } from '../src/utils/payrollBreakdown.js';

let database, server, base, employee, headers;
const oldSecret = process.env.JWT_ACCESS_SECRET;
const day = (value) => new Date(`2026-09-${String(value).padStart(2, '0')}T04:00:00Z`);
const request = (path, body) =>
  fetch(`${base}${path}`, {
    method: body ? 'POST' : 'GET',
    headers: { ...headers, 'Content-Type': 'application/json' },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
const snapshotDatabase = async () => {
  const result = {};
  for (const model of Object.values(mongoose.models))
    result[model.collection.name] = await model.find().sort({ _id: 1 }).lean();
  return JSON.stringify(result);
};

beforeAll(async () => {
  // All writes in this suite target an isolated temporary MongoDB, never MONGO_URL.
  database = await MongoMemoryServer.create();
  await mongoose.connect(database.getUri());
  process.env.JWT_ACCESS_SECRET = 'isolated-payroll-test';
  headers = {
    Authorization: `Bearer ${jwt.sign({ _id: new mongoose.Types.ObjectId().toString(), role: 'admin' }, process.env.JWT_ACCESS_SECRET)}`,
  };
  const app = express();
  app.use(express.json());
  app.use('/payroll', payrollRoutes);
  server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  base = `http://127.0.0.1:${server.address().port}/payroll`;
}, 180000);

beforeEach(async () => {
  await Promise.all(Object.values(mongoose.models).map((model) => model.deleteMany({})));
  employee = await Employee.create({
    name: 'Payroll Test',
    employeeCode: 'PAY-001',
    email: 'pay@example.test',
    phoneNumber: '9000000000',
    password: 'test-only',
    joinedDate: '2025-01-01',
  });
  await Salary.create({
    employee: employee._id,
    employeeName: employee.name,
    employeeEmail: employee.email,
    baseSalary: 26000,
    contractBaseSalary: 26000,
    totalSalary: 26000,
  });
  await AdminAttendanceSettings.create({
    totalWorkingHours: 420,
    minAbsentHours: 240,
    lateByMinutes: 15,
  });
  await PayrollSettings.create({
    penalties: { enabled: true, allowedDays: 1, method: 'fixed', fixedPenaltyPerDay: 50 },
    overtime: { enabled: true, hourlyRate: 100, rateBasis: 'fixed', bufferMinutes: '00:15' },
  });
  for (const [date, minutes, halfDay] of [
    [1, 480, false],
    [2, 300, true],
    [3, 180, false],
    [4, 450, false],
    [5, 421, false],
  ]) {
    await Attendance.create({
      employee: employee._id,
      employeeEmail: employee.email,
      date: day(date),
      checkInTime: day(date),
      checkOutTime: new Date(day(date).getTime() + minutes * 60000),
      totalWorkingTime: minutes,
      halfDay,
    });
  }
  for (const date of [1, 2, 4, 5])
    await LateCheckIn.create({
      employee: employee._id,
      employeeEmail: employee.email,
      date: day(date),
      lateByMinutes: 20,
      predefinedCheckInTime: '09:30',
      actualCheckInTime: new Date(day(date).getTime() + 20 * 60000),
    });
  await LoanAdvance.create({
    employee: employee._id,
    type: 'loan',
    amount: 1000,
    installmentType: 'monthly',
    monthlyInstallment: 200,
    transactionDate: day(1),
    reference: 'Equipment loan',
    comment: 'Agreed repayment',
  });
  await ExtraAllowance.create({
    employee: employee._id,
    amount: 150,
    transactionDate: day(5),
    reference: 'Bonus',
    comment: 'Project bonus',
  });
  await Leave.create({
    employee: employee._id,
    employeeEmail: employee.email,
    startDate: day(7),
    endDate: day(7),
    reason: 'Approved personal leave',
    status: 'approved',
    isPaidLeave: true,
    paidDays: 1,
  });
});

afterAll(async () => {
  if (server) await new Promise((resolve) => server.close(resolve));
  await mongoose.disconnect();
  if (database) await database.stop();
  if (oldSecret === undefined) delete process.env.JWT_ACCESS_SECRET;
  else process.env.JWT_ACCESS_SECRET = oldSecret;
});

test('dated evidence explains existing earnings and charges and reconciles every component', async () => {
  const response = await request(`/breakdown/${employee._id}?month=9&year=2026`);
  const data = await response.json();
  expect(response.status).toBe(200);
  const { components } = data.breakdown;
  expect(components.overtime.total).toBe(1);
  expect(components.overtime.amountTotal).toBe(100);
  expect(components.overtime.items[0]).toMatchObject({
    date: '2026-09-01',
    workedMinutes: 480,
    requiredMinutes: 420,
    bufferMinutes: 15,
    overtimeMinutes: 45,
  });
  expect(components.penalties.amountTotal).toBe(150);
  expect(components.penalties.items.filter((item) => item.allowanceApplied)).toHaveLength(1);
  expect(components.penalties.items.filter((item) => item.amount === 50)).toHaveLength(3);
  expect(components.halfDays.items[0].lostEarnings).toBeGreaterThan(0);
  expect(
    components.unpaidDays.items.some(
      (item) => item.date === '2026-09-03' && item.reason.includes('early checkout')
    )
  ).toBe(true);
  expect(components.paidLeaves.items[0].reason).toBe('Approved personal leave');
  expect(components.loanAmount.amountTotal).toBe(200);
  expect(components.extraAmount.amountTotal).toBe(150);
  expect(components.professionalTax.amountTotal).toBe(200);
  expect(components.deductions.amountTotal).toBe(550);
  for (const component of Object.values(components)) {
    const amount = component.items.reduce((sum, item) => sum + item.amount, 0);
    expect(Math.abs(amount - component.amountTotal)).toBeLessThan(0.011);
  }
});

test('breakdown, range, and draft preview do not create defaults or change any database records', async () => {
  await PayrollSettings.deleteMany({});
  await PayslipSettings.deleteMany({});
  const before = await snapshotDatabase();
  for (const path of [
    `/breakdown/${employee._id}?month=9&year=2026`,
    `/?startMonth=9&startYear=2026&endMonth=9&endYear=2026&includePreview=true&all=true`,
    '/preview?month=9&year=2026',
  ])
    expect((await request(path)).status).toBe(200);
  const preview = await request(`/payslip/preview/${employee._id}`, {
    month: 9,
    year: 2026,
    confirmPreview: true,
  });
  expect(preview.status).toBe(200);
  expect((await preview.json()).payslipHtml).toContain('PREVIEW — NOT FOR PAYMENT');
  expect(await snapshotDatabase()).toBe(before);
});

test('processing captures an immutable breakdown, saved preview ignores overrides and preserves branding', async () => {
  const processed = await request(`/process/${employee._id}`, {
    month: 9,
    year: 2026,
    status: 'unpaid',
  });
  const processedData = await processed.json();
  expect(processed.status).toBe(200);
  const payroll = processedData.payroll;
  expect(payroll.calculationBreakdown.version).toBe(1);
  await Salary.updateOne(
    { _id: payroll.salaryRecord },
    {
      $set: { 'payslipSnapshot.companyName': 'Saved Company', generatedAt: new Date('2026-10-01') },
    }
  );
  await Payroll.updateOne({ _id: payroll._id }, { $set: { status: 'paid' } });
  await Attendance.updateMany({}, { $set: { totalWorkingTime: 1, halfDay: false } });
  await PayrollSettings.updateMany(
    {},
    { $set: { 'overtime.hourlyRate': 9999, 'penalties.fixedPenaltyPerDay': 9999 } }
  );
  const before = await snapshotDatabase();
  const detail = await (await request(`/breakdown/${employee._id}?month=9&year=2026`)).json();
  expect(detail.breakdown.source).toBe('saved');
  expect(detail.breakdown.components).toEqual(payroll.calculationBreakdown.components);
  for (const format of ['full', 'compact']) {
    const response = await request(`/payslip/preview/${employee._id}`, {
      month: 9,
      year: 2026,
      confirmPreview: true,
      format,
      netPay: 9999999,
      penalties: 9999999,
    });
    expect(response.status).toBe(200);
    const { payslipHtml } = await response.json();
    expect(payslipHtml).toContain('Saved Company');
    expect(payslipHtml).toContain('Saved processed payroll figures');
    expect(payslipHtml).toContain('position:fixed');
    expect(payslipHtml).toContain('PREVIEW — NOT FOR PAYMENT');
    expect(payslipHtml).not.toContain('9999999');
    expect(payslipHtml).toContain(Number(payroll.totalSalary).toFixed(2));
  }
  expect(await snapshotDatabase()).toBe(before);
});

test('process-all preloads existing payroll and skips already processed employees', async () => {
  const firstResponse = await request('/process-all', { month: 9, year: 2026, status: 'unpaid' });
  const firstResult = await firstResponse.json();

  expect(firstResponse.status).toBe(200);
  expect(firstResult.payrolls).toHaveLength(1);
  expect(firstResult.skipped).toHaveLength(0);
  expect(await Payroll.countDocuments({ employee: employee._id, month: 9, year: 2026 })).toBe(1);

  const secondResponse = await request('/process-all', { month: 9, year: 2026, status: 'unpaid' });
  const secondResult = await secondResponse.json();

  expect(secondResponse.status).toBe(200);
  expect(secondResult.payrolls).toHaveLength(0);
  expect(secondResult.skipped).toHaveLength(1);
  expect(String(secondResult.skipped[0].payrollId)).toBe(String(firstResult.payrolls[0]._id));
  expect(await Payroll.countDocuments({ employee: employee._id, month: 9, year: 2026 })).toBe(1);
});

test('historical records preserve totals and label missing evidence without backfilling', async () => {
  const saved = await Payroll.create({
    employee: employee._id,
    month: 9,
    year: 2026,
    fullDays: 7,
    halfDays: 2,
    paidLeaves: 1,
    unpaidDays: 16,
    dailyWage: 1000,
    baseSalary: 26000,
    overtimeHours: 3,
    overtimeAmount: 400,
    penalties: 700,
    loanAmount: 300,
    extraAmount: 999,
    professionalTax: 200,
    totalSalary: 9199,
  });
  const before = await snapshotDatabase();
  const { breakdown } = await (
    await request(`/breakdown/${employee._id}?month=9&year=2026`)
  ).json();
  expect(breakdown.source).toBe('historical');
  expect(breakdown.components.totalSalary.total).toBe(9199);
  expect(breakdown.components.penalties.total).toBe(700);
  expect(breakdown.components.deductions.items.map((item) => item.amount)).toEqual([700, 300, 200]);
  expect(breakdown.components.totalSalary.items.reduce((sum, item) => sum + item.amount, 0)).toBe(
    9199
  );
  expect(
    breakdown.components.penalties.items.some(
      (item) => item.kind === 'reconciliation' && item.reason.includes('original dated detail')
    )
  ).toBe(true);
  expect((await Payroll.findById(saved._id)).calculationBreakdown).toBeUndefined();
  expect(await snapshotDatabase()).toBe(before);
});

test('monthly encashment retains its rule and rate without inventing a transaction date', () => {
  const breakdown = buildCalculationBreakdown({
    month: 9,
    year: 2026,
    values: {
      workingDays: 26,
      dailyWage: 1000,
      baseSalary: 26000,
      unpaidDays: 26,
      leaveEncashmentAmount: 2000,
      totalSalary: 2000,
    },
    attendance: [],
    paidLeaveEntries: [],
    overtimeEntries: [],
    lateRecords: [],
    loans: [],
    extras: [],
    sundayEntries: [],
    holidayDays: new Set(),
    encashmentEntries: [
      {
        dateKey: '2026-09-01',
        amount: 2000,
        remark: 'Leave encashment for Annual Leave (2 days)',
        breakdown: { encashmentDays: 2, templateName: 'Annual Leave', carryForwardDays: 3 },
      },
    ],
    payrollSettings: {},
    requiredWorkingMinutes: 420,
    bufferMinutes: 15,
  });
  const component = breakdown.components.leaveEncashmentAmount;
  expect(component.total).toBe(2000);
  expect(component.items).toHaveLength(1);
  expect(component.items[0]).toMatchObject({
    date: null,
    period: '2026-09',
    quantity: 2,
    rate: 1000,
    amount: 2000,
    reference: 'Annual Leave',
    carryForwardDays: 3,
  });
  expect(component.items[0].reason).toContain('Annual Leave');
});

test('month ranges include saved and missing previews, support cross-year ranges and reject reversed ranges', async () => {
  await Payroll.create({
    employee: employee._id,
    month: 12,
    year: 2025,
    totalSalary: 1234,
    status: 'paid',
  });
  const response = await request(
    '/?startMonth=12&startYear=2025&endMonth=1&endYear=2026&includePreview=true&all=true'
  );
  const { payrolls } = await response.json();
  expect(response.status).toBe(200);
  expect(payrolls.map((row) => [row.month, row.year, Boolean(row.isPreview)])).toEqual([
    [1, 2026, true],
    [12, 2025, false],
  ]);
  const paid = await (
    await request(
      '/?startMonth=12&startYear=2025&endMonth=1&endYear=2026&includePreview=true&all=true&status=paid'
    )
  ).json();
  expect(paid.payrolls).toHaveLength(1);
  expect(
    (await request('/?startMonth=9&startYear=2026&endMonth=1&endYear=2026&includePreview=true'))
      .status
  ).toBe(400);
});

test('breakdown is admin-only and validates employee and period', async () => {
  const employeeToken = jwt.sign(
    { _id: employee._id.toString(), role: 'employee' },
    process.env.JWT_ACCESS_SECRET
  );
  expect((await fetch(`${base}/breakdown/${employee._id}?month=9&year=2026`)).status).toBe(401);
  expect(
    (
      await fetch(`${base}/breakdown/${employee._id}?month=9&year=2026`, {
        headers: { Authorization: `Bearer ${employeeToken}` },
      })
    ).status
  ).toBe(403);
  expect((await request(`/breakdown/invalid?month=9&year=2026`)).status).toBe(400);
  expect((await request(`/breakdown/${employee._id}?month=13&year=2026`)).status).toBe(400);
});

test('manual adjustments and rounding reconcile without inventing dates, and holidays are excluded from unpaid days', async () => {
  const template = await HolidayTemplate.create({
    name: 'Test holiday',
    year: 2026,
    type: 'fixed',
    holidays: [{ name: 'Public holiday', date: day(8) }],
  });
  await TemplateAssignment.create({ employee: employee._id, template: template._id });
  const processed = await request(`/process/${employee._id}`, {
    month: 9,
    year: 2026,
    fullDays: 2.5,
    halfDays: 1.5,
    paidLeaves: 1.5,
    overtimeHours: 2.33,
    penalties: 123.45,
    loanAmount: 456,
    extraAmount: 789,
    netPay: 5000,
    status: 'unpaid',
  });
  const data = await processed.json();
  expect(processed.status).toBe(200);
  const { components } = data.payroll.calculationBreakdown;
  expect(components.totalSalary.amountTotal).toBe(5000);
  expect(components.overtime.total).toBe(2.33);
  expect(components.penalties.total).toBe(123.45);
  expect(components.unpaidDays.items.some((item) => item.date === '2026-09-08')).toBe(false);
  for (const component of Object.values(components)) {
    expect(
      Math.abs(component.items.reduce((sum, item) => sum + item.amount, 0) - component.amountTotal)
    ).toBeLessThan(0.011);
    for (const item of component.items.filter((item) => item.kind === 'reconciliation'))
      expect(item.date).toBeNull();
  }
});
