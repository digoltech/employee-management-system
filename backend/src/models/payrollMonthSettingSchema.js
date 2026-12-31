import mongoose from 'mongoose';

const schema = new mongoose.Schema(
  {
    employee: { type: mongoose.Schema.Types.ObjectId, ref: 'Employee', required: true },
    month: { type: Number, required: true, min: 1, max: 12 },
    year: { type: Number, required: true },
    overtimeEnabled: { type: Boolean, default: false },
  },
  { timestamps: true }
);

schema.index({ employee: 1, year: 1, month: 1 }, { unique: true });
export default mongoose.model('PayrollMonthSetting', schema);
