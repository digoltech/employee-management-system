import { afterAll, beforeAll, expect, test } from 'bun:test';
import mongoose from 'mongoose';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import Employee from '../src/models/employeeSchema.js';
import Salary from '../src/models/salarySchema.js';
import Attendance from '../src/models/attendanceSchema.js';
import LateCheckIn from '../src/models/lateCheckInSchema.js';
import LeaveTemplate from '../src/models/leaveTemplateSchema.js';
import LeaveTemplateAssignment from '../src/models/leaveTemplateAssignmentSchema.js';
import HolidayTemplate from '../src/models/holidayTemplateSchema.js';
import TemplateAssignment from '../src/models/templateAssignmentSchema.js';
import PayrollSettings from '../src/models/payrollSettingsSchema.js';
import PayrollMonthSetting from '../src/models/payrollMonthSettingSchema.js';
import PayrollLeaveUse from '../src/models/payrollLeaveUseSchema.js';
import { getTemplateBalance } from '../src/utils/leaveTemplateUtils.js';
import { computePayroll, upsertPayroll } from '../src/services/payrollEngine.js';

let replica;
beforeAll(async () => {
  replica = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  await mongoose.connect(replica.getUri());
});
afterAll(async () => {
  await mongoose.disconnect();
  await replica.stop();
});

test('leave offset saves once, reduces carry balance, and overtime is month gated', async () => {
  const employee = await Employee.create({
    name: 'Payroll Example',
    email: 'payroll@example.test',
    employeeCode: 'PAY-1',
    phoneNumber: '1111111111',
    password: 'unused',
  });
  await Salary.create({
    employee: employee._id,
    employeeName: employee.name,
    employeeEmail: employee.email,
    baseSalary: 26000,
    contractBaseSalary: 26000,
    totalSalary: 26000,
    effectiveFrom: new Date('2026-09-01T00:00:00+05:30'),
  });
  const template = await LeaveTemplate.create({
    name: 'Paid leave',
    autoAllocationCount: 2,
    autoAllocationPeriod: 'monthly',
    carryForwardCount: 2,
    carryForwardPeriod: 'monthly',
    effectiveDate: new Date('2026-09-01T00:00:00+05:30'),
    countAsPaidLeave: true,
  });
  await LeaveTemplateAssignment.create({ employee: employee._id, template: template._id });
  const otherTemplate = await LeaveTemplate.create({
    name: 'Other paid leave',
    autoAllocationCount: 1,
    autoAllocationPeriod: 'monthly',
    effectiveDate: new Date('2026-09-01T00:00:00+05:30'),
    countAsPaidLeave: true,
  });
  await LeaveTemplateAssignment.create({ employee: employee._id, template: otherTemplate._id });
  const payrollSettings = await PayrollSettings.create({
    penalties: { enabled: true, chargeMode: 'per_block', blockSize: 3, blockDayFraction: 1 },
    overtime: { rateBasis: 'fixed', hourlyRate: 100, bufferMinutes: '00:00' },
  });
  const firstDay = new Date('2026-10-01T09:30:00+05:30');
  const attendance = await Attendance.create({
    employee: employee._id,
    employeeEmail: employee.email,
    date: firstDay,
    checkInTime: firstDay,
    totalWorkingTime: 0,
  });
  for (const day of [1, 2, 3]) {
    const date = new Date(`2026-10-0${day}T10:00:00+05:30`);
    await LateCheckIn.create({
      employee: employee._id,
      employeeEmail: employee.email,
      date,
      lateByMinutes: 30,
      predefinedCheckInTime: '09:30',
      actualCheckInTime: date,
    });
  }
  const options = { employee, month: 10, year: 2026, payrollSettings };
  const preview = await computePayroll({ ...options, includeBreakdown: true });
  expect(preview.checkoutPendingDays).toBe(1);
  const pendingEvidence =
    preview.calculationBreakdown.components.checkoutPendingDays.items[0].attendanceEvidence;
  expect(new Date(pendingEvidence.checkInTime).getTime()).toBe(firstDay.getTime());
  expect(pendingEvidence.checkOutTime).toBeNull();
  expect(pendingEvidence.totalWorkingTime).toBeNull();
  expect(preview.fullDays).toBe(1);
  expect(preview.overtimeEnabled).toBe(false);
  expect(preview.overtimeAmount).toBe(0);
  expect(preview.grossLatePenalty).toBeCloseTo(preview.dailyWage, 2);
  expect(
    preview.leaveOffsetOptions.find((option) => option.templateId === String(template._id))
      .availableDays
  ).toBe(4);
  expect(
    preview.leaveOffsetOptions.find((option) => option.templateId === String(otherTemplate._id))
      .availableDays
  ).toBe(1);

  const use = { leaveOffsetDays: 1, leaveOffsetTemplate: String(template._id) };
  const saved = await upsertPayroll({ ...options, ...use });
  expect(saved.penalties).toBe(0);
  expect(saved.leaveOffsetAmount).toBeCloseTo(preview.dailyWage, 2);
  await upsertPayroll({ ...options, ...use });
  expect(await PayrollLeaveUse.countDocuments({ employee: employee._id })).toBe(1);
  const balance = await getTemplateBalance({
    employeeId: employee._id,
    template,
    referenceDate: firstDay,
  });
  expect(balance.remaining).toBe(3);
  const nextMonthBalance = await getTemplateBalance({
    employeeId: employee._id,
    template,
    referenceDate: new Date('2026-11-01T09:30:00+05:30'),
  });
  expect(nextMonthBalance.carryForwardDays).toBe(1);
  const otherBalance = await getTemplateBalance({
    employeeId: employee._id,
    template: otherTemplate,
    referenceDate: firstDay,
  });
  expect(otherBalance.remaining).toBe(1);

  await PayrollMonthSetting.create({
    employee: employee._id,
    month: 10,
    year: 2026,
    overtimeEnabled: true,
  });
  attendance.checkOutTime = new Date('2026-10-01T19:00:00+05:30');
  attendance.totalWorkingTime = 600;
  await attendance.save();
  const enabled = await computePayroll(options);
  expect(enabled.overtimeEnabled).toBe(true);
  expect(enabled.overtimeHours).toBe(2);
  expect(enabled.overtimeAmount).toBe(200);
  const selectedBalance = enabled.leaveOffsetOptions.find(
    (option) => option.templateId === String(template._id)
  );
  expect(selectedBalance.availableDays).toBe(3);
  expect(selectedBalance.maximumSelectableDays).toBe(4);
  const paid = await upsertPayroll({ ...options, ...use, status: 'paid' });
  expect(paid.status).toBe('paid');
}, 30000);

