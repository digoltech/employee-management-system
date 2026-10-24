import dotenv from 'dotenv';
import mongoose from 'mongoose';
import Attendance from '../src/models/attendanceSchema.js';
import ExtraAllowance from '../src/models/extraAllowanceSchema.js';
import LateCheckIn from '../src/models/lateCheckInSchema.js';
import Leave from '../src/models/leaveSchema.js';
import LoanAdvance from '../src/models/loanAdvanceSchema.js';
import Payroll from '../src/models/payrollSchema.js';
import Salary from '../src/models/salarySchema.js';

dotenv.config();

if (!process.env.MONGO_URL) {
  throw new Error('MONGO_URL is required to create performance indexes.');
}

const models = [Attendance, ExtraAllowance, LateCheckIn, Leave, LoanAdvance, Payroll, Salary];

try {
  await mongoose.connect(process.env.MONGO_URL, {
    serverSelectionTimeoutMS: 30000,
    socketTimeoutMS: 45000,
  });

  for (const model of models) {
    const indexes = model.schema
      .indexes()
      .filter(([, options]) => options.name?.startsWith('perf_'));
    for (const [keys, options] of indexes) {
      await model.collection.createIndex(keys, options);
      console.log(`${model.collection.collectionName}: ${options.name} ready`);
    }
  }
} finally {
  await mongoose.disconnect();
}
