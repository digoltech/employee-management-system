import {
  classifyLegacyPayrollBreakdown,
  reconcileBreakdown,
  withPayrollAdjustment,
} from '../utils/payrollBreakdown.js';
import mongoose from 'mongoose';
import PayrollMonthSetting from '../models/payrollMonthSettingSchema.js';
import { withAttendancePeriod } from '../services/attendanceTransactionService.js';
import Payroll from '../models/payrollSchema.js';
import PayrollHistory from '../models/payrollHistorySchema.js';
import Salary from '../models/salarySchema.js';
import Employee from '../models/employeeSchema.js';

import AdminAttendanceSettings from '../models/adminAttendanceSettingsSchema.js';

import sendEmail from '../services/sendEmail.js';
import { generatePayslipHtml } from '../utils/payslipUtils.js';
import { calculatePayrollAmounts } from '../utils/payrollCalculation.js';

import {
  PAYROLL_PREVIEW_CONCURRENCY,
  mapWithConcurrency,
  resolvePayslipSettings,
  resolvePayrollSettings,
  toPlainObject,
  mergePayslipSettings,
  pickTemplate,
  getMonthRange,
  isPayrollMonthClosed,
  hasPayrollMonthStarted,
  toMonthIndex,
  computePayroll,
  upsertPayroll,
  validPayrollPeriod,
} from '../services/payrollEngine.js';
export {
  createPayrollFromSalaryRequest,
  recomputePayrollForAttendanceChange,
  syncSundayCompensationForAttendanceChange,
} from '../services/payrollEngine.js';

const emailPaidPayrollPayslip = async ({ payroll, employee, processedBy }) => {
  if (payroll?.status !== 'paid' || !payroll?.salaryRecord) return;

  const salary = await Salary.findById(payroll.salaryRecord);
  if (!salary) return;

  const settings = await resolvePayslipSettings();
  const template = {
    id: salary.templateId,
    name: salary.templateName,
    accentStyle: 'classic',
  };

  const mergedSettings = mergePayslipSettings(salary.payslipSnapshot, settings);
  const payslipHtml = generatePayslipHtml({
    salary,
    employee,
    settings: mergedSettings,
    template,
    payroll,
  });

  const attachments = [];
  let emailHtml = payslipHtml;

  if (mergedSettings.logoData) {
    const logoMatch = mergedSettings.logoData.match(/^data:(image\/\w+);base64,(.+)$/);
    if (logoMatch) {
      const mimeType = logoMatch[1];
      const extension = mimeType.split('/')[1] || 'png';
      attachments.push({
        filename: `company_logo.${extension}`,
        content: Buffer.from(logoMatch[2], 'base64'),
        cid: 'company_logo',
      });
      emailHtml = emailHtml.replace(mergedSettings.logoData, 'cid:company_logo');
    }
  }

  if (mergedSettings.signatureData) {
    const sigMatch = mergedSettings.signatureData.match(/^data:(image\/\w+);base64,(.+)$/);
    if (sigMatch) {
      const mimeType = sigMatch[1];
      const extension = mimeType.split('/')[1] || 'png';
      attachments.push({
        filename: `authorized_signature.${extension}`,
        content: Buffer.from(sigMatch[2], 'base64'),
        cid: 'authorized_signature',
      });
      emailHtml = emailHtml.replace(mergedSettings.signatureData, 'cid:authorized_signature');
    }
  }

  await sendEmail(
    employee.email,
    `Payslip - ${salary.salaryMonth}/${salary.salaryYear}`,
    emailHtml,
    attachments
  );

  salary.payslipStatus = 'generated';
  salary.generatedAt = new Date();
  salary.generatedBy = processedBy;
  salary.emailedAt = new Date();
  await salary.save();
};

