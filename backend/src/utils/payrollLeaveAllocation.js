import { getPayrollLeaveDateKeys } from './leaveTemplateUtils.js';
import { getIstMonthRange, toIstDate } from './timezoneUtils.js';

const dayUnits = (value) => Math.round(value * 10000) / 10000;

// A request stores an aggregate paid quota, not a per-date paid/unpaid split.
// Allocate that quota proportionally over eligible days in each payroll month.
export const allocatePayrollPaidLeave = async ({ employeeId, leave, month, year }) => {
  const first = toIstDate(leave.startDate),
    last = toIstDate(leave.endDate);
  const firstIndex = first.getUTCFullYear() * 12 + first.getUTCMonth();
  const lastIndex = last.getUTCFullYear() * 12 + last.getUTCMonth();
  const periods = [];
  for (let index = firstIndex; index <= lastIndex; index++) {
    const period = { month: (index % 12) + 1, year: Math.floor(index / 12) };
    const range = getIstMonthRange(period.month, period.year);
    const start = new Date(Math.max(new Date(leave.startDate), range.start));
    const end = new Date(Math.min(new Date(leave.endDate), range.end));
    const dateKeys = await getPayrollLeaveDateKeys({
      employeeId,
      leaves: [leave],
      startDate: start,
      endDate: end,
    });
    periods.push({ ...period, start, end, eligible: dateKeys.length, dateKeys });
  }
  const totalEligible = periods.reduce((sum, period) => sum + period.eligible, 0);
  const paidQuota =
    Number(leave.paidDays) > 0
      ? Number(leave.paidDays)
      : leave.isPaidLeave && !Number(leave.unpaidDays || 0)
        ? totalEligible
        : 0;
  const totalPaidDays = Math.min(totalEligible, paidQuota);
  let previous = 0;
  for (const period of periods) {
    const next = previous + period.eligible;
    if (period.month === month && period.year === year) {
      const days = totalEligible
        ? dayUnits((totalPaidDays * next) / totalEligible) -
          dayUnits((totalPaidDays * previous) / totalEligible)
        : 0;
      return {
        leave: { ...leave, startDate: period.start, endDate: period.end },
        days: dayUnits(days),
        totalPaidDays,
        eligibleDaysInMonth: period.eligible,
        eligibleDateKeys: period.dateKeys,
        monthlyPaidDays: dayUnits(days),
        totalEligibleDays: totalEligible,
        allocationMethod: periods.length > 1 ? 'proportional_by_month' : 'approved_paid_days',
      };
    }
    previous = next;
  }
  return { leave, days: 0, totalPaidDays, totalEligibleDays: totalEligible };
};
