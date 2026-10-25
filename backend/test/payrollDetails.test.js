import { afterAll, beforeAll, beforeEach, expect, test } from 'bun:test';
import express from 'express';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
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
import { recomputePayrollForAttendanceChange } from '../src/controllers/payrollController.js';
import { updatePayrollSettings } from '../src/controllers/adminController.js';
import { calculatePayrollAmounts, payrollMoney } from '../src/utils/payrollCalculation.js';
import loanRoutes from '../src/routes/loanAdvanceRoute.js';
import salaryRoutes from '../src/routes/salaryRoute.js';
import { payrollSalarySource } from '../src/utils/payrollSalarySource.js';
import LeaveTemplate from '../src/models/leaveTemplateSchema.js';
import LeaveTemplateAssignment from '../src/models/leaveTemplateAssignmentSchema.js';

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
  database = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  await mongoose.connect(database.getUri());
  process.env.JWT_ACCESS_SECRET = 'isolated-payroll-test';
  headers = {
    Authorization: `Bearer ${jwt.sign({ _id: new mongoose.Types.ObjectId().toString(), role: 'admin' }, process.env.JWT_ACCESS_SECRET)}`,
  };
  const app = express();
  app.use(express.json());
  app.use('/payroll', payrollRoutes);
  app.use('/loan-advances', loanRoutes);
  app.use('/salary', salaryRoutes);
  server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  base = `http://127.0.0.1:${server.address().port}/payroll`;
}, 180000);