test('scheduled holidays do not reduce the daily-wage divisor or inflate late penalties', async () => {
  const employee = await Employee.create({
    name: 'Holiday Payroll Example',
    email: 'holiday-payroll@example.test',
    employeeCode: 'PAY-2',
    phoneNumber: '2222222222',
    password: 'unused',
  });
  await Salary.create({
    employee: employee._id,
    employeeName: employee.name,
    employeeEmail: employee.email,
    baseSalary: 26000,
    contractBaseSalary: 26000,
    totalSalary: 26000,
    effectiveFrom: new Date('2026-04-01T00:00:00+05:30'),
  });
  const holidayTemplate = await HolidayTemplate.create({
    name: 'April holidays',
    year: 2026,
    type: 'fixed',
    holidays: [6, 13, 20].map((day) => ({
      name: `Holiday ${day}`,
      date: new Date(`2026-04-${String(day).padStart(2, '0')}T00:00:00+05:30`),
    })),
  });
  await TemplateAssignment.create({ employee: employee._id, template: holidayTemplate._id });
  const payrollSettings = await PayrollSettings.create({
    penalties: { enabled: true, chargeMode: 'per_block', blockSize: 3, blockDayFraction: 1 },
  });
  for (const day of [1, 2, 3]) {
    const date = new Date(`2026-04-0${day}T10:00:00+05:30`);
    await LateCheckIn.create({
      employee: employee._id,
      employeeEmail: employee.email,
      date,
      lateByMinutes: 30,
      predefinedCheckInTime: '09:30',
      actualCheckInTime: date,
    });
  }

  const payroll = await computePayroll({ employee, month: 4, year: 2026, payrollSettings });

  expect(payroll.workingDays).toBe(26);
  expect(payroll.dailyWage).toBe(1000);
  expect(payroll.grossLatePenalty).toBe(1000);
}, 30000);