export const processPayrollForEmployee = async (req, res) => {
  try {
    const { employeeId } = req.params;
    const month = Number(req.body.month);
    const year = Number(req.body.year);

    if (!mongoose.Types.ObjectId.isValid(employeeId)) {
      return res.status(400).json({ message: 'Invalid employee ID' });
    }

    if (!validPayrollPeriod(month, year)) {
      return res.status(400).json({ message: 'A valid month and year are required' });
    }
    if (
      ['fullDays', 'halfDays', 'paidLeaves', 'unpaidDays'].some((field) => req.body[field] != null)
    )
      return res
        .status(400)
        .json({
          message:
            'Correct attendance and leave in their source records; payroll day counts cannot be overridden.',
        });

    if (!hasPayrollMonthStarted(month, year)) {
      return res
        .status(400)
        .json({ message: 'Payroll cannot be processed before the selected month starts' });
    }

    if (!isPayrollMonthClosed(month, year) && req.body.confirmEarlyProcessing !== true) {
      return res.status(400).json({
        message: 'Confirm early payroll processing for the selected month',
      });
    }

    const employee = await Employee.findById(employeeId);
    if (!employee) {
      return res.status(404).json({ message: 'Employee not found' });
    }

    const existingPayroll = await Payroll.findOne({
      employee: employee._id,
      month,
      year,
    });

    if (existingPayroll?.status === 'paid') {
      return res.status(409).json({
        message: 'Payroll is locked because status is paid for the selected month',
      });
    }

    const overrides =
      req.body.recalculateFromSource === true
        ? {}
        : existingPayroll?.calculationBreakdown?.overrides || {};
    const payroll = await upsertPayroll({
      employee,
      month,
      year,
      overtimeHours: req.body.overtimeHours ?? overrides.overtimeHours,
      penalties: req.body.penalties ?? overrides.penalties,
      loanAmount: req.body.loanAmount ?? overrides.loanAmount,
      extraAmount: req.body.extraAmount ?? overrides.extraAmount,
      netPay: req.body.netPay ?? overrides.netPay,
      leaveOffsetDays: req.body.leaveOffsetDays,
      leaveOffsetTemplate: req.body.leaveOffsetTemplate,
      status: req.body.status || 'unpaid',
      processedBy: req.user?._id,
    });

    if (payroll?.status === 'paid') {
      await emailPaidPayrollPayslip({
        payroll,
        employee,
        processedBy: req.user?._id,
      });
    }

    return res.status(200).json({ message: 'Payroll processed successfully', payroll });
  } catch (error) {
    return res.status(error.statusCode || 500).json({
      message: error.statusCode ? error.message : 'Error processing payroll',
      error: error.message,
    });
  }
};

export const getPayrollMonthSetting = async (req, res) => {
  const { employeeId } = req.params;
  const month = Number(req.query.month),
    year = Number(req.query.year);
  if (!mongoose.Types.ObjectId.isValid(employeeId) || !validPayrollPeriod(month, year))
    return res.status(400).json({ message: 'Valid employee and month are required' });
  try {
    const setting = await PayrollMonthSetting.findOne({ employee: employeeId, month, year }).lean();
    return res.json({ overtimeEnabled: setting?.overtimeEnabled === true });
  } catch {
    return res.status(500).json({ message: 'Unable to load overtime setting' });
  }
};

export const updatePayrollMonthSetting = async (req, res) => {
  const { employeeId } = req.params;
  const month = Number(req.body.month),
    year = Number(req.body.year);
  if (
    !mongoose.Types.ObjectId.isValid(employeeId) ||
    !validPayrollPeriod(month, year) ||
    typeof req.body.overtimeEnabled !== 'boolean'
  )
    return res
      .status(400)
      .json({ message: 'Valid employee, month and overtime switch are required' });
  try {
    const setting = await withAttendancePeriod(
      { employee: employeeId, month, year },
      () =>
        PayrollMonthSetting.findOneAndUpdate(
          { employee: employeeId, month, year },
          { employee: employeeId, month, year, overtimeEnabled: req.body.overtimeEnabled },
          { upsert: true, new: true, runValidators: true }
        ),
      { payrollWrite: true }
    );
    return res.json({ overtimeEnabled: setting.overtimeEnabled });
  } catch (error) {
    return res.status(error.statusCode || 500).json({ message: error.message });
  }
};

