import mongoose from 'mongoose';
import { readFile } from 'node:fs/promises';
import { MongoMemoryServer } from 'mongodb-memory-server';
import Attendance from '../src/models/attendanceSchema.js';
import Employee from '../src/models/employeeSchema.js';
import ExtraAllowance from '../src/models/extraAllowanceSchema.js';
import LateCheckIn from '../src/models/lateCheckInSchema.js';
import Leave from '../src/models/leaveSchema.js';
import LoanAdvance from '../src/models/loanAdvanceSchema.js';
import Payroll from '../src/models/payrollSchema.js';
import Salary from '../src/models/salarySchema.js';

const employeeCount = 120;
const daysPerEmployee = 90;
const iterations = 15;
const regressionFactor = 2;
const database = await MongoMemoryServer.create();
const models = [
  Attendance,
  Employee,
  ExtraAllowance,
  LateCheckIn,
  Leave,
  LoanAdvance,
  Payroll,
  Salary,
];
const percentile = (values, fraction) =>
  values[Math.min(values.length - 1, Math.ceil(values.length * fraction) - 1)];
const runQuery = async (name, queryFactory) => {
  const times = [];
  for (let index = 0; index < iterations; index += 1) {
    const started = performance.now();
    await queryFactory();
    times.push(performance.now() - started);
  }
  times.sort((a, b) => a - b);
  return {
    name,
    p50Ms: Number(percentile(times, 0.5).toFixed(2)),
    p95Ms: Number(percentile(times, 0.95).toFixed(2)),
  };
};
const explainQuery = async (name, collection, filter, options = {}) => {
  const explain = await collection.find(filter, options).explain('executionStats');
  const stages = [];
  const visit = (node) => {
    if (!node || typeof node !== 'object') return;
    if (node.stage) stages.push(node.stage);
    Object.values(node).forEach(visit);
  };
  visit(explain.queryPlanner.winningPlan);
  return {
    name,
    stages: [...new Set(stages)],
    keysExamined: explain.executionStats.totalKeysExamined,
    documentsExamined: explain.executionStats.totalDocsExamined,
    returned: explain.executionStats.nReturned,
  };
};

