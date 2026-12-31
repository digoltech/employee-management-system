import { expect, test } from 'bun:test';
import {
  calculateRollingLeaveBalance,
  LEAVE_POLICY_TYPES,
  STANDARD_LEAVE_POLICY_CONFIG,
} from '../src/utils/leavePolicyRules.js';

const balanceAt = (month, usageByMonth = new Map()) =>
  calculateRollingLeaveBalance({
    effectiveDate: new Date('2026-01-01T00:00:00+05:30'),
    referenceDate: new Date(`2026-${String(month).padStart(2, '0')}-15T00:00:00+05:30`),
    usageByMonth,
  });

test('standard monthly paid leave accrues 1 per month with a three-credit rolling window', () => {
  expect([1, 2, 3, 4, 5].map((month) => balanceAt(month).remaining)).toEqual([1, 2, 3, 3, 3]);
  expect(balanceAt(3).total).toBe(3);
});

test('paid leave is consumed oldest-expiring first and expired credits do not remain banked', () => {
  const usage = new Map([
    ['2026-02', 1],
    ['2026-03', 1],
  ]);
  const balance = balanceAt(4, usage);
  expect(balance.remaining).toBe(2);
  expect(balance.carryForwardDays).toBe(1);
});

test('standard annual leave rules are paid, reset yearly, and do not carry forward', () => {
  expect(STANDARD_LEAVE_POLICY_CONFIG[LEAVE_POLICY_TYPES.CASUAL]).toMatchObject({
    autoAllocationCount: 4,
    autoAllocationPeriod: 'yearly',
    carryForwardCount: 0,
    countAsPaidLeave: true,
  });
  expect(STANDARD_LEAVE_POLICY_CONFIG[LEAVE_POLICY_TYPES.MEDICAL_EMERGENCY]).toMatchObject({
    autoAllocationCount: 4,
    autoAllocationPeriod: 'yearly',
    carryForwardCount: 0,
    countAsPaidLeave: true,
  });
  expect(STANDARD_LEAVE_POLICY_CONFIG[LEAVE_POLICY_TYPES.PAID]).toMatchObject({
    autoAllocationCount: 1,
    autoAllocationPeriod: 'monthly',
    countAsPaidLeave: true,
  });
});