export const processPayrollForAll = async (req, res) => {
  try {
    const month = Number(req.body.month);
    const year = Number(req.body.year);
    const status = req.body.status || 'unpaid';

    if (!month || !year) {
      return res.status(400).json({ message: 'Month and year are required' });
    }

    if (!isPayrollMonthClosed(month, year)) {
      return res.status(400).json({
        message: 'Payroll can only be processed after the selected month has ended',
      });
    }

    const [employees, payrollSettings, attendanceSettings, payslipSettings] = await Promise.all([
      Employee.find({ employmentStatus: { $nin: ['relieved', 'deleting'] } }).lean(),
      resolvePayrollSettings(),
      AdminAttendanceSettings.findOne().lean(),
      resolvePayslipSettings(),
    ]);
    const existingPayrolls = employees.length
      ? await Payroll.find({
          employee: { $in: employees.map((employee) => employee._id) },
          month,
          year,
        })
          .select('_id employee')
          .lean()
      : [];
    const payrollByEmployee = new Map();
    existingPayrolls.forEach((payroll) => {
      const key = String(payroll.employee);
      if (!payrollByEmployee.has(key)) payrollByEmployee.set(key, payroll);
    });

    const payrolls = [];
    const skipped = [];
    for (const employee of employees) {
      const existingPayroll = payrollByEmployee.get(String(employee._id));

      if (existingPayroll) {
        skipped.push({ employee: employee._id, payrollId: existingPayroll._id });
        continue;
      }

      const payroll = await upsertPayroll({
        employee,
        month,
        year,
        status,
        payrollSettings,
        attendanceSettings,
        payslipSettings,
        processedBy: req.user?._id,
      });

      if (payroll?.status === 'paid') {
        await emailPaidPayrollPayslip({
          payroll,
          employee,
          processedBy: req.user?._id,
        });
      }
      payrolls.push(payroll);
    }

    return res.status(200).json({
      message: 'Payroll processed for all employees',
      payrolls,
      skipped,
    });
  } catch (error) {
    return res
      .status(error.statusCode || 500)
      .json({
        message: error.statusCode ? error.message : 'Error processing payroll',
        code: error.statusCode ? error.code : undefined,
      });
  }
};

export const getPayrollBreakdown = async (req, res) => {
  try {
    const draftRequest = req.method === 'POST';
    const month = Number(draftRequest ? req.body.month : req.query.month),
      year = Number(draftRequest ? req.body.year : req.query.year);
    if (!mongoose.Types.ObjectId.isValid(req.params.employeeId) || !validPayrollPeriod(month, year))
      return res
        .status(400)
        .json({ message: 'A valid employee and payroll month/year are required' });
    const employee = await Employee.findById(req.params.employeeId);
    if (!employee) return res.status(404).json({ message: 'Employee not found' });
    const saved = await Payroll.findOne({ employee: employee._id, month, year }).lean();
    let breakdown;
    const currentCalculation = draftRequest || req.query.source === 'current';
    if (!currentCalculation && saved?.calculationBreakdown?.version === 1) {
      breakdown = reconcileBreakdown(saved.calculationBreakdown, saved, 'saved');
    } else {
      const values = await computePayroll({
        employee,
        month,
        year,
        ...(draftRequest
          ? {
              overtimeHours: req.body.overtimeHours,
              penalties: req.body.penalties,
              loanAmount: req.body.loanAmount,
              extraAmount: req.body.extraAmount,
              netPay: req.body.netPay,
              leaveOffsetDays: req.body.leaveOffsetDays,
              leaveOffsetTemplate: req.body.leaveOffsetTemplate,
            }
          : {}),
        payrollSettings: await resolvePayrollSettings({ persist: false }),
        includeBreakdown: true,
      });
      breakdown =
        saved && !currentCalculation
          ? reconcileBreakdown(values.calculationBreakdown, saved, 'historical')
          : values.calculationBreakdown;
    }
    if (!currentCalculation && saved && saved.absentDays == null) {
      breakdown = classifyLegacyPayrollBreakdown(breakdown, saved);
    }
    return res.status(200).json({
      employee: {
        _id: employee._id,
        name: employee.name,
        employeeCode: employee.employeeCode,
        email: employee.email,
        department: employee.department,
        role: employee.role,
        designation: employee.designation,
      },
      payrollId: saved?._id || null,
      breakdown: withPayrollAdjustment(breakdown, saved && !currentCalculation ? saved : null),
    });
  } catch (error) {
    return res
      .status(error.statusCode || 500)
      .json({
        message: error.statusCode ? error.message : 'Unable to load payroll breakdown',
        error: error.message,
      });
  }
};