beforeEach(async () => {
  // Isolate authenticated rate-limit buckets as well as database fixtures.
  headers = {
    Authorization: `Bearer ${jwt.sign({ _id: new mongoose.Types.ObjectId().toString(), role: 'admin' }, process.env.JWT_ACCESS_SECRET)}`,
  };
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

const assertFinancialViews = async (month = 9, year = 2026, adjustments = {}) => {
  const processed = await request(`/process/${employee._id}`, {
    month,
    year,
    status: 'unpaid',
    confirmEarlyProcessing: true,
    ...adjustments,
  });
  expect(processed.status).toBe(200);
  const { payroll } = await processed.json();
  const rows = await (
    await request(`/?month=${month}&year=${year}&includePreview=true&all=true`)
  ).json();
  const row = rows.payrolls.find(
    (item) => String(item.employee?._id || item.employee) === String(employee._id)
  );
  const { breakdown } = await (
    await request(`/breakdown/${employee._id}?month=${month}&year=${year}`)
  ).json();
  const amounts = calculatePayrollAmounts(row);
  const adjustment = payrollMoney(row.totalSalary - amounts.netPay);
  const components = {
    ...amounts,
    totalSalary: row.totalSalary,
    netPayAdjustment: adjustment,
    penalties: row.penalties,
    loanAmount: row.loanAmount,
    professionalTax: row.professionalTax,
    extraAmount: row.extraAmount,
    leaveEncashmentAmount: row.leaveEncashmentAmount,
  };
  for (const [key, total] of Object.entries(components)) {
    if (key === 'paidLeavePay' || key === 'netPay') continue;
    expect(breakdown.components[key].amountTotal).toBe(payrollMoney(total));
  }
  expect(breakdown.components.paidLeaves.amountTotal).toBe(amounts.paidLeavePay);
  for (const component of Object.values(breakdown.components)) {
    expect(
      payrollMoney(component.items.reduce((sum, item) => sum + Number(item.amount || 0), 0))
    ).toBe(component.amountTotal);
  }
  expect(payrollMoney(amounts.grossPay - amounts.deductions + adjustment)).toBe(row.totalSalary);
  const before = await snapshotDatabase();
  for (const format of ['compact', 'full']) {
    const { payslipHtml } = await (
      await request(`/payslip/preview/${employee._id}`, {
        month,
        year,
        confirmPreview: true,
        format,
      })
    ).json();
    expect(payslipHtml).toContain(`Gross Salary</td><td>${amounts.grossPay.toFixed(2)}`);
    expect(payslipHtml).toContain(`Total Deductions</td><td>${amounts.deductions.toFixed(2)}`);
    expect(payslipHtml).toContain(`Net Salary</td><td class="total">${row.totalSalary.toFixed(2)}`);
    if (adjustment)
      expect(payslipHtml).toContain(`Net Pay Adjustment</td><td>${adjustment.toFixed(2)}`);
  }
  expect(await snapshotDatabase()).toBe(before);
  const official = await (await request(`/payslip/${payroll._id}`)).json();
  expect(official.payslipHtml).toContain(
    `Net Salary</td><td class="total">${row.totalSalary.toFixed(2)}`
  );
  const salary = await Salary.findById(payroll.salaryRecord).lean();
  expect(salary.totalSalary).toBe(row.totalSalary);
  expect(salary.deductions).toBe(amounts.deductions);
  return row;
};

test('Sunday compensation is credited exactly once before and after repeated processing', async () => {
  await Attendance.create({
    employee: employee._id,
    employeeEmail: employee.email,
    date: day(6),
    checkInTime: day(6),
    checkOutTime: new Date(day(6).getTime() + 480 * 60000),
    totalWorkingTime: 480,
  });
  const row = await assertFinancialViews();
  expect(row.extraAmount).toBe(1150);
  expect(row.totalSalary).toBe(5200);
  const preview = (
    await (await request(`/preview?month=9&year=2026&employeeId=${employee._id}`)).json()
  ).payrolls[0];
  expect(preview.extraAmount).toBe(row.extraAmount);
  expect(preview.totalSalary).toBe(row.totalSalary);
  const again = await assertFinancialViews();
  expect(again.totalSalary).toBe(row.totalSalary);
  expect(await ExtraAllowance.countDocuments({ reference: 'Compensation', status: 'active' })).toBe(
    1
  );
});

test('final loan principal and same-month advances are recovered once across every view', async () => {
  await LoanAdvance.deleteMany({});
  await LoanAdvance.create({
    employee: employee._id,
    type: 'loan',
    amount: 1000,
    transactionDate: '2026-06-01T04:00:00Z',
    installmentType: 'monthly',
    monthlyInstallment: 300,
  });
  await LoanAdvance.create({
    employee: employee._id,
    type: 'advance',
    amount: 500,
    transactionDate: day(1),
  });
  await LoanAdvance.create({
    employee: employee._id,
    type: 'loan',
    amount: 999,
    transactionDate: day(1),
    status: 'cancelled',
    monthlyInstallment: 999,
  });
  const row = await assertFinancialViews();
  expect(row.loanAmount).toBe(600);
  expect(row.totalSalary).toBe(3800);
});

test('mixed paid leave crossing payroll months is split proportionally without duplicating its quota', async () => {
  await Leave.deleteMany({});
  await Leave.create({
    employee: employee._id,
    employeeEmail: employee.email,
    status: 'approved',
    startDate: '2026-09-29T04:00:00Z',
    endDate: '2026-10-02T04:00:00Z',
    reason: 'Cross-month leave',
    paidDays: 2,
    unpaidDays: 2,
    isPaidLeave: true,
  });
  const september = await assertFinancialViews(9, 2026);
  const october = await assertFinancialViews(10, 2026);
  expect(september.paidLeaves).toBe(1);
  expect(october.paidLeaves).toBe(1);
  expect(october.unpaidDays).toBe(26);
  expect(october.totalSalary).toBe(562.96);
  const detail = await (await request(`/breakdown/${employee._id}?month=10&year=2026`)).json();
  expect(detail.breakdown.components.paidLeaves.items[0]).toMatchObject({
    quantity: 1,
    allocationMethod: 'proportional_by_month',
    totalPaidDays: 2,
    totalEligibleDays: 4,
  });
});

test('leave encashment uses the previous IST month and is credited once on repeated calculations', async () => {
  const template = await LeaveTemplate.create({
    name: 'Annual encashment',
    effectiveDate: '2026-01-01',
    autoAllocationCount: 2,
    autoAllocationPeriod: 'monthly',
    carryForwardCount: 0,
    carryForwardPeriod: 'monthly',
    encashmentAllowed: true,
  });
  await LeaveTemplateAssignment.create({ employee: employee._id, template: template._id });
  await Leave.create({
    employee: employee._id,
    employeeEmail: employee.email,
    template: template._id,
    isTemplateBased: true,
    status: 'approved',
    paidDays: 1,
    quotaDaysUsed: 1,
    isPaidLeave: true,
    startDate: '2026-08-15T04:00:00Z',
    endDate: '2026-08-15T04:00:00Z',
    reason: 'Previous month quota used',
  });
  const first = await assertFinancialViews();
  expect(first.leaveEncashmentAmount).toBe(1000);
  expect(first.extraAmount).toBe(150);
  expect(first.totalSalary).toBe(5200);
  const again = await assertFinancialViews();
  expect(again.totalSalary).toBe(first.totalSalary);
  expect(
    await ExtraAllowance.countDocuments({ reference: 'Leave Encashment', status: 'active' })
  ).toBe(1);
  const preview = (
    await (await request(`/preview?month=9&year=2026&employeeId=${employee._id}`)).json()
  ).payrolls[0];
  expect(preview.leaveEncashmentAmount).toBe(first.leaveEncashmentAmount);
  expect(preview.extraAmount).toBe(150);
});

test('unpaid and pending leave never become paid earnings and their reductions stay explained', async () => {
  await Leave.deleteMany({});
  const leave = await Leave.create({
    employee: employee._id,
    employeeEmail: employee.email,
    status: 'approved',
    paidDays: 0,
    unpaidDays: 2,
    isPaidLeave: false,
    startDate: day(7),
    endDate: day(8),
    reason: 'Approved unpaid leave',
  });
  const unpaid = await assertFinancialViews();
  expect(unpaid.paidLeaves).toBe(0);
  expect(unpaid.totalSalary).toBe(3200);
  const detail = await (await request(`/breakdown/${employee._id}?month=9&year=2026`)).json();
  expect(
    detail.breakdown.components.unpaidDays.items.some((item) =>
      item.reason.includes('Approved unpaid leave')
    )
  ).toBe(true);
  await Leave.updateOne(
    { _id: leave._id },
    { $set: { status: 'pending', isPaidLeave: true, paidDays: 2 } }
  );
  const pending = await assertFinancialViews();
  expect(pending.paidLeaves).toBe(0);
  expect(pending.totalSalary).toBe(3200);
});

test('zero overtime wage multipliers stay zero and professional tax is applied only by the existing threshold', async () => {
  await Salary.updateOne(
    {},
    { $set: { baseSalary: 12000, contractBaseSalary: 12000, totalSalary: 12000 } }
  );
  const belowThreshold = await assertFinancialViews();
  expect(belowThreshold.professionalTax).toBe(0);
  expect(belowThreshold.totalSalary).toBe(1976.92);
  await PayrollSettings.updateOne(
    {},
    { $set: { 'overtime.rateBasis': 'daily_wage', 'overtime.dailyWageMultiplier': 0 } }
  );
  const zeroOvertime = await assertFinancialViews(9, 2026, {
    overtimeHours: 10,
    recalculateFromSource: true,
  });
  expect(zeroOvertime.overtimeAmount).toBe(0);
  expect(zeroOvertime.overtimeRate).toBe(0);
  expect(zeroOvertime.totalSalary).toBe(1876.92);
});

test('manual unpaid days adjust earned full days and manual net pay is explicitly reconciled', async () => {
  const absent = await assertFinancialViews(9, 2026, {
    unpaidDays: 22,
    recalculateFromSource: true,
  });
  expect(absent.fullDays).toBe(2);
  expect(absent.unpaidDays).toBe(22);
  expect(absent.totalSalary).toBe(3200);
  const overridden = await assertFinancialViews(9, 2026, { netPay: 3000 });
  const detail = await (await request(`/breakdown/${employee._id}?month=9&year=2026`)).json();
  expect(overridden.totalSalary).toBe(3000);
  expect(detail.breakdown.components.netPayAdjustment.amountTotal).toBe(-200);
});

test('invalid manual amounts and inconsistent attendance totals are rejected without writes', async () => {
  const before = await snapshotDatabase();
  for (const changes of [
    { penalties: -1 },
    { loanAmount: 'NaN' },
    { netPay: 'Infinity' },
    { fullDays: 1, halfDays: 1, paidLeaves: 1, unpaidDays: 1 },
  ]) {
    const response = await request(`/process/${employee._id}`, {
      month: 9,
      year: 2026,
      ...changes,
    });
    expect(response.status).toBe(400);
    expect(await snapshotDatabase()).toBe(before);
  }
  expect((await request(`/process/${employee._id}`, { month: 13, year: 2026 })).status).toBe(400);
});

test('a positive loan requires a nonzero repayment schedule, while cancellation remains possible', async () => {
  const url = base.replace('/payroll', '/loan-advances');
  const before = await snapshotDatabase();
  const invalid = await fetch(url, {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      employeeId: employee._id,
      type: 'loan',
      amount: 1000,
      transactionDate: day(1),
      monthlyInstallment: 0,
    }),
  });
  expect(invalid.status).toBe(400);
  expect(await snapshotDatabase()).toBe(before);
  const loan = await LoanAdvance.findOne();
  const update = await fetch(`${url}/${loan._id}`, {
    method: 'PUT',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify({ monthlyInstallment: 0 }),
  });
  expect(update.status).toBe(400);
  const cancel = await fetch(`${url}/${loan._id}`, {
    method: 'PUT',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify({ status: 'cancelled' }),
  });
  expect(cancel.status).toBe(200);
});

