import { randomUUID } from 'node:crypto';
import { mkdir, writeFile, unlink, readdir, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import Attendance from '../models/attendanceSchema.js';

export const PHOTO_RETENTION_MS = 90 * 24 * 60 * 60 * 1000;
export const FRESHNESS_MS = 60000;
let ready = false;
let cleanupRunning = false;

export const evidenceError = (message, status = 400) =>
  Object.assign(new Error(message), { status });
export const isEvidenceReady = () => ready;

/** Require private storage outside both the repository and web roots. */
export function storageRoot() {
  const configured = process.env.ATTENDANCE_STORAGE_DIR;
  if (!configured || !path.isAbsolute(configured)) {
    throw evidenceError('Configure an absolute ATTENDANCE_STORAGE_DIR on the API server.', 503);
  }
  const root = path.resolve(configured);
  const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
  const relative = path.relative(repo, root);
  if (
    !relative ||
    (!relative.startsWith(`..${path.sep}`) && relative !== '..' && !path.isAbsolute(relative))
  ) {
    throw evidenceError('Attendance storage must be outside the repository.', 503);
  }
  return root;
}

export function photoPath(key) {
  if (!/^[0-9a-f-]{36}\.jpg$/.test(key || '')) throw evidenceError('Invalid photo key');
  return path.join(storageRoot(), key);
}

export function validateFreshEvidence(body, session, now = new Date()) {
  for (const name of ['capturedAt', 'locationObservedAt']) {
    const time = new Date(body[name]).getTime();
    if (
      !Number.isFinite(time) ||
      time < new Date(session.issuedAt).getTime() - 2000 ||
      time > now.getTime() + 5000 ||
      now.getTime() - time > FRESHNESS_MS
    ) {
      throw evidenceError('Selfie or location is stale. Retake your selfie and refresh GPS.');
    }
  }
}

const escapeXml = (value) =>
  String(value).replace(
    /[<>&"']/g,
    (character) =>
      ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' })[character]
  );

/** Decode rather than trusting MIME headers, remove EXIF, and stamp server-accepted time. */
export async function saveStampedSelfie(buffer, employeeCode, body, acceptedAt) {
  let normalized;
  try {
    const image = sharp(buffer, { limitInputPixels: 16000000, failOn: 'warning' });
    const metadata = await image.metadata();
    if (
      metadata.format !== 'jpeg' ||
      metadata.width < 240 ||
      metadata.height < 240 ||
      metadata.pages > 1
    ) {
      throw new Error('Invalid JPEG dimensions');
    }
    normalized = await image
      .rotate()
      .resize({ width: 960, height: 1280, fit: 'inside', withoutEnlargement: true })
      .toColourspace('srgb')
      .removeAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
  } catch {
    throw evidenceError('Upload a valid camera JPEG (at least 240 × 240, at most 16 megapixels).');
  }
  const width = Math.max(normalized.info.width, 640);
  const timestamp = acceptedAt.toLocaleString('en-GB', { timeZone: 'Asia/Kolkata', hour12: false });
  const lines = [
    `Employee: ${employeeCode || 'ID pending'}`,
    `Check-in: ${timestamp} IST (UTC+05:30)`,
    `GPS: ${body.latitude.toFixed(6)}, ${body.longitude.toFixed(6)}`,
    `Location accuracy: +/- ${Math.round(body.accuracy)} m`,
  ];
  const footer = Buffer.from(
    `<svg width="${width}" height="132"><rect width="100%" height="100%" fill="#111827"/>${lines.map((line, index) => `<text x="16" y="${27 + index * 29}" fill="white" font-family="sans-serif" font-size="18">${escapeXml(line)}</text>`).join('')}</svg>`
  );
  const jpeg = await sharp(normalized.data, {
    raw: { width: normalized.info.width, height: normalized.info.height, channels: 3 },
  })
    .resize({ width })
    .extend({ bottom: 132, background: '#111827' })
    .composite([{ input: footer, gravity: 'south' }])
    .jpeg({ quality: 82 })
    .toBuffer();
  const storageKey = `${randomUUID()}.jpg`;
  await mkdir(storageRoot(), { recursive: true, mode: 0o700 });
  try {
    await writeFile(photoPath(storageKey), jpeg, { flag: 'wx', mode: 0o600 });
  } catch (error) {
    await deletePhoto(storageKey).catch(() => {});
    throw error;
  }
  return {
    storageKey,
    expiresAt: new Date(acceptedAt.getTime() + PHOTO_RETENTION_MS),
    status: 'available',
  };
}

export async function deletePhoto(key) {
  if (!key) return;
  try {
    await unlink(photoPath(key));
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
}

export function evidenceStatus(attendance, now = new Date()) {
  const evidence = attendance.checkInEvidence;
  if (!evidence?.sessionId) return 'legacy';
  if (evidence.status === 'expired' || new Date(evidence.expiresAt) <= now) return 'expired';
  return 'available';
}

/** Audit before creating the index: never repair or delete existing attendance implicitly. */
export async function initializeAttendanceEvidence() {
  ready = false;
  storageRoot();
  const duplicates = await Attendance.aggregate([
    {
      $group: {
        _id: {
          employee: '$employee',
          date: { $dateToString: { format: '%Y-%m-%d', date: '$date', timezone: 'Asia/Kolkata' } },
        },
        count: { $sum: 1 },
      },
    },
    { $match: { count: { $gt: 1 } } },
    { $limit: 20 },
  ]).option({ maxTimeMS: 30000 });
  if (duplicates.length) {
    throw new Error(
      `Attendance index migration stopped. Resolve duplicate employee/date records: ${JSON.stringify(duplicates)}`
    );
  }
  await Attendance.collection.createIndex(
    { employee: 1, date: 1 },
    { unique: true, name: 'unique_employee_attendance_date' }
  );
  await mkdir(storageRoot(), { recursive: true, mode: 0o700 });
  ready = true;
}

/** Idempotent expiry preserves all attendance metadata; failed unlinks remain retryable. */
export async function cleanupAttendancePhotos(now = new Date()) {
  if (cleanupRunning) return;
  cleanupRunning = true;
  try {
    const expired = Attendance.find({
      'checkInEvidence.expiresAt': { $lte: now },
      'checkInEvidence.storageKey': { $exists: true },
    })
      .select('+checkInEvidence.storageKey')
      .cursor();
    for await (const record of expired) {
      try {
        await deletePhoto(record.checkInEvidence.storageKey);
        await Attendance.updateOne(
          { _id: record._id },
          {
            $set: { 'checkInEvidence.status': 'expired' },
            $unset: { 'checkInEvidence.storageKey': 1 },
          }
        );
      } catch (error) {
        console.error('[attendance photos] Expiry failed', record._id, error.message);
      }
    }
    // Uploads are buffered in memory. Only final images abandoned by a crash can remain on disk.
    const root = storageRoot();
    await mkdir(root, { recursive: true, mode: 0o700 });
    for (const key of await readdir(root)) {
      if (!/^[0-9a-f-]{36}\.jpg$/.test(key)) continue;
      const details = await stat(photoPath(key)).catch(() => null);
      if (
        details &&
        now.getTime() - details.mtimeMs > 24 * 60 * 60 * 1000 &&
        !(await Attendance.exists({ 'checkInEvidence.storageKey': key }))
      )
        await deletePhoto(key);
    }
  } finally {
    cleanupRunning = false;
  }
}

export async function deleteEmployeePhotos(employeeId) {
  for await (const record of Attendance.find({
    employee: employeeId,
    'checkInEvidence.storageKey': { $exists: true },
  })
    .select('+checkInEvidence.storageKey')
    .cursor()) {
    await deletePhoto(record.checkInEvidence.storageKey);
  }
}
