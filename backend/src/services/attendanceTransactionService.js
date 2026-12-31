import { AsyncLocalStorage } from 'node:async_hooks';
import mongoose from 'mongoose';
import Payroll from '../models/payrollSchema.js';
import AttendancePeriod from '../models/attendancePeriodSchema.js';
import AttendanceCorrection from '../models/attendanceCorrectionSchema.js';
import AttendanceAudit from '../models/attendanceAuditSchema.js';
import { toIstDate } from '../utils/timezoneUtils.js';
import { recomputePayrollForAttendanceChange } from './payrollEngine.js';

// Mongoose propagates the transaction session through every nested model operation.
mongoose.set('transactionAsyncLocalStorage', true);
const transactionContext = new AsyncLocalStorage();
let initializedDb;
export const attendanceError = (message, status = 400, code = 'INVALID_ATTENDANCE') =>
  Object.assign(new Error(message), { status, statusCode: status, code });

export async function initializeAttendanceMutations() {
  if (initializedDb === mongoose.connection.db && initializedDb) return;
  const hello = await mongoose.connection.db.admin().command({ hello: 1 });
  if (!hello.setName && hello.msg !== 'isdbgrid')
    throw attendanceError(
      'Attendance changes require MongoDB transactions. Configure a replica set or Atlas.',
      503,
      'TRANSACTIONS_REQUIRED'
    );
  await AttendancePeriod.collection.createIndex(
    { employee: 1, year: 1, month: 1 },
    { unique: true }
  );
  await AttendancePeriod.collection.createIndex({ payrollPending: 1 });
  await AttendanceCorrection.collection.createIndex(
    { employee: 1, date: 1 },
    { unique: true, partialFilterExpression: { status: 'pending' } }
  );
  await AttendanceCorrection.collection.createIndex({ status: 1, createdAt: -1 });
  await AttendanceCorrection.collection.createIndex({ employee: 1, createdAt: -1, _id: -1 });
  await AttendanceAudit.collection.createIndex({ attendance: 1, at: -1 });
  await AttendanceAudit.collection.createIndex({ employee: 1, date: 1, at: -1 });
  initializedDb = mongoose.connection.db;
}

export function periodFor(employee, date) {
  const ist = toIstDate(date);
  return { employee, month: ist.getUTCMonth() + 1, year: ist.getUTCFullYear() };
}

export async function attendanceTransaction(work) {
  await initializeAttendanceMutations();
  return mongoose.connection.transaction(work);
}

/** Both attendance changes and payroll writes acquire this document in the same transaction. */
export async function withAttendancePeriod(
  period,
  work,
  { payrollWrite = false, allowPending = false, allowPaid = false } = {}
) {
  const existing = transactionContext.getStore();
  const key = `${period.employee}/${period.year}/${period.month}`;
  if (existing) {
    if (existing !== key) throw attendanceError('Cannot nest different payroll periods.', 409);
    return work();
  }
  await initializeAttendanceMutations();
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const result = await mongoose.connection.transaction(
        (session) =>
          transactionContext.run(key, async () => {
            const guard = await AttendancePeriod.findOneAndUpdate(
              period,
              { $inc: { revision: 1 }, $setOnInsert: { payrollPending: false } },
              { upsert: true, new: true, session }
            );
            if (!allowPaid && (await Payroll.exists({ ...period, status: 'paid' })))
              throw attendanceError(
                'Payroll is paid for this month. Attendance changes are locked.',
                409,
                'PAYROLL_LOCKED'
              );
            if (payrollWrite && guard.payrollPending && !allowPending)
              throw attendanceError(
                'Attendance recalculation is pending. Retry after it completes.',
                409,
                'PAYROLL_PENDING'
              );
            return work(guard);
          }),
        {
          readPreference: 'primary',
          readConcern: { level: 'snapshot' },
          writeConcern: { w: 'majority' },
          timeoutMS: 15000,
        }
      );
      return result;
    } catch (error) {
      // Two first-time transactions may race to create the employee/month guard.
      if (error.code === 11000 && attempt < 2 && error.message?.includes('attendanceperiods'))
        continue;
      throw error;
    }
  }
}

export async function runAttendanceRecalculation(period) {
  return withAttendancePeriod(
    period,
    async () => {
      const guard = await AttendancePeriod.findOne(period);
      if (!guard?.payrollPending) return;
      await recomputePayrollForAttendanceChange({
        employeeId: period.employee,
        month: period.month,
        year: period.year,
        processedBy: guard.processedBy,
        persistSundayCompensation: true,
      });
      await AttendancePeriod.updateOne(period, {
        $set: { payrollPending: false },
        $unset: { lastError: 1 },
      });
    },
    { allowPending: true }
  );
}

const queuedRecalculations = new Set();
export function queueAttendanceRecalculation(period) {
  const task = new Promise((resolve) =>
    setImmediate(() =>
      runAttendanceRecalculation(period)
        .catch(() => {
          // The durable period flag is retried on startup and by the scheduled worker.
          console.error('[attendance recalculation] Queued for retry');
        })
        .finally(resolve)
    )
  );
  queuedRecalculations.add(task);
  task.finally(() => queuedRecalculations.delete(task));
}
export const waitForAttendanceRecalculations = () => Promise.all([...queuedRecalculations]);

let retryRunning = false;
export async function retryAttendanceRecalculations() {
  if (retryRunning) return;
  retryRunning = true;
  try {
    for await (const item of AttendancePeriod.find({ payrollPending: true }).lean().cursor()) {
      const period = { employee: item.employee, month: item.month, year: item.year };
      try {
        await runAttendanceRecalculation(period);
      } catch (error) {
        await AttendancePeriod.updateOne(period, {
          $set: { lastError: error.code || 'RECALCULATION_FAILED' },
        });
        console.error('[attendance recalculation] Retry required', String(item._id));
      }
    }
  } finally {
    retryRunning = false;
  }
}