const getPeriodPayrollRows = async (query) => {
  const startMonth = Number(query.month || query.startMonth),
    startYear = Number(query.year || query.startYear);
  const endMonth = Number(query.month || query.endMonth),
    endYear = Number(query.year || query.endYear);
  const first = toMonthIndex(startYear, startMonth),
    last = toMonthIndex(endYear, endMonth);
  if (
    !validPayrollPeriod(startMonth, startYear) ||
    !validPayrollPeriod(endMonth, endYear) ||
    first > last ||
    last - first >= 120
  )
    return null;
  const employeeQuery = { employmentStatus: { $nin: ['relieved', 'deleting'] } };
  if (query.employeeIds)
    employeeQuery._id = {
      $in: String(query.employeeIds)
        .split(',')
        .filter((id) => mongoose.Types.ObjectId.isValid(id)),
    };
  const employees = await Employee.find(employeeQuery)
    .select('_id name employeeCode email department role designation joinedDate')
    .lean();
  const months = [];
  for (let index = first; index <= last; index++)
    months.push({ month: (index % 12) + 1, year: Math.floor(index / 12) });
  const saved = await Payroll.find({
    employee: { $in: employees.map((employee) => employee._id) },
    $or: months,
  }).lean();
  const byKey = new Map(
    saved.map((row) => [String(row.employee) + '_' + row.year + '_' + row.month, row])
  );
  const settings = await resolvePayrollSettings({ persist: false });
  let attendanceSettings;
  let attendanceSettingsLoaded = false;
  const rows = [];
  // Bound concurrent computation by month; do not launch the entire range at once.
  for (const period of months) {
    for (const employee of employees) {
      const row = byKey.get(String(employee._id) + '_' + period.year + '_' + period.month);
      if (row) rows.push({ ...row, employee });
      else if (
        hasPayrollMonthStarted(period.month, period.year) &&
        (!employee.joinedDate ||
          new Date(employee.joinedDate) <= getMonthRange(period.month, period.year).end)
      ) {
        if (!attendanceSettingsLoaded) {
          attendanceSettings = await AdminAttendanceSettings.findOne().lean();
          attendanceSettingsLoaded = true;
        }
        const values = await computePayroll({
          employee,
          ...period,
          payrollSettings: settings,
          attendanceSettings,
        });
        rows.push({
          ...values,
          employee,
          ...period,
          status: 'unpaid',
          isPreview: true,
          computedLoanAmount: values.loanAmount,
          computedNetPay: values.totalSalary,
        });
      }
    }
  }
  return rows
    .filter((row) => !query.status || row.status === query.status)
    .sort(
      (a, b) =>
        b.year - a.year || b.month - a.month || a.employee.name.localeCompare(b.employee.name)
    );
};

