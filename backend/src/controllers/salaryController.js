import mongoose from 'mongoose';
import Salary from '../models/salarySchema.js';
import Employee from '../models/employeeSchema.js';
import Payroll from '../models/payrollSchema.js';
import PayslipSettings from '../models/payslipSettingsSchema.js';
import sendEmail from '../services/sendEmail.js';
import { generatePayslipHtml, getDefaultPayslipSettings } from '../utils/payslipUtils.js';
import { calculatePayrollAmounts, payrollMoney } from '../utils/payrollCalculation.js';
import { createPayrollFromSalaryRequest } from '../services/payrollEngine.js';
import { toIstDate } from '../utils/timezoneUtils.js';
import {
  payrollForSalary,
  salaryPayrollView,
  payrollSalaryViews,
} from '../utils/payrollSalaryView.js';

const resolvePayslipSettings = async () => {
  let settings = await PayslipSettings.findOne();
  if (!settings) {
    settings = new PayslipSettings(getDefaultPayslipSettings());
    await settings.save();
  }
  return settings;
};

const pickTemplate = (settings, templateId) => {
  const selectedId = templateId || settings.activeTemplateId;
  return (
    settings.templates.find((template) => template.id === selectedId) ||
    settings.templates[0] || {
      id: 'classic-template',
      name: 'Classic Ledger',
      accentStyle: 'classic',
    }
  );
};

const normalizeSalaryValues = ({ baseSalary = 0, bonuses = 0, deductions = 0 }) => {
  const base = Number(baseSalary) || 0;
  const bonus = Number(bonuses) || 0;
  const deduction = Number(deductions) || 0;

  return {
    baseSalary: base,
    bonuses: bonus,
    deductions: deduction,
    totalSalary: base + bonus - deduction,
  };
};

const parseMoneyField = (value, { field, required = false, min = 0 } = {}) => {
  if (value === undefined || value === null || value === '') {
    if (required) return { error: `${field} is required` };
    return { value: undefined };
  }
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return { error: `${field} must be a valid number` };
  if (parsed < min) return { error: `${field} must be at least ${min}` };
  return { value: parsed };
};

const parseMonthYear = ({ month, year, defaultDate = new Date() }) => {
  const monthNum =
    month === undefined || month === null || month === ''
      ? defaultDate.getMonth() + 1
      : Number(month);
  const yearNum =
    year === undefined || year === null || year === '' ? defaultDate.getFullYear() : Number(year);
  if (!Number.isInteger(monthNum) || monthNum < 1 || monthNum > 12) {
    return { error: 'Salary month must be between 1 and 12' };
  }
  if (!Number.isInteger(yearNum) || yearNum < 2000 || yearNum > 2100) {
    return { error: 'Salary year must be between 2000 and 2100' };
  }
  return { value: { month: monthNum, year: yearNum } };
};

const parseEffectiveDate = (value) => {
  if (value === undefined) return { value: undefined };
  if (value === null || value === '') return { value: null };
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return { error: 'Effective date is invalid' };
  return { value: parsed };
};

const sanitizeReason = (value) => {
  if (value === undefined) return { value: undefined };
  const trimmed = String(value || '').trim();
  if (trimmed.length > 200) return { error: 'Revision reason cannot exceed 200 characters' };
  return { value: trimmed || null };
};

