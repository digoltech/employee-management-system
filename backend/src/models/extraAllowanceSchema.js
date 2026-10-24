import mongoose from 'mongoose';

const extraAllowanceSchema = new mongoose.Schema(
  {
    employee: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Employee',
      required: true,
    },
    amount: {
      type: Number,
      required: true,
      min: 0,
    },
    transactionDate: {
      type: Date,
      required: true,
    },
    reference: String,
    status: {
      type: String,
      enum: ['active', 'cancelled'],
      default: 'active',
    },
    comment: String,
    breakdown: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
    approvedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Admin',
    },
    approvedAt: Date,
  },
  { timestamps: true }
);

extraAllowanceSchema.index(
  { employee: 1, status: 1, transactionDate: 1 },
  { name: 'perf_allowance_employee_status_date' }
);

export default mongoose.model('ExtraAllowance', extraAllowanceSchema);
