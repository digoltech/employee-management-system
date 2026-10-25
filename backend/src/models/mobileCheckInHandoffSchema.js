import mongoose from 'mongoose';

const schema = new mongoose.Schema({
  employee: { type: mongoose.Schema.Types.ObjectId, required: true },
  date: { type: Date, required: true },
  tokenHash: { type: String, required: true, select: false },
  expiresAt: { type: Date, required: true },
  // A submission lease prevents regeneration while the shared check-in handler is saving.
  processingUntil: Date,
});
schema.index({ employee: 1, date: 1 }, { unique: true });
schema.index({ tokenHash: 1 }, { unique: true });
schema.index({ expiresAt: 1 }, { expireAfterSeconds: 86400 });

export default mongoose.model('MobileCheckInHandoff', schema);
