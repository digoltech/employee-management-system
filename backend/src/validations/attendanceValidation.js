import { z } from 'zod';

const objectIdRegex = /^[0-9a-fA-F]{24}$/;
const nonEmptyNumber = (schema) =>
  z.preprocess((value) => (typeof value === 'string' && !value.trim() ? undefined : value), schema);

const locationSchema = z
  .object({
    latitude: nonEmptyNumber(
      z.coerce.number().min(-90, 'Latitude must be >= -90').max(90, 'Latitude must be <= 90')
    ),
    longitude: nonEmptyNumber(
      z.coerce.number().min(-180, 'Longitude must be >= -180').max(180, 'Longitude must be <= 180')
    ),
  })
  .strict();

export const attendanceCheckInSchema = locationSchema
  .extend({
    sessionId: z.string().regex(objectIdRegex, 'Invalid capture session'),
    accuracy: nonEmptyNumber(z.coerce.number().finite().min(0)),
    capturedAt: z.string().datetime(),
    locationObservedAt: z.string().datetime(),
  })
  .strict();

export const attendanceRecessSchema = locationSchema;

export const attendanceCheckOutSchema = locationSchema
  .extend({
    dailyReport: z
      .string()
      .trim()
      .max(5000, 'Daily report must be 5000 characters or less')
      .optional(),
  })
  .strict();

export const attendanceParamsSchema = z
  .object({
    attendanceId: z.string().regex(objectIdRegex, 'Invalid attendance ID'),
  })
  .strict();

export const updateAttendanceSchema = z
  .object({
    reason: z.string().trim().min(10).max(1000),
    expectedRevision: z.number().int().min(0),
    checkInTime: z.coerce.date().optional(),
    checkOutTime: z.coerce.date().optional(),
    totalRecessDuration: z.coerce.number().min(0).optional(),
  })
  .strict()
  .refine(
    (data) =>
      data.checkInTime !== undefined ||
      data.checkOutTime !== undefined ||
      data.totalRecessDuration !== undefined,
    {
      message: 'At least one field is required',
    }
  )
  .refine(
    (data) =>
      !(data.checkInTime instanceof Date && data.checkOutTime instanceof Date) ||
      data.checkOutTime >= data.checkInTime,
    {
      message: 'checkOutTime must be greater than or equal to checkInTime',
      path: ['checkOutTime'],
    }
  );
