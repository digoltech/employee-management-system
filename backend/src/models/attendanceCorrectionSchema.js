import mongoose from 'mongoose';

const schema = new mongoose.Schema(
  {
    employee: { type: mongoose.Schema.Types.ObjectId, ref: 'Employee', required: true },
    date: { type: Date, required: true },
    attendance: mongoose.Schema.Types.ObjectId,
    baseRevision: { type: Number, required: true },
    proposed: { checkInTime: Date, checkOutTime: Date },
    before: mongoose.Schema.Types.Mixed,
    conditions: { manualPayrollStatus: String, holiday: Boolean },
    reason: { type: String, required: true },
    status: {
      type: String,
      enum: ['pending', 'approved', 'rejected', 'withdrawn'],
      default: 'pending',
    },
    revision: { type: Number, default: 0 },
    reviewedBy: mongoose.Schema.Types.ObjectId,
    reviewedAt: Date,
    reviewReason: String,
  },
  { timestamps: true }
);
schema.index(
  { employee: 1, date: 1 },
  { unique: true, partialFilterExpression: { status: 'pending' } }
);
schema.index({ status: 1, createdAt: -1 });
schema.index({ employee: 1, createdAt: -1, _id: -1 });
export default mongoose.model('AttendanceCorrection', schema);