test('future salary revisions never set the wage for an earlier payroll month', async () => {
  const future = await Salary.create({
    employee: employee._id,
    employeeName: employee.name,
    employeeEmail: employee.email,
    baseSalary: 32000,
    totalSalary: 32000,
    effectiveFrom: '2026-11-01',
    salaryMonth: 11,
    salaryYear: 2026,
  });
  const september = await assertFinancialViews();
  expect(september.baseSalary).toBe(26000);
  const revision = await Salary.create({
    employee: employee._id,
    employeeName: employee.name,
    employeeEmail: employee.email,
    baseSalary: 28000,
    totalSalary: 28000,
    effectiveFrom: '2026-09-01',
    salaryMonth: 9,
    salaryYear: 2026,
  });
  const revised = await assertFinancialViews(9, 2026, { recalculateFromSource: true });
  expect(revised.baseSalary).toBe(28000);
  expect(String(revised.salarySource.salaryId)).toBe(String(revision._id));
  expect(String((await payrollSalarySource(employee._id, 11, 2026))._id)).toBe(String(future._id));
});

test('legacy salary actions share canonical deductions and cannot overwrite payroll-linked salary figures', async () => {
  const url = base.replace('/payroll', '/salary');
  const jsonHeaders = { ...headers, 'Content-Type': 'application/json' };
  const response = await fetch(`${url}/deductions`, {
    method: 'POST',
    headers: jsonHeaders,
    body: JSON.stringify({
      employeeId: employee._id,
      baseSalary: 26000,
      bonuses: 100,
      workingDaysInMonth: 26,
      month: 9,
      year: 2026,
    }),
  });
  expect(response.status).toBe(201);
  const { salary, payroll } = await response.json();
  expect(payroll.totalSalary).toBe(4300);
  expect(salary.totalSalary).toBe(4300);
  expect(payroll.penalties).toBe(150);
  expect(payroll.loanAmount).toBe(200);
  expect(payroll.professionalTax).toBe(200);
  // Some legacy records share a salary copy across months. The salary's own
  // declared period must win over an unrelated newer linked payroll.
  await Payroll.create({
    employee: employee._id,
    month: 10,
    year: 2026,
    status: 'paid',
    salaryRecord: salary._id,
    fullDays: 20,
    dailyWage: 1000,
    totalSalary: 19000,
    penalties: 1000,
  });
  const before = await snapshotDatabase();
  for (const [method, path, body] of [
    ['PATCH', `/${salary._id}`, { deductions: 0 }],
    ['DELETE', `/${salary._id}`, null],
    ['POST', `/generate/${employee._id}`, { month: 9, year: 2026, baseSalary: 99999 }],
  ]) {
    const rejected = await fetch(`${url}${path}`, {
      method,
      headers: jsonHeaders,
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    expect(rejected.status).toBe(409);
    expect(await snapshotDatabase()).toBe(before);
  }
  await Salary.updateOne(
    { _id: salary._id },
    { $set: { totalSalary: 99999, 'payrollBreakdown.penalties': 0, payslipStatus: 'generated' } }
  );
  const staleBefore = await snapshotDatabase();
  const html = await (await fetch(`${url}/payslip-html/${salary._id}`, { headers })).json();
  expect(html.payslipHtml).toContain('Net Salary</td><td class="total">4300.00');
  expect(html.payslipHtml).toContain('Penalties</td><td>150.00');
  const deductions = await (await fetch(`${url}/deductions/${salary._id}`, { headers })).json();
  expect(deductions.deductions.totalDeductions).toBe(550);
  expect(deductions.deductions.lateComingDeductions).toBe(150);
  expect(deductions.deductions.earningsReductions.alreadyIncludedInWorkedPay).toBe(true);
  const listed = await (await fetch(`${url}/find/${employee._id}`, { headers })).json();
  expect(listed.salaries.find((item) => item._id === salary._id).totalSalary).toBe(4300);
  const employeeHeaders = {
    Authorization: `Bearer ${jwt.sign({ _id: String(employee._id), role: 'employee' }, process.env.JWT_ACCESS_SECRET)}`,
  };
  const own = await (await fetch(`${url}/my-payslips`, { headers: employeeHeaders })).json();
  expect(own.salaries.find((item) => item._id === salary._id).totalSalary).toBe(4300);
  expect(await snapshotDatabase()).toBe(staleBefore);
});

afterAll(async () => {
  if (server) await new Promise((resolve) => server.close(resolve));
  await mongoose.disconnect();
  if (database) await database.stop();
  if (oldSecret === undefined) delete process.env.JWT_ACCESS_SECRET;
  else process.env.JWT_ACCESS_SECRET = oldSecret;
});

test('automatic recalculation refreshes old zero deductions but preserves explicit manual overrides', async () => {
  await Payroll.create({
    employee: employee._id,
    month: 9,
    year: 2026,
    status: 'unpaid',
    penalties: 0,
    loanAmount: 0,
    totalSalary: 0,
  });
  const updated = await recomputePayrollForAttendanceChange({
    employeeId: employee._id,
    month: 9,
    year: 2026,
  });
  expect(updated.penalties).toBe(150);
  expect(updated.loanAmount).toBe(200);
  await request(`/process/${employee._id}`, {
    month: 9,
    year: 2026,
    penalties: 0,
    loanAmount: 0,
    fullDays: 2,
    status: 'unpaid',
  });
  const manual = await recomputePayrollForAttendanceChange({
    employeeId: employee._id,
    month: 9,
    year: 2026,
  });
  expect(manual.penalties).toBe(0);
  expect(manual.loanAmount).toBe(0);
  expect(manual.fullDays).toBe(2);
});

test('grouped late deductions reconcile across current details, payroll rows, processing and payslips', async () => {
  const settingsResponse = {
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(data) {
      this.data = data;
      return this;
    },
  };
  await updatePayrollSettings(
    {
      body: {
        penalties: {
          chargeMode: 'per_block',
          blockSize: 3,
          blockDayFraction: 0.5,
        },
      },
    },
    settingsResponse
  );
  expect(settingsResponse.statusCode).toBe(200);
  expect(settingsResponse.data.settings.penalties.chargeMode).toBe('per_block');
  for (const date of [8, 9, 10, 11])
    await LateCheckIn.create({
      employee: employee._id,
      employeeEmail: employee.email,
      date: day(date),
      lateByMinutes: 20,
      predefinedCheckInTime: '09:30',
      actualCheckInTime: day(date),
    });
  const saved = await Payroll.create({
    employee: employee._id,
    month: 9,
    year: 2026,
    status: 'unpaid',
    baseSalary: 26000,
    dailyWage: 1000,
    penalties: 0,
    loanAmount: 0,
    totalSalary: 4500,
  });
  const before = await snapshotDatabase();
  const row = (
    await (await request(`/preview?month=9&year=2026&employeeId=${employee._id}`)).json()
  ).payrolls[0];
  const { breakdown } = await (
    await request(`/breakdown/${employee._id}?month=9&year=2026&source=current`)
  ).json();
  expect(row.penalties).toBe(1000);
  expect(row.loanAmount).toBe(200);
  expect(row.totalSalary).toBe(3350);
  expect(breakdown.rules.penaltySummary).toMatchObject({
    grouped: true,
    units: 2,
    pending: 2,
    amount: 1000,
  });
  expect(
    breakdown.components.penalties.items.filter((item) => item.amount > 0).map((item) => item.date)
  ).toEqual(['2026-09-04', '2026-09-09']);
  expect(breakdown.components.penalties.amountTotal).toBe(row.penalties);
  expect(breakdown.components.totalSalary.amountTotal).toBe(row.totalSalary);
  for (const format of ['compact', 'full']) {
    const { payslipHtml } = await (
      await request(`/payslip/preview/${employee._id}`, {
        month: 9,
        year: 2026,
        confirmPreview: true,
        recalculateFromSource: true,
        format,
      })
    ).json();
    expect(payslipHtml).toContain('Penalties</td><td>1000.00');
    expect(payslipHtml).toContain('Loan / Advance</td><td>200.00');
    expect(payslipHtml).toContain('Net Salary</td><td class="total">3350.00');
    expect(payslipHtml).toContain('PREVIEW — NOT FOR PAYMENT');
  }
  expect(await snapshotDatabase()).toBe(before);
  const result = await (
    await request(`/process/${employee._id}`, {
      month: 9,
      year: 2026,
      recalculateFromSource: true,
      status: 'unpaid',
    })
  ).json();
  expect(result.payroll.totalSalary).toBe(row.totalSalary);
  expect(result.payroll.calculationBreakdown.overrides || {}).toEqual({});
  const table = await (await request('/?month=9&year=2026&includePreview=true&all=true')).json();
  expect(table.payrolls.find((item) => item._id === String(saved._id)).penalties).toBe(1000);
  await Salary.updateOne(
    { _id: result.payroll.salaryRecord },
    {
      $set: {
        totalSalary: 99999,
        'payrollBreakdown.penalties': 0,
        'payrollBreakdown.loanAmount': 0,
      },
    }
  );
  const official = await (await request(`/payslip/${saved._id}`)).json();
  expect(official.payslipHtml).toContain('Penalties</td><td>1000.00');
  expect(official.payslipHtml).toContain('Net Salary</td><td class="total">3350.00');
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
      recalculateFromSource: format === 'full',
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