export const getPayrolls = async (req, res) => {
  try {
    if (req.query.includePreview === 'true') {
      const rows = await getPeriodPayrollRows(req.query);
      if (!rows)
        return res.status(400).json({ message: 'Select a valid month range of up to 120 months' });
      const all = req.query.all === 'true' || req.query.limit === 'all';
      const page = Math.max(1, Number(req.query.page) || 1),
        limit = Math.max(1, Number(req.query.limit) || 10);
      return res.status(200).json({
        message: 'Payroll period fetched',
        payrolls: all ? rows : rows.slice((page - 1) * limit, page * limit),
        pagination: all
          ? null
          : {
              currentPage: page,
              totalPages: Math.ceil(rows.length / limit),
              totalPayrolls: rows.length,
              limit,
            },
      });
    }

    const {
      month,
      year,
      startMonth,
      startYear,
      endMonth,
      endYear,
      status,
      page,
      limit,
      all,
      employeeIds,
    } = req.query;
    const activeIds = await Employee.find({
      employmentStatus: { $nin: ['relieved', 'deleting'] },
    }).distinct('_id');
    const query = { employee: { $in: activeIds } };
    if (status) query.status = status;

    if (employeeIds) {
      const ids = employeeIds.split(',').filter(Boolean);
      query.employee = {
        $in: ids.filter((id) => activeIds.some((activeId) => String(activeId) === id)),
      };
    }

    if (month && year) {
      query.month = Number(month);
      query.year = Number(year);
    } else if (startMonth && startYear && endMonth && endYear) {
      const sY = Number(startYear);
      const sM = Number(startMonth);
      const eY = Number(endYear);
      const eM = Number(endMonth);

      if (sY === eY) {
        query.year = sY;
        query.month = { $gte: sM, $lte: eM };
      } else {
        query.$or = [
          { year: { $gt: sY, $lt: eY } },
          { year: sY, month: { $gte: sM } },
          { year: eY, month: { $lte: eM } },
        ];
      }
    }

    const isExport = all === 'true' || limit === 'all';

    let dbQuery = Payroll.find(query)
      .populate('employee', 'name email employeeCode department role designation')
      .sort({ year: -1, month: -1, createdAt: -1 });

    let total = 0;
    let payrolls = [];

    if (isExport) {
      payrolls = await dbQuery;
      total = payrolls.length;
    } else {
      const pageNum = Number(page || 1);
      const limitNum = Number(limit || 10);
      const skipNum = (pageNum - 1) * limitNum;

      [payrolls, total] = await Promise.all([
        dbQuery.skip(skipNum).limit(limitNum),
        Payroll.countDocuments(query),
      ]);
    }

    return res.status(200).json({
      message: 'Payrolls fetched successfully',
      payrolls,
      pagination: isExport
        ? null
        : {
            currentPage: Number(page || 1),
            totalPages: Math.ceil(total / Number(limit || 10)),
            totalPayrolls: total,
            limit: Number(limit || 10),
          },
    });
  } catch (error) {
    return res.status(500).json({ message: 'Error fetching payrolls', error: error.message });
  }
};

export const getPayrollPreview = async (req, res) => {
  try {
    const { month, year } = req.query;
    if (!validPayrollPeriod(Number(month), Number(year)))
      return res.status(400).json({ message: 'A valid payroll month and year are required' });
    const employeeQuery = { employmentStatus: { $nin: ['relieved', 'deleting'] } };
    if (req.query.employeeId) {
      if (!mongoose.Types.ObjectId.isValid(req.query.employeeId))
        return res.status(400).json({ message: 'Invalid employee ID' });
      employeeQuery._id = req.query.employeeId;
    }
    const [employees, payrollSettings, attendanceSettings] = await Promise.all([
      Employee.find(employeeQuery).lean(),
      resolvePayrollSettings({ persist: false }),
      AdminAttendanceSettings.findOne().lean(),
    ]);

    const previewPayrolls = await mapWithConcurrency(
      employees,
      PAYROLL_PREVIEW_CONCURRENCY,
      async (employee) => {
        const payrollValues = await computePayroll({
          employee,
          month: Number(month),
          year: Number(year),
          overtimeHours: undefined,
          penalties: undefined,
          loanAmount: undefined,
          extraAmount: undefined,
          payrollSettings,
          attendanceSettings,
        });

        return {
          ...payrollValues,
          employee: employee._id,
          employeeName: employee.name,
          employeeEmail: employee.email,
          month: Number(month),
          year: Number(year),
          status: 'unpaid',
          computedLoanAmount: payrollValues.loanAmount,
          computedNetPay: payrollValues.totalSalary,
          isPreview: true,
        };
      }
    );

    return res.status(200).json({
      message: 'Payroll preview fetched successfully',
      payrolls: previewPayrolls,
    });
  } catch (error) {
    return res
      .status(500)
      .json({ message: 'Error fetching payroll preview', error: error.message });
  }
};

