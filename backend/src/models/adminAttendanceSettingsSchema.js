import mongoose from 'mongoose';

const AdminAttendanceSettingsSchema = new mongoose.Schema(
  {
    lateByMinutes: {
      type: Number,
      required: true,
      default: 15, // Default value, admin can change it
    },
    totalWorkingHours: {
      type: Number,
      required: true,
      default: 420, // Default required working minutes in a day
    },
    fullDayHours: {
      type: Number,
      required: true,
      default: 420, // Full-day payroll credit starts at 7 worked hours
    },
    halfDayHours: {
      type: Number,
      required: true,
      default: 240, // If employee works >= this many minutes but < fullDayHours, it's a half-day (4 hours)
    },
    minAbsentHours: {
      type: Number,
      required: true,
      default: 240, // Under 4 worked hours is absent
    },
    maxLateCheckIns: {
      type: Number,
      required: true,
      default: 5, // If employee is late more than this times, it's a half-day
    },
    breakStartTime: { type: String, required: true, default: '13:00' },
    breakEndTime: { type: String, required: true, default: '14:00' },
  },
  { timestamps: true }
);

const AdminAttendanceSettings = mongoose.model(
  'AdminAttendanceSettings',
  AdminAttendanceSettingsSchema
);

export default AdminAttendanceSettings;
