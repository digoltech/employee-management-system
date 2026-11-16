import mongoose from 'mongoose';

const attendanceSchema = new mongoose.Schema(
  {
    employee: { type: mongoose.Schema.Types.ObjectId, ref: 'Employee', required: true },
    employeeEmail: { type: String, required: true },
    revision: { type: Number, default: 0 },
    source: { type: String, enum: ['camera', 'admin_manual', 'legacy'], default: 'legacy' },
    originalPunches: mongoose.Schema.Types.Mixed,
    date: { type: Date, required: true },
    checkInTime: { type: Date, required: true },
    checkOutTime: { type: Date },

    // Geolocation Data for Check-in & Check-out
    checkInLocation: {
      latitude: { type: Number },
      longitude: { type: Number },
      accuracy: { type: Number },
      observedAt: { type: Date },
    },
    checkInEvidence: {
      type: new mongoose.Schema(
        {
          sessionId: { type: mongoose.Schema.Types.ObjectId },
          identity: { name: String, employeeCode: String, email: String },
          storageKey: { type: String, select: false },
          capturedAt: { type: Date },
          acceptedAt: { type: Date },
          expiresAt: { type: Date },
          status: { type: String, enum: ['available', 'expired'] },
        },
        { _id: false }
      ),
      default: undefined,
    },
    checkInFollowUp: {
      type: new mongoose.Schema(
        {
          pending: Boolean,
          lateByMinutes: Number,
          predefinedTime: Date,
          lockedUntil: Date,
        },
        { _id: false }
      ),
      default: undefined,
    },
    checkOutLocation: {
      latitude: { type: Number },
      longitude: { type: Number },
    },

    // Attendance Status
    currentStatus: { type: String, default: 'Checked In' },

    // Recess Management
    recessStartTime: { type: Date },
    recessEndTime: { type: Date },
    recessStartLocation: {
      latitude: { type: Number },
      longitude: { type: Number },
    },
    recessEndLocation: {
      latitude: { type: Number },
      longitude: { type: Number },
    },
    recessSessions: [
      {
        startTime: { type: Date },
        endTime: { type: Date },
        startLocation: {
          latitude: { type: Number },
          longitude: { type: Number },
        },
        endLocation: {
          latitude: { type: Number },
          longitude: { type: Number },
        },
        duration: { type: Number, default: 0 },
      },
    ],
    totalRecessDuration: { type: Number, default: 0 }, // In minutes
    isRecess: { type: Boolean, default: false },

    // Check-in & Working Time Analysis
    lateCheckIn: { type: Boolean, default: false },
    earlyCheckOut: { type: Boolean, default: false },
    halfDay: { type: Boolean, default: false },
    totalWorkingTime: { type: Number, default: 0 }, // Store total working time in **minutes**

    // Admin payroll override for Attendance Master
    manualPayrollStatus: {
      type: String,
      enum: ['full-day', 'half-day', 'leave', 'absent'],
      default: null,
    },
    correctedViaPayroll: { type: Boolean, default: false },
    leaveId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Leave',
      default: null,
    },
    generatedForLeave: { type: Boolean, default: false },
  },
  { timestamps: true, optimisticConcurrency: true }
);

attendanceSchema.pre('save', function () {
  if (
    !this.isNew &&
    !this.isModified('revision') &&
    [
      'checkInTime',
      'checkOutTime',
      'totalRecessDuration',
      'recessSessions',
      'isRecess',
      'manualPayrollStatus',
    ].some((field) => this.isModified(field))
  )
    this.revision = Number(this.revision || 0) + 1;
});

attendanceSchema.index({ 'checkInEvidence.expiresAt': 1 });
attendanceSchema.index(
  { 'checkInFollowUp.pending': 1 },
  { partialFilterExpression: { 'checkInFollowUp.pending': true } }
);

const Attendance = mongoose.model('Attendance', attendanceSchema);
export default Attendance;
