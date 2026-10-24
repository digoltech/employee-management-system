import { readFile, writeFile } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';
import sharp from 'sharp';

const iterations = 30;
const regressionFactor = 2;
const percentile = (values, fraction) =>
  values[Math.min(values.length - 1, Math.ceil(values.length * fraction) - 1)];

function measure(name, operation) {
  const durations = [];
  let result;
  for (let index = 0; index < iterations; index += 1) {
    const started = performance.now();
    result = operation();
    durations.push(performance.now() - started);
  }
  durations.sort((left, right) => left - right);
  return {
    name,
    p50Ms: Number(percentile(durations, 0.5).toFixed(2)),
    p95Ms: Number(percentile(durations, 0.95).toFixed(2)),
    inputBytes: result.inputBytes,
    outputBytes: result.outputBytes,
  };
}

const rows = Array.from({ length: 500 }, (_, index) => ({
  employeeId: `employee-${String(index).padStart(4, '0')}`,
  employeeCode: `EMP-${String(index).padStart(4, '0')}`,
  employeeName: `Benchmark Employee ${index}`,
  email: `employee-${index}@example.test`,
  role: index % 3 ? 'employee' : 'manager',
  department: ['Operations', 'Finance', 'Engineering'][index % 3],
  designation: 'Specialist',
  lateCheckIn: index % 7 === 0,
  halfDay: index % 11 === 0,
  date: '2026-01-15',
  day: 'Thursday',
  checkInTime: '2026-01-15T04:00:00.000Z',
  checkOutTime: '2026-01-15T12:30:00.000Z',
  totalWorkingTime: 480,
  totalRecessDuration: 30,
  attendanceId: `attendance-${index}`,
  status: 'full-day',
  statusLabel: 'Full Day',
  payrollStatus: 'unpaid',
  canEdit: true,
  isHoliday: false,
  holidayName: null,
  holidaySource: null,
}));
const response = Buffer.from(JSON.stringify({ message: 'Attendance master fetched', rows }));
const compression = measure('500-row JSON gzip level 6', () => {
  const output = gzipSync(response, { level: 6 });
  return { inputBytes: response.length, outputBytes: output.length };
});

const input = await sharp({
  create: { width: 1920, height: 1080, channels: 3, background: '#7295ab' },
})
  .jpeg({ quality: 88 })
  .toBuffer();
const footer = Buffer.from(
  '<svg width="960" height="132"><rect width="100%" height="100%" fill="#111827"/></svg>'
);
const legacySelfie = async () => {
  const normalized = await sharp(input)
    .rotate()
    .resize({ width: 960, height: 1280, fit: 'inside', withoutEnlargement: true })
    .jpeg({ quality: 82 })
    .toBuffer({ resolveWithObject: true });
  const output = await sharp(normalized.data)
    .resize({ width: Math.max(normalized.info.width, 640) })
    .extend({ bottom: 132, background: '#111827' })
    .composite([{ input: footer, gravity: 'south' }])
    .jpeg({ quality: 82 })
    .toBuffer();
  return output.length;
};
const optimizedSelfie = async () => {
  const normalized = await sharp(input)
    .rotate()
    .resize({ width: 960, height: 1280, fit: 'inside', withoutEnlargement: true })
    .toColourspace('srgb')
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const output = await sharp(normalized.data, {
    raw: { width: normalized.info.width, height: normalized.info.height, channels: 3 },
  })
    .resize({ width: Math.max(normalized.info.width, 640) })
    .extend({ bottom: 132, background: '#111827' })
    .composite([{ input: footer, gravity: 'south' }])
    .jpeg({ quality: 82 })
    .toBuffer();
  return output.length;
};
const imageTimes = { legacy: [], optimized: [] };
let legacyBytes = 0;
let optimizedBytes = 0;
for (let index = 0; index < iterations; index += 1) {
  let started = performance.now();
  legacyBytes = await legacySelfie();
  imageTimes.legacy.push(performance.now() - started);
  started = performance.now();
  optimizedBytes = await optimizedSelfie();
  imageTimes.optimized.push(performance.now() - started);
}
const imageResult = (name, durations, outputBytes) => {
  durations.sort((left, right) => left - right);
  return {
    name,
    p50Ms: Number(percentile(durations, 0.5).toFixed(2)),
    p95Ms: Number(percentile(durations, 0.95).toFixed(2)),
    inputBytes: input.length,
    outputBytes,
  };
};
const results = {
  runtime: {
    node: process.versions.node,
    bun: process.versions.bun || null,
    sharp: sharp.versions.sharp,
  },
  dataset: { attendanceRows: rows.length, selfie: '1920x1080 generated JPEG', iterations },
  memory: { rssBytes: process.memoryUsage().rss, heapUsedBytes: process.memoryUsage().heapUsed },
  benchmarks: [
    compression,
    imageResult('selfie current two JPEG pipeline', imageTimes.legacy, legacyBytes),
    imageResult('selfie raw intermediate pipeline', imageTimes.optimized, optimizedBytes),
  ],
};

const baselinePath = new URL('../performance/runtime-baseline.json', import.meta.url);
const baselineMode = process.argv.includes('--record');
const checkMode = process.argv.includes('--check');
if (baselineMode) await writeFile(baselinePath, `${JSON.stringify(results, null, 2)}\n`);
if (checkMode) {
  const baseline = JSON.parse(await readFile(baselinePath, 'utf8'));
  const regressions = results.benchmarks.flatMap((benchmark) => {
    const reference = baseline.benchmarks.find((item) => item.name === benchmark.name);
    if (!reference) return [`${benchmark.name}: baseline missing`];
    return benchmark.p95Ms > reference.p95Ms * regressionFactor
      ? [`${benchmark.name}: p95 exceeds ${regressionFactor}x runtime baseline`]
      : [];
  });
  results.baselineCheck = {
    threshold: `${regressionFactor}x measured p95 baseline`,
    regressions,
  };
  if (regressions.length) process.exitCode = 1;
}
console.log(JSON.stringify(results, null, 2));
