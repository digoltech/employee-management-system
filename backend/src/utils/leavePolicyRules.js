import { toIstDate } from './timezoneUtils.js';

export const LEAVE_POLICY_TYPES = Object.freeze({
  CUSTOM: 'custom',
  CASUAL: 'casual',
  PAID: 'paid',
  MEDICAL_EMERGENCY: 'medical_emergency',
});

export const STANDARD_LEAVE_POLICY_CONFIG = Object.freeze({
  [LEAVE_POLICY_TYPES.CASUAL]: Object.freeze({
    name: 'Casual Leave',
    description: '4 paid days per calendar year. Unused days do not carry forward.',
    autoAllocationCount: 4,
    autoAllocationPeriod: 'yearly',
    carryForwardCount: 0,
    carryForwardPeriod: 'yearly',
    countAsPaidLeave: true,
    encashmentAllowed: false,
    requiresDocument: false,
  }),
  [LEAVE_POLICY_TYPES.PAID]: Object.freeze({
    name: 'Paid Leave',
    description:
      '1 paid day is added each month. Each monthly credit is valid for 3 months; maximum balance is 3 days.',
    autoAllocationCount: 1,
    autoAllocationPeriod: 'monthly',
    carryForwardCount: 2,
    carryForwardPeriod: 'monthly',
    countAsPaidLeave: true,
    encashmentAllowed: false,
    requiresDocument: false,
  }),
  [LEAVE_POLICY_TYPES.MEDICAL_EMERGENCY]: Object.freeze({
    name: 'Medical / Emergency Leave',
    description:
      '4 paid days per calendar year shared by sick, medical, and emergency leave. Unused days do not carry forward.',
    autoAllocationCount: 4,
    autoAllocationPeriod: 'yearly',
    carryForwardCount: 0,
    carryForwardPeriod: 'yearly',
    countAsPaidLeave: true,
    encashmentAllowed: false,
  }),
});

export const STANDARD_LEAVE_CATEGORIES = Object.freeze({
  casual: ['casual_leave'],
  paid: ['paid_leave'],
  medical_emergency: ['sick_leave', 'medical_leave', 'emergency_leave'],
});

const monthOrdinal = (date) => {
  const ist = toIstDate(date);
  return ist.getUTCFullYear() * 12 + ist.getUTCMonth();
};

const monthKey = (ordinal) => {
  const year = Math.floor(ordinal / 12);
  const month = (ordinal % 12) + 1;
  return `${year}-${String(month).padStart(2, '0')}`;
};

/**
 * Simulate monthly accrual lots. A credit is available in its grant month and
 * the following two calendar months, then expires. Approved usage consumes
 * the oldest-expiring available credit first.
 */
export const calculateRollingLeaveBalance = ({
  effectiveDate,
  referenceDate,
  usageByMonth = new Map(),
  monthlyAllocation = 1,
  validityMonths = 3,
  maxBalance = 3,
}) => {
  const start = monthOrdinal(effectiveDate);
  const current = monthOrdinal(referenceDate);
  if (!Number.isFinite(start) || !Number.isFinite(current) || current < start) {
    return {
      total: 0,
      used: 0,
      remaining: 0,
      carryForwardDays: 0,
      expiringDays: 0,
      baseAllocation: monthlyAllocation,
    };
  }

  let lots = [];
  let currentOpening = 0;
  let currentUsed = 0;
  let currentExpiring = 0;

  for (let ordinal = start; ordinal <= current; ordinal += 1) {
    lots = lots.filter((lot) => lot.expiresAt >= ordinal && lot.days > 0);
    const opening = lots.reduce((sum, lot) => sum + lot.days, 0);
    const grant = Math.max(0, Math.min(monthlyAllocation, maxBalance - opening));
    if (grant > 0) {
      lots.push({
        grantMonth: ordinal,
        expiresAt: ordinal + validityMonths - 1,
        days: grant,
      });
    }

    const usage = Math.max(0, Number(usageByMonth.get(monthKey(ordinal)) || 0));
    let remainingUsage = usage;
    lots.sort(
      (left, right) => left.expiresAt - right.expiresAt || left.grantMonth - right.grantMonth
    );
    for (const lot of lots) {
      const taken = Math.min(lot.days, remainingUsage);
      lot.days -= taken;
      remainingUsage -= taken;
      if (remainingUsage <= 0) break;
    }
    lots = lots.filter((lot) => lot.days > 0);

    if (ordinal === current) {
      currentOpening = opening + grant;
      currentUsed = usage;
      currentExpiring = lots
        .filter((lot) => lot.expiresAt === ordinal)
        .reduce((sum, lot) => sum + lot.days, 0);
    }
  }

  const remaining = lots.reduce((sum, lot) => sum + lot.days, 0);
  const carryForwardDays = lots
    .filter((lot) => lot.grantMonth < current)
    .reduce((sum, lot) => sum + lot.days, 0);

  return {
    total: currentOpening,
    used: currentUsed,
    remaining,
    carryForwardDays,
    expiringDays: currentExpiring,
    baseAllocation: monthlyAllocation,
  };
};