export const getPayrollByEmployee = async (req, res) => {
  try {
    const { employeeId } = req.params;
    const { month, year } = req.query;

    if (req.user.role === 'employee' && req.user._id !== employeeId) {
      return res.status(403).json({ message: 'You can only access your own payroll records' });
    }

    const query = { employee: employeeId };
    if (month) query.month = Number(month);
    if (year) query.year = Number(year);

    const payrolls = await Payroll.find(query)
      .populate('employee', 'name email jobRole')
      .sort({ year: -1, month: -1, createdAt: -1 });

    return res.status(200).json({ message: 'Payroll records fetched successfully', payrolls });
  } catch (error) {
    return res
      .status(500)
      .json({ message: 'Error fetching payroll records', error: error.message });
  }
};

export const getPayrollHistory = async (req, res) => {
  try {
    const { payrollId, employeeId } = req.query;
    const query = {};

    if (payrollId) query.payroll = payrollId;

    if (employeeId) {
      const payrolls = await Payroll.find({ employee: employeeId }).select('_id');
      query.payroll = { $in: payrolls.map((payroll) => payroll._id) };
    }

    const history = await PayrollHistory.find(query)
      .populate('payroll', 'employeeName month year totalSalary status')
      .sort({ processedDate: -1, createdAt: -1 });

    return res.status(200).json({ message: 'Payroll history fetched successfully', history });
  } catch (error) {
    return res
      .status(500)
      .json({ message: 'Error fetching payroll history', error: error.message });
  }
};

export const getPayrollPayslipHtml = async (req, res) => {
  try {
    const { payrollId } = req.params;

    if (!mongoose.Types.ObjectId.isValid(payrollId)) {
      return res.status(400).json({ message: 'Invalid payroll ID' });
    }

    const payroll = await Payroll.findById(payrollId);
    if (!payroll || !payroll.salaryRecord) {
      return res.status(404).json({ message: 'Payroll record not found' });
    }

    const salary = await Salary.findById(payroll.salaryRecord);
    if (!salary) {
      return res.status(404).json({ message: 'Salary record not found' });
    }

    const employee = await Employee.findById(payroll.employee);
    if (!employee) {
      return res.status(404).json({ message: 'Employee not found' });
    }

    const settings = await resolvePayslipSettings();
    const template = pickTemplate(settings);

    salary.payslipStatus = 'generated';
    salary.generatedAt = new Date();
    salary.generatedBy = req.user?._id;
    await salary.save();

    const payslipHtml = generatePayslipHtml({
      salary,
      employee,
      settings: mergePayslipSettings(salary.payslipSnapshot, settings),
      template,
      payroll,
      format: req.query.format === 'full' ? 'full' : 'compact',
    });

    return res.status(200).json({ message: 'Payslip generated successfully', payslipHtml });
  } catch (error) {
    return res.status(500).json({ message: 'Error generating payslip', error: error.message });
  }
};