try {
  await mongoose.connect(database.getUri());
  await Promise.all(models.map((model) => model.init()));

  const employees = Array.from({ length: employeeCount }, (_, index) => ({
    _id: new mongoose.Types.ObjectId(),
    name: `Benchmark Employee ${index}`,
    employeeCode: `BENCH-${String(index).padStart(4, '0')}`,
    email: `benchmark-${index}@example.test`,
    phoneNumber: `900${String(index).padStart(7, '0')}`,
    password: 'benchmark-only',
    employmentStatus: 'active',
  }));
  await Employee.collection.insertMany(employees);

  const attendance = [];
  const salary = [];
  const payroll = [];
  const leave = [];
  const lateCheckIns = [];
  const loans = [];
  const allowances = [];
  const rangeStart = new Date('2026-01-01T00:00:00.000Z');
  const rangeEnd = new Date('2026-01-31T23:59:59.999Z');

  for (const employee of employees) {
    for (let dayIndex = 0; dayIndex < daysPerEmployee; dayIndex += 1) {
      const date = new Date(Date.UTC(2026, 0, 1 + dayIndex));
      attendance.push({
        employee: employee._id,
        employeeEmail: employee.email,
        date,
        checkInTime: date,
        totalWorkingTime: 480,
      });
      if (dayIndex % 5 === 0) {
        lateCheckIns.push({
          employee: employee._id,
          employeeEmail: employee.email,
          date,
          lateByMinutes: 10,
          predefinedCheckInTime: '09:30',
          actualCheckInTime: new Date(date.getTime() + 10 * 60000),
        });
      }
    }
    for (let revision = 0; revision < 4; revision += 1) {
      salary.push({
        employee: employee._id,
        employeeName: employee.name,
        employeeEmail: employee.email,
        baseSalary: 25000 + revision * 100,
        totalSalary: 25000 + revision * 100,
        salaryYear: 2026,
        salaryMonth: revision + 1,
        createdAt: new Date(Date.UTC(2026, revision, 1)),
      });
      payroll.push({
        employee: employee._id,
        employeeName: employee.name,
        employeeEmail: employee.email,
        month: revision + 1,
        year: 2026,
        totalSalary: 25000,
        createdAt: new Date(Date.UTC(2026, revision, 28)),
      });
    }
    for (let item = 0; item < 12; item += 1) {
      leave.push({
        employee: employee._id,
        employeeEmail: employee.email,
        reason: 'Benchmark leave',
        status: item % 2 ? 'approved' : 'pending',
        startDate: new Date(Date.UTC(2026, 0, 1 + item * 2)),
        endDate: new Date(Date.UTC(2026, 0, 2 + item * 2)),
      });
      allowances.push({
        employee: employee._id,
        amount: 100,
        status: item % 2 ? 'active' : 'cancelled',
        transactionDate: new Date(Date.UTC(2026, 0, 1 + item * 2)),
      });
      if (item < 3) {
        loans.push({
          employee: employee._id,
          type: 'loan',
          amount: 1000,
          status: item % 2 ? 'active' : 'completed',
          transactionDate: new Date(Date.UTC(2026, 0, item + 1)),
        });
      }
    }
  }

  await Promise.all([
    Attendance.collection.insertMany(attendance),
    Salary.collection.insertMany(salary),
    Payroll.collection.insertMany(payroll),
    Leave.collection.insertMany(leave),
    LateCheckIn.collection.insertMany(lateCheckIns),
    LoanAdvance.collection.insertMany(loans),
    ExtraAllowance.collection.insertMany(allowances),
  ]);
  await Attendance.collection.createIndex(
    { employee: 1, date: 1 },
    { unique: true, name: 'unique_employee_attendance_date' }
  );

  const employee = employees[0];
  const queries = await Promise.all([
    runQuery('auth employee lookup', () => Employee.findOne({ email: employee.email }).lean()),
    runQuery('attendance employee month', () =>
      Attendance.find({ employee: employee._id, date: { $gte: rangeStart, $lte: rangeEnd } }).lean()
    ),
    runQuery('attendance report range', () =>
      Attendance.find({
        employee: { $in: employees.map(({ _id }) => _id) },
        date: { $gte: rangeStart, $lte: rangeEnd },
      })
        .select('employee date currentStatus totalWorkingTime')
        .lean()
    ),
    runQuery('latest salary revision', () =>
      Salary.findOne({ employee: employee._id }).sort({ createdAt: -1 }).lean()
    ),
    runQuery('salary employee history', () =>
      Salary.find({ employee: employee._id }).sort({ createdAt: -1 }).lean()
    ),
    runQuery('payroll employee period', () =>
      Payroll.findOne({ employee: employee._id, year: 2026, month: 1 }).lean()
    ),
    runQuery('approved leave overlap', () =>
      Leave.find({
        employee: employee._id,
        status: 'approved',
        startDate: { $lte: rangeEnd },
        endDate: { $gte: rangeStart },
      }).lean()
    ),
    runQuery('late check-in count', () =>
      LateCheckIn.countDocuments({
        employee: employee._id,
        date: { $gte: rangeStart, $lte: rangeEnd },
        lateByMinutes: { $gt: 0 },
      })
    ),
    runQuery('active allowances for month', () =>
      ExtraAllowance.find({
        employee: employee._id,
        status: 'active',
        transactionDate: { $gte: rangeStart, $lte: rangeEnd },
      }).lean()
    ),
    runQuery('payroll period list', () =>
      Payroll.find({ year: 2026, month: 1 })
        .sort({ year: -1, month: -1, createdAt: -1 })
        .limit(25)
        .lean()
    ),
  ]);
  const queryPlans = await Promise.all([
    explainQuery('attendance employee month', Attendance.collection, {
      employee: employee._id,
      date: { $gte: rangeStart, $lte: rangeEnd },
    }),
    explainQuery('attendance report range', Attendance.collection, {
      employee: { $in: employees.map(({ _id }) => _id) },
      date: { $gte: rangeStart, $lte: rangeEnd },
    }),
    explainQuery(
      'latest salary revision',
      Salary.collection,
      { employee: employee._id },
      { sort: { createdAt: -1 }, limit: 1 }
    ),
    explainQuery('payroll employee period', Payroll.collection, {
      employee: employee._id,
      year: 2026,
      month: 1,
    }),
    explainQuery('approved leave overlap', Leave.collection, {
      employee: employee._id,
      status: 'approved',
      startDate: { $lte: rangeEnd },
      endDate: { $gte: rangeStart },
    }),
    explainQuery('late check-in count', LateCheckIn.collection, {
      employee: employee._id,
      date: { $gte: rangeStart, $lte: rangeEnd },
      lateByMinutes: { $gt: 0 },
    }),
    explainQuery('active allowances for month', ExtraAllowance.collection, {
      employee: employee._id,
      status: 'active',
      transactionDate: { $gte: rangeStart, $lte: rangeEnd },
    }),
    explainQuery(
      'payroll period list',
      Payroll.collection,
      { year: 2026, month: 1 },
      { sort: { year: -1, month: -1, createdAt: -1 }, limit: 25 }
    ),
  ]);
  const baseline = JSON.parse(
    await readFile(new URL('../performance/baseline.json', import.meta.url), 'utf8')
  );
  const baselineCheck = {
    threshold: `${regressionFactor}x measured baseline`,
    regressions: queries
      .map((query) => {
        const reference = baseline.queries.find((item) => item.name === query.name);
        if (!reference) return `${query.name}: baseline missing`;
        if (
          query.p50Ms > reference.p50Ms * regressionFactor ||
          query.p95Ms > reference.p95Ms * regressionFactor
        ) {
          return `${query.name}: p50/p95 exceeds baseline threshold`;
        }
        return null;
      })
      .filter(Boolean),
  };

  console.log(
    JSON.stringify(
      {
        runtime: {
          bun: process.versions.bun || 'n/a',
          mongodb: database.instanceInfo?.version || '7.x',
        },
        dataset: {
          employees: employeeCount,
          attendance: attendance.length,
          salaries: salary.length,
          payroll: payroll.length,
          leave: leave.length,
          lateCheckIns: lateCheckIns.length,
          loans: loans.length,
          allowances: allowances.length,
          iterations,
        },
        memory: process.memoryUsage(),
        queries,
        queryPlans,
        ...(process.argv.includes('--check') ? { baselineCheck } : {}),
      },
      null,
      2
    )
  );
  if (process.argv.includes('--check') && baselineCheck.regressions.length) process.exitCode = 1;
} finally {
  await mongoose.disconnect();
  await database.stop();
}
