import mongoose from 'mongoose';

const schema = new mongoose.Schema(
  {
    employee: { type: mongoose.Schema.Types.ObjectId, ref: 'Employee', required: true },
    template: { type: mongoose.Schema.Types.ObjectId, ref: 'LeaveTemplate', required: true },
    payroll: { type: mongoose.Schema.Types.ObjectId, ref: 'Payroll', required: true },
    month: { type: Number, required: true },
    year: { type: Number, required: true },
    days: { type: Number, required: true, min: 0 },
    amount: { type: Number, required: true, min: 0 },
    usedAt: { type: Date, required: true },
  },
  { timestamps: true }
);

schema.index({ employee: 1, year: 1, month: 1 }, { unique: true });
schema.index({ employee: 1, template: 1, usedAt: 1 });
export default mongoose.model('PayrollLeaveUse', schema);