export const previewPayrollPayslipHtml = async (req, res) => {
  try {
    const { employeeId } = req.params;
    const month = Number(req.body.month);
    const year = Number(req.body.year);
    if (
      !mongoose.Types.ObjectId.isValid(employeeId) ||
      !Number.isInteger(month) ||
      month < 1 ||
      month > 12 ||
      !Number.isInteger(year)
    ) {
      return res.status(400).json({ message: 'Valid employee, month, and year are required' });
    }
    if (!hasPayrollMonthStarted(month, year)) {
      return res
        .status(400)
        .json({ message: 'Payslip cannot be previewed before the selected month starts' });
    }
    if (req.body.confirmPreview !== true) {
      return res.status(400).json({ message: 'Confirm unprocessed payslip preview' });
    }
    if (
      ['fullDays', 'halfDays', 'paidLeaves', 'unpaidDays'].some((field) => req.body[field] != null)
    )
      return res
        .status(400)
        .json({
          message:
            'Correct attendance and leave in their source records; payroll day counts cannot be overridden.',
        });

    const employee = await Employee.findById(employeeId);
    if (!employee) return res.status(404).json({ message: 'Employee not found' });
    const existingPayroll = await Payroll.findOne({ employee: employeeId, month, year });
    const currentCalculation = req.body.recalculateFromSource === true;
    if (existingPayroll && (!currentCalculation || existingPayroll.status === 'paid')) {
      const salary = existingPayroll.salaryRecord
        ? await Salary.findById(existingPayroll.salaryRecord).lean()
        : null;
      const settings = await resolvePayslipSettings({ persist: false });
      const branding = { ...toPlainObject(settings), ...toPlainObject(salary?.payslipSnapshot) };
      const amounts = calculatePayrollAmounts(existingPayroll);
      const savedSalary = {
        ...(salary || {}),
        employeeName: existingPayroll.employeeName || employee.name,
        salaryMonth: month,
        salaryYear: year,
        totalSalary: existingPayroll.totalSalary,
        payrollBreakdown: {
          workedDaysPay: amounts.workedDaysPay,
          paidLeavePay: amounts.paidLeavePay,
          overtimePay: existingPayroll.overtimeAmount,
          extraPay: existingPayroll.extraAmount,
          leaveEncashmentPay: existingPayroll.leaveEncashmentAmount,
          penalties: existingPayroll.penalties,
          loanAmount: existingPayroll.loanAmount,
          professionalTax: existingPayroll.professionalTax,
          netPayAdjustment: existingPayroll.totalSalary - amounts.netPay,
        },
      };
      const payslipHtml = generatePayslipHtml({
        salary: savedSalary,
        employee,
        settings: branding,
        template: pickTemplate(settings),
        payroll: existingPayroll,
        format: req.body.format === 'full' ? 'full' : 'compact',
        isPreview: true,
        previewSource: 'saved',
      });
      return res.status(200).json({ message: 'Saved payroll preview generated', payslipHtml });
    }

    const payrollValues = await computePayroll({
      employee,
      month,
      year,
      overtimeHours: req.body.overtimeHours,
      penalties: req.body.penalties,
      loanAmount: req.body.loanAmount,
      extraAmount: req.body.extraAmount,
      netPay: req.body.netPay,
      leaveOffsetDays: req.body.leaveOffsetDays,
      leaveOffsetTemplate: req.body.leaveOffsetTemplate,
      payrollSettings: await resolvePayrollSettings({ persist: false }),
    });
    const settings = await resolvePayslipSettings({ persist: false });
    const amounts = calculatePayrollAmounts(payrollValues);
    const salary = {
      employeeName: employee.name,
      salaryMonth: month,
      salaryYear: year,
      totalSalary: payrollValues.totalSalary,
      payrollBreakdown: {
        workedDaysPay: amounts.workedDaysPay,
        paidLeavePay: amounts.paidLeavePay,
        overtimePay: payrollValues.overtimeAmount,
        extraPay: payrollValues.extraAmount,
        leaveEncashmentPay: payrollValues.leaveEncashmentAmount,
        penalties: payrollValues.penalties,
        loanAmount: payrollValues.loanAmount,
        professionalTax: payrollValues.professionalTax,
        netPayAdjustment: payrollValues.totalSalary - amounts.netPay,
      },
    };
    const payslipHtml = generatePayslipHtml({
      salary,
      employee,
      settings,
      template: pickTemplate(settings),
      payroll: { ...payrollValues, month, year, status: 'unpaid' },
      format: req.body.format === 'full' ? 'full' : 'compact',
      isPreview: true,
    });
    return res.status(200).json({ message: 'Payslip preview generated', payslipHtml });
  } catch (error) {
    return res
      .status(error.statusCode || 500)
      .json({ message: 'Error generating payslip preview', error: error.message });
  }
};