export const addSalary = async (req, res) => {
  try {
    const { employeeId } = req.params;

    if (!employeeId || !mongoose.Types.ObjectId.isValid(employeeId)) {
      return res.status(400).json({ message: 'Invalid employee ID' });
    }

    const {
      baseSalary,
      bonuses = 0,
      deductions = 0,
      salaryMonth,
      salaryYear,
      effectiveFrom,
      revisionReason,
    } = req.body;

    const parsedBase = parseMoneyField(baseSalary, {
      field: 'Base salary',
      required: true,
      min: 1,
    });
    const parsedBonuses = parseMoneyField(bonuses, { field: 'Bonuses', min: 0 });
    const parsedDeductions = parseMoneyField(deductions, { field: 'Deductions', min: 0 });
    const parsedMonthYear = parseMonthYear({ month: salaryMonth, year: salaryYear });
    const parsedEffectiveFrom = parseEffectiveDate(effectiveFrom);
    const parsedReason = sanitizeReason(revisionReason);
    const firstError = [
      parsedBase.error,
      parsedBonuses.error,
      parsedDeductions.error,
      parsedMonthYear.error,
      parsedEffectiveFrom.error,
      parsedReason.error,
    ].find(Boolean);
    if (firstError) {
      return res.status(400).json({ message: firstError });
    }

    const employee = await Employee.findById(employeeId);
    if (!employee) {
      return res.status(404).json({ message: 'Employee not found' });
    }

    const normalized = normalizeSalaryValues({
      baseSalary: parsedBase.value,
      bonuses: parsedBonuses.value ?? 0,
      deductions: parsedDeductions.value ?? 0,
    });

    const salary = new Salary({
      employee: employeeId,
      employeeName: employee.name,
      employeeEmail: employee.email,
      ...normalized,
      salaryMonth: parsedMonthYear.value.month,
      salaryYear: parsedMonthYear.value.year,
      effectiveFrom:
        parsedEffectiveFrom.value === undefined ? new Date() : parsedEffectiveFrom.value,
      revisionReason: parsedReason.value || 'Initial onboarding salary',
    });

    await salary.save();

    return res.status(201).json({ message: 'Salary added successfully', salary });
  } catch (err) {
    return res.status(500).json({ message: 'Error adding salary', error: err.message });
  }
};

export const generatePayslip = async (req, res) => {
  try {
    const { employeeId } = req.params;
    const {
      salaryId,
      month,
      year,
      templateId,
      sendByEmail = false,
      baseSalary,
      bonuses,
      deductions,
    } = req.body;

    if (!employeeId || !mongoose.Types.ObjectId.isValid(employeeId)) {
      return res.status(400).json({ message: 'Invalid employee ID' });
    }

    const employee = await Employee.findById(employeeId);
    if (!employee) {
      return res.status(404).json({ message: 'Employee not found' });
    }

    const payslipMonth = Number(month) || new Date().getMonth() + 1;
    const payslipYear = Number(year) || new Date().getFullYear();

    let salary = null;

    if (salaryId && mongoose.Types.ObjectId.isValid(salaryId)) {
      salary = await Salary.findById(salaryId);
    }

    if (!salary) {
      salary = await Salary.findOne({
        employee: employeeId,
        salaryMonth: payslipMonth,
        salaryYear: payslipYear,
      }).sort({ createdAt: -1 });
    }

    const normalized = normalizeSalaryValues({ baseSalary, bonuses, deductions });

    if (salary && String(salary.employee) !== String(employeeId))
      return res.status(404).json({ message: 'Salary record not found for this employee' });
    const payroll = salary
      ? await payrollForSalary(salary)
      : await Payroll.findOne({
          employee: employeeId,
          month: payslipMonth,
          year: payslipYear,
        }).lean();
    if (
      payroll &&
      (baseSalary !== undefined ||
        bonuses !== undefined ||
        deductions !== undefined ||
        payroll.month !== payslipMonth ||
        payroll.year !== payslipYear)
    )
      return res.status(409).json({
        message:
          'Use Payroll Management to change payroll amounts or periods. The payslip uses saved payroll figures.',
      });

    if (!salary) {
      if (!normalized.baseSalary) {
        return res
          .status(400)
          .json({ message: 'Base salary is required for new payslip generation' });
      }

      salary = new Salary({
        employee: employeeId,
        employeeName: employee.name,
        employeeEmail: employee.email,
        ...normalized,
        salaryMonth: payslipMonth,
        salaryYear: payslipYear,
      });
    } else if (baseSalary !== undefined || bonuses !== undefined || deductions !== undefined) {
      salary.payrollBreakdown = undefined;
      salary.baseSalary = normalized.baseSalary || salary.baseSalary;
      if (baseSalary !== undefined) salary.contractBaseSalary = salary.baseSalary;
      salary.bonuses =
        baseSalary !== undefined || bonuses !== undefined ? normalized.bonuses : salary.bonuses;
      salary.deductions =
        baseSalary !== undefined || deductions !== undefined
          ? normalized.deductions
          : salary.deductions;
      salary.totalSalary = salary.baseSalary + salary.bonuses - salary.deductions;
    }

    const settings = await resolvePayslipSettings();
    const selectedTemplate = pickTemplate(settings, templateId || salary.templateId);

    salary.templateId = selectedTemplate.id;
    salary.templateName = selectedTemplate.name;
    salary.salaryMonth = payslipMonth;
    salary.salaryYear = payslipYear;
    salary.generatedAt = new Date();
    salary.generatedBy = req.user?._id;
    salary.payslipStatus = 'generated';
    salary.payslipSnapshot = {
      companyName: settings.companyName,
      companyAddress: settings.companyAddress,
      companyEmail: settings.companyEmail,
      companyPhone: settings.companyPhone,
      logoData: settings.logoData,
      signatureData: settings.signatureData,
      primaryColor: settings.primaryColor,
      secondaryColor: settings.secondaryColor,
      footerNote: settings.footerNote,
    };

    await salary.save();

    const payslipHtml = generatePayslipHtml({
      salary,
      employee,
      settings: salary.payslipSnapshot,
      template: selectedTemplate,
      payroll,
    });

    if (sendByEmail) {
      await sendEmail(
        employee.email,
        `Payslip - ${salary.salaryMonth}/${salary.salaryYear}`,
        payslipHtml
      );
      salary.emailedAt = new Date();
      await salary.save();
    }

    return res.status(200).json({
      message: sendByEmail
        ? 'Payslip generated and emailed successfully'
        : 'Payslip generated successfully',
      salary: salaryPayrollView(salary, payroll),
      payslipHtml,
    });
  } catch (err) {
    return res.status(500).json({ message: 'Error generating payslip', error: err.message });
  }
};

