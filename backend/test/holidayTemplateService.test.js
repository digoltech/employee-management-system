import { afterAll, beforeAll, expect, test } from 'bun:test';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import HolidayTemplate from '../src/models/holidayTemplateSchema.js';
import TemplateAssignment from '../src/models/templateAssignmentSchema.js';
import { listTemplates } from '../src/services/holidayTemplateService.js';

let database;

beforeAll(async () => {
  database = await MongoMemoryServer.create();
  await mongoose.connect(database.getUri());
});

afterAll(async () => {
  await mongoose.disconnect();
  if (database) await database.stop();
});

test('lists assignment counts in one aggregate and returns zero for unassigned templates', async () => {
  const [assigned, unassigned] = await HolidayTemplate.create([
    { name: 'Assigned', year: 2026, type: 'fixed' },
    { name: 'Unassigned', year: 2026, type: 'floating' },
  ]);
  await TemplateAssignment.create([
    { template: assigned._id, employee: new mongoose.Types.ObjectId() },
    { template: assigned._id, employee: new mongoose.Types.ObjectId() },
  ]);

  const templates = await listTemplates({ year: 2026 });

  expect(templates).toHaveLength(2);
  expect(templates.find(({ _id }) => String(_id) === String(assigned._id)).assignmentCount).toBe(2);
  expect(templates.find(({ _id }) => String(_id) === String(unassigned._id)).assignmentCount).toBe(
    0
  );
  expect(await listTemplates({ type: 'floating' })).toHaveLength(1);
});
