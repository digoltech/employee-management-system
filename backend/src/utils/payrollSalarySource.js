import Salary from '../models/salarySchema.js';
import { getIstMonthRange } from './timezoneUtils.js';

export const payrollSalarySource = async (employeeId, month, year) => {
  const { end } = getIstMonthRange(month, year);
  const revision = await Salary.findOne({
    employee: employeeId,
    effectiveFrom: { $ne: null, $lte: end },
  })
    .sort({ effectiveFrom: -1, createdAt: -1, _id: -1 })
    .lean();
  if (revision) return revision;
  // Legacy records have no effective date. Do not pick a later payroll month's
  // generated salary as the contract for an earlier month.
  return Salary.findOne({
    employee: employeeId,
    effectiveFrom: null,
    $or: [
      { salaryYear: { $lt: year } },
      { salaryYear: year, salaryMonth: { $lte: month } },
      { salaryYear: null },
    ],
  })
    .sort({ createdAt: -1, _id: -1 })
    .lean();
};
