import mongoose from 'mongoose';

const payrollSchema = new mongoose.Schema(
  {
    employee: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Employee',
      required: true,
    },
    employeeName: String,
    employeeEmail: String,
    month: {
      type: Number,
      required: true,
      min: 1,
      max: 12,
    },
    year: {
      type: Number,
      required: true,
    },
    workingDays: Number,
    fullDays: Number,
    halfDays: Number,
    paidLeaves: Number,
    unpaidDays: Number,
    absentDays: Number,
    unpaidLeaveDays: Number,
    shortDays: Number,
    pendingDays: Number,
    beforeJoiningDays: Number,
    checkoutPendingDays: Number,
    grossLatePenalty: { type: Number, default: 0 },
    leaveOffsetDays: { type: Number, default: 0 },
    leaveOffsetAmount: { type: Number, default: 0 },
    leaveOffsetTemplate: { type: mongoose.Schema.Types.ObjectId, ref: 'LeaveTemplate' },
    overtimeEnabled: { type: Boolean, default: false },
    baseSalary: Number,
    salarySource: {
      salaryId: mongoose.Schema.Types.ObjectId,
      effectiveFrom: Date,
      manualContractSalary: Boolean,
    },
    dailyWage: Number,
    overtimeHours: {
      type: Number,
      default: 0,
    },
    overtimeAmount: {
      type: Number,
      default: 0,
    },
    overtimeRate: Number,
    penalties: {
      type: Number,
      default: 0,
    },
    professionalTax: {
      type: Number,
      default: 0,
    },
    loanAmount: {
      type: Number,
      default: 0,
    },
    extraAmount: {
      type: Number,
      default: 0,
    },
    leaveEncashmentAmount: {
      type: Number,
      default: 0,
    },
    totalSalary: Number,
    status: {
      type: String,
      enum: ['unpaid', 'paid'],
      default: 'unpaid',
    },
    salaryRecord: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Salary',
    },
    processedAt: Date,
    processedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Admin',
    },
    isPreview: {
      type: Boolean,
      default: false,
    },
    computedLoanAmount: Number,
    computedNetPay: Number,
    calculationBreakdown: { type: mongoose.Schema.Types.Mixed, default: undefined },
    holidayBreakdown: {
      fixedDates: [
        {
          date: Date,
          name: String,
        },
      ],
      floatingDates: [
        {
          date: Date,
          creditId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'HolidayCredit',
          },
        },
      ],
      totalAmount: { type: Number, default: 0 },
    },
  },
  { timestamps: true }
);

// Supports employee/month lookups during payroll processing and preview reads.
payrollSchema.index({ employee: 1, year: 1, month: 1 }, { name: 'perf_payroll_employee_period' });
// Supports the admin payroll list's newest-period-first sort.
payrollSchema.index({ year: -1, month: -1, createdAt: -1 }, { name: 'perf_payroll_period_list' });

export default mongoose.model('Payroll', payrollSchema);