export const sendPayslipEmail = async (req, res) => {
  try {
    const { salaryId } = req.params;

    if (!salaryId || !mongoose.Types.ObjectId.isValid(salaryId)) {
      return res.status(400).json({ message: 'Invalid salary ID' });
    }

    const salary = await Salary.findById(salaryId);
    if (!salary) {
      return res.status(404).json({ message: 'Salary record not found' });
    }

    const employee = await Employee.findById(salary.employee);
    if (!employee) {
      return res.status(404).json({ message: 'Employee not found' });
    }

    const template = {
      id: salary.templateId,
      name: salary.templateName,
      accentStyle: 'classic',
    };

    const settings = salary.payslipSnapshot?.companyName
      ? salary.payslipSnapshot
      : (await resolvePayslipSettings()).toObject();

    const payroll = await payrollForSalary(salary);
    const payslipHtml = generatePayslipHtml({ salary, employee, settings, template, payroll });
    await sendEmail(
      employee.email,
      `Payslip - ${salary.salaryMonth}/${salary.salaryYear}`,
      payslipHtml
    );

    salary.emailedAt = new Date();
    await salary.save();

    return res.status(200).json({ message: 'Payslip emailed successfully' });
  } catch (err) {
    return res.status(500).json({ message: 'Error sending payslip email', error: err.message });
  }
};

export const getPayslipHtmlBySalaryId = async (req, res) => {
  try {
    const { salaryId } = req.params;

    if (!salaryId || !mongoose.Types.ObjectId.isValid(salaryId)) {
      return res.status(400).json({ message: 'Invalid salary ID' });
    }

    const salary = await Salary.findById(salaryId);
    if (!salary) {
      return res.status(404).json({ message: 'Salary record not found' });
    }

    if (req.user.role === 'employee' && req.user._id !== String(salary.employee)) {
      return res.status(403).json({ message: 'You can only access your own payslip' });
    }

    const employee = await Employee.findById(salary.employee);
    if (!employee) {
      return res.status(404).json({ message: 'Employee not found' });
    }

    const template = {
      id: salary.templateId,
      name: salary.templateName,
      accentStyle: 'classic',
    };

    const settings = salary.payslipSnapshot?.companyName
      ? salary.payslipSnapshot
      : (await resolvePayslipSettings()).toObject();

    const payroll = await payrollForSalary(salary);
    const payslipHtml = generatePayslipHtml({ salary, employee, settings, template, payroll });

    return res.status(200).json({ message: 'Payslip fetched successfully', payslipHtml });
  } catch (error) {
    return res.status(500).json({ message: 'Error fetching payslip html', error: error.message });
  }
};

