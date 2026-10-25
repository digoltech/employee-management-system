import mongoose from 'mongoose';

const schema = new mongoose.Schema({
  attendance: mongoose.Schema.Types.ObjectId,
  employee: { type: mongoose.Schema.Types.ObjectId, required: true },
  date: { type: Date, required: true },
  actor: { type: mongoose.Schema.Types.ObjectId, required: true },
  actorRole: String,
  action: { type: String, required: true },
  source: { type: String, required: true },
  request: mongoose.Schema.Types.ObjectId,
  reason: { type: String, required: true },
  before: mongoose.Schema.Types.Mixed,
  after: mongoose.Schema.Types.Mixed,
  at: { type: Date, default: Date.now },
});
schema.index({ attendance: 1, at: -1 });
schema.index({ employee: 1, date: 1, at: -1 });
export default mongoose.model('AttendanceAudit', schema);
