import { afterAll, beforeAll, expect, test } from 'bun:test';
import mongoose from 'mongoose';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import Employee from '../src/models/employeeSchema.js';
import Leave from '../src/models/leaveSchema.js';
import LeaveTemplate from '../src/models/leaveTemplateSchema.js';
import { getTemplateBalance } from '../src/utils/leaveTemplateUtils.js';

let replica;
beforeAll(async () => {
  replica = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  await mongoose.connect(replica.getUri());
}, 30000);
afterAll(async () => {
  await mongoose.disconnect();
  await replica?.stop();
});

const leaveDate = (day) => new Date(`2026-01-${String(day).padStart(2, '0')}T00:00:00+05:30`);
const makeLeave = (employee, day, leaveCategory, extra = {}) => ({
  employee: employee._id,
  employeeEmail: employee.email,
  reason: leaveCategory,
  status: 'approved',
  startDate: leaveDate(day),
  endDate: leaveDate(day),
  leaveCategory,
  paidDays: 1,
  isPaidLeave: true,
  ...extra,
});

test('standard policy balances count previous usage and share the medical/emergency annual quota', async () => {
  const employee = await Employee.create({
    name: 'Leave Policy Example',
    email: 'leave-policy@example.test',
    employeeCode: 'LEAVE-1',
    phoneNumber: '3333333333',
    password: 'unused',
  });
  const policyStart = new Date('2026-01-01T00:00:00+05:30');
  const [casual, paid, medicalEmergency] = await LeaveTemplate.create([
    {
      name: 'Casual Leave',
      policyType: 'casual',
      autoAllocationCount: 4,
      autoAllocationPeriod: 'yearly',
      countAsPaidLeave: true,
      effectiveDate: policyStart,
    },
    {
      name: 'Paid Leave',
      policyType: 'paid',
      autoAllocationCount: 1,
      autoAllocationPeriod: 'monthly',
      countAsPaidLeave: true,
      effectiveDate: policyStart,
    },
    {
      name: 'Medical / Emergency Leave',
      policyType: 'medical_emergency',
      autoAllocationCount: 4,
      autoAllocationPeriod: 'yearly',
      countAsPaidLeave: true,
      effectiveDate: policyStart,
    },
  ]);

  await Leave.create([
    makeLeave(employee, 5, 'medical_leave'),
    makeLeave(employee, 8, 'casual_leave'),
    makeLeave(employee, 10, 'emergency_leave'),
    makeLeave(employee, 12, 'paid_leave', {
      template: paid._id,
      templateName: paid.name,
      leaveMode: 'template',
      isTemplateBased: true,
      quotaDaysUsed: 1,
    }),
  ]);

  const referenceDate = new Date('2026-03-15T12:00:00+05:30');
  const [casualBalance, paidBalance, medicalBalance] = await Promise.all([
    getTemplateBalance({ employeeId: employee._id, template: casual, referenceDate }),
    getTemplateBalance({ employeeId: employee._id, template: paid, referenceDate }),
    getTemplateBalance({ employeeId: employee._id, template: medicalEmergency, referenceDate }),
  ]);
  const nextYearCasualBalance = await getTemplateBalance({
    employeeId: employee._id,
    template: casual,
    referenceDate: new Date('2027-01-15T12:00:00+05:30'),
  });

  expect(casualBalance).toMatchObject({ total: 4, used: 1, remaining: 3, carryForwardDays: 0 });
  expect(paidBalance).toMatchObject({ total: 2, used: 0, remaining: 2, carryForwardDays: 1 });
  expect(medicalBalance).toMatchObject({ total: 4, used: 2, remaining: 2, carryForwardDays: 0 });
  expect(nextYearCasualBalance).toMatchObject({
    total: 4,
    used: 0,
    remaining: 4,
    carryForwardDays: 0,
  });
}, 30000);
