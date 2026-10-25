import mongoose from 'mongoose';

const schema = new mongoose.Schema(
  {
    employee: { type: mongoose.Schema.Types.ObjectId, required: true },
    month: { type: Number, required: true },
    year: { type: Number, required: true },
    revision: { type: Number, default: 0 },
    payrollPending: { type: Boolean, default: false },
    processedBy: mongoose.Schema.Types.ObjectId,
    lastError: String,
  },
  { timestamps: true }
);
schema.index({ employee: 1, year: 1, month: 1 }, { unique: true });
schema.index({ payrollPending: 1 });
export default mongoose.model('AttendancePeriod', schema);