// Get all salaries
export const getAllSalaries = async (req, res) => {
  try {
    const activeIds = await Employee.find({
      employmentStatus: { $nin: ['relieved', 'deleting'] },
    }).distinct('_id');
    const salaries = await Salary.find({ employee: { $in: activeIds } })
      .populate('employee', 'name email')
      .sort({ paymentDate: -1, createdAt: -1 });
    return res.status(200).json({
      message: 'Salaries fetched successfully',
      salaries: await payrollSalaryViews(salaries),
    });
  } catch (err) {
    return res.status(500).json({ message: 'Error fetching salaries', error: err.message });
  }
};

// Get salary by employee
export const getSalaryByEmployee = async (req, res) => {
  try {
    const { employeeId } = req.params;

    if (req.user.role === 'employee' && req.user._id !== employeeId) {
      return res.status(403).json({ message: 'You can only access your own salary records' });
    }

    const salaries = await Salary.find({ employee: employeeId }).sort({
      paymentDate: -1,
      createdAt: -1,
    });
    if (!salaries || salaries.length === 0) {
      return res.status(404).json({ message: 'No salary records found for this employee' });
    }

    return res.status(200).json({
      message: 'Salaries fetched successfully',
      salaries: await payrollSalaryViews(salaries),
    });
  } catch (err) {
    return res.status(500).json({ message: 'Error fetching salaries', error: err.message });
  }
};

export const getMyPayslips = async (req, res) => {
  try {
    const salaries = await Salary.find({ employee: req.user._id, payslipStatus: 'generated' }).sort(
      {
        salaryYear: -1,
        salaryMonth: -1,
        createdAt: -1,
      }
    );

    return res.status(200).json({
      message: 'Payslips fetched successfully',
      salaries: await payrollSalaryViews(salaries),
    });
  } catch (error) {
    return res.status(500).json({ message: 'Error fetching payslips', error: error.message });
  }
};

// Update salary by ID
export const updateSalary = async (req, res) => {
  try {
    const { salaryId } = req.params;
    const { baseSalary, bonuses, deductions, effectiveFrom, revisionReason } = req.body;

    const salary = await Salary.findById(salaryId);
    if (!salary) {
      return res.status(404).json({ message: 'Salary record not found' });
    }
    if (await Payroll.exists({ salaryRecord: salary._id }))
      return res.status(409).json({
        message:
          'This salary is linked to payroll. Add a salary revision for contract changes, or recalculate unpaid payroll in Payroll Management.',
      });

    const parsedBase = parseMoneyField(baseSalary, { field: 'Base salary', min: 1 });
    const parsedBonuses = parseMoneyField(bonuses, { field: 'Bonuses', min: 0 });
    const parsedDeductions = parseMoneyField(deductions, { field: 'Deductions', min: 0 });
    const parsedEffectiveFrom = parseEffectiveDate(effectiveFrom);
    const parsedReason = sanitizeReason(revisionReason);
    const firstError = [
      parsedBase.error,
      parsedBonuses.error,
      parsedDeductions.error,
      parsedEffectiveFrom.error,
      parsedReason.error,
    ].find(Boolean);
    if (firstError) {
      return res.status(400).json({ message: firstError });
    }

    if (parsedBase.value !== undefined) {
      salary.baseSalary = parsedBase.value;
      salary.contractBaseSalary = parsedBase.value;
    }
    if (parsedBonuses.value !== undefined) salary.bonuses = parsedBonuses.value;
    if (parsedDeductions.value !== undefined) salary.deductions = parsedDeductions.value;
    if (
      parsedBase.value !== undefined ||
      parsedBonuses.value !== undefined ||
      parsedDeductions.value !== undefined
    ) {
      salary.payrollBreakdown = undefined;
    }
    if (parsedEffectiveFrom.value !== undefined) salary.effectiveFrom = parsedEffectiveFrom.value;
    if (parsedReason.value !== undefined) salary.revisionReason = parsedReason.value;
    salary.totalSalary = salary.baseSalary + salary.bonuses - salary.deductions;

    await salary.save();

    return res.status(200).json({ message: 'Salary updated successfully', salary });
  } catch (err) {
    return res.status(500).json({ message: 'Error updating salary', error: err.message });
  }
};

