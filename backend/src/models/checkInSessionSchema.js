import mongoose from 'mongoose';

const checkInSessionSchema = new mongoose.Schema({
  employee: { type: mongoose.Schema.Types.ObjectId, required: true, index: true },
  handoff: { type: mongoose.Schema.Types.ObjectId },
  handoffTokenHash: { type: String, select: false },
  issuedAt: { type: Date, required: true },
  expiresAt: { type: Date, required: true, expires: 86400 },
  state: { type: String, enum: ['issued', 'processing', 'consumed'], default: 'issued' },
});

export default mongoose.model('CheckInSession', checkInSessionSchema);