// Delete salary by ID
export const deleteSalary = async (req, res) => {
  try {
    const { salaryId } = req.params;

    if (await Payroll.exists({ salaryRecord: salaryId }))
      return res.status(409).json({ message: 'Cannot delete a salary linked to payroll.' });
    const salary = await Salary.findByIdAndDelete(salaryId);
    if (!salary) {
      return res.status(404).json({ message: 'Salary record not found' });
    }

    return res.status(200).json({ message: 'Salary record deleted successfully' });
  } catch (err) {
    return res.status(500).json({ message: 'Error deleting salary', error: err.message });
  }
};

// Get salary deductions
export const getSalaryDeductions = async (req, res) => {
  try {
    const { salaryId } = req.params;

    const salary = await Salary.findById(salaryId);
    if (!salary) {
      return res.status(404).json({ message: 'Salary record not found' });
    }
    const payroll = await payrollForSalary(salary);
    if (payroll) {
      const amounts = calculatePayrollAmounts(payroll);
      return res.status(200).json({
        message: 'Payroll deductions fetched successfully',
        deductions: {
          lateComingDeductions: payroll.penalties,
          loanAmount: payroll.loanAmount,
          professionalTax: payroll.professionalTax,
          totalDeductions: amounts.deductions,
          absenceDeductions: 0,
          earningsReductions: {
            halfDays: payrollMoney(payroll.halfDays * payroll.dailyWage * 0.5),
            absentDays: payrollMoney(Number(payroll.absentDays || 0) * payroll.dailyWage),
            approvedUnpaidLeave: payrollMoney(
              Number(payroll.unpaidLeaveDays || 0) * payroll.dailyWage
            ),
            shortDays: payrollMoney(Number(payroll.shortDays || 0) * payroll.dailyWage),
            beforeJoiningDays: payrollMoney(
              Number(payroll.beforeJoiningDays || 0) * payroll.dailyWage
            ),
            historicalUnclassifiedDays:
              payroll.absentDays == null
                ? payrollMoney(Number(payroll.unpaidDays || 0) * payroll.dailyWage)
                : 0,
            alreadyIncludedInWorkedPay: true,
          },
          netPayAdjustment: payrollMoney(payroll.totalSalary - amounts.netPay),
        },
      });
    }

    return res.status(200).json({
      message: 'Salary deductions fetched successfully',
      deductions: {
        lateComingDeductions: salary.lateComingDeductions,
        absenceDeductions: salary.absenceDeductions,
        totalDeductions: salary.deductions,
      },
    });
  } catch (err) {
    return res
      .status(500)
      .json({ message: 'Error fetching salary deductions', error: err.message });
  }
};

// Add salary with deductions
export const addSalaryWithDeductions = async (req, res) => {
  try {
    const { employeeId, baseSalary, bonuses = 0, workingDaysInMonth } = req.body;

    const parsedBase = parseMoneyField(baseSalary, {
      field: 'Base salary',
      required: true,
      min: 1,
    });
    const parsedBonuses = parseMoneyField(bonuses, { field: 'Bonuses', min: 0 });
    const parsedWorkingDays = Number(workingDaysInMonth);
    if (parsedBase.error || parsedBonuses.error) {
      return res.status(400).json({ message: parsedBase.error || parsedBonuses.error });
    }
    if (!Number.isFinite(parsedWorkingDays) || parsedWorkingDays <= 0) {
      return res.status(400).json({ message: 'Working days in month must be greater than 0' });
    }

    const employee = await Employee.findById(employeeId);
    if (!employee) {
      return res.status(404).json({ message: 'Employee not found' });
    }

    const today = toIstDate(new Date());
    const payroll = await createPayrollFromSalaryRequest({
      employee,
      month: Number(req.body.month ?? today.getUTCMonth() + 1),
      year: Number(req.body.year ?? today.getUTCFullYear()),
      baseSalary: parsedBase.value,
      bonus: parsedBonuses.value ?? 0,
      processedBy: req.user?._id,
      confirmEarlyProcessing: req.body.confirmEarlyProcessing === true,
    });
    const salary = await Salary.findById(payroll.salaryRecord);
    return res
      .status(201)
      .json({ message: 'Salary with payroll deductions added successfully', salary, payroll });
  } catch (err) {
    return res.status(err.statusCode || 500).json({
      message: err.statusCode ? err.message : 'Error adding salary with deductions',
      error: err.message,
    });
  }
};
