import { afterEach, describe, expect, test } from 'bun:test';
import { get } from 'node:http';
import { gunzipSync } from 'node:zlib';
import compression from 'compression';
import express from 'express';
import { createPerformanceMetrics } from '../src/middleware/performanceMetrics.js';
import { closeEmailTransporter, getEmailTransporter } from '../src/services/sendEmail.js';

let server;

afterEach(async () => {
  if (server) await new Promise((resolve) => server.close(resolve));
  server = undefined;
});

const request = (port, route, acceptEncoding = 'gzip') =>
  new Promise((resolve, reject) => {
    const requestHandle = get(
      `http://127.0.0.1:${port}${route}`,
      { headers: { 'accept-encoding': acceptEncoding } },
      (response) => {
        const chunks = [];
        response.on('data', (chunk) => chunks.push(chunk));
        response.on('end', () =>
          resolve({
            headers: response.headers,
            body: Buffer.concat(chunks),
            status: response.statusCode,
          })
        );
      }
    );
    requestHandle.on('error', reject);
  });

describe('backend runtime middleware', () => {
  test('reuses one bounded email transporter and supports explicit shutdown', () => {
    const first = getEmailTransporter();
    expect(getEmailTransporter()).toBe(first);
    closeEmailTransporter();
    expect(getEmailTransporter()).not.toBe(first);
    closeEmailTransporter();
  });

  test('compresses sizable JSON and keeps route telemetry free of IDs and query values', async () => {
    const lines = [];
    const metrics = createPerformanceMetrics({
      enabled: true,
      reportIntervalMs: 60000,
      logger: (line) => lines.push(line),
    });
    const app = express();
    app.use(metrics);
    app.use(
      compression({
        threshold: 1024,
        filter: (req, res) =>
          Boolean(res.getHeader('Content-Type')?.toString().includes('application/json')) &&
          compression.filter(req, res),
      })
    );
    app.get('/report/:id', (_req, res) =>
      res.json({
        rows: Array.from({ length: 300 }, (_, index) => ({ index, name: `Employee ${index}` })),
      })
    );
    server = app.listen(0, '127.0.0.1');
    await new Promise((resolve) => server.once('listening', resolve));

    const response = await request(server.address().port, '/report/sensitive-id?token=private');
    expect(response.status).toBe(200);
    expect(response.headers['content-encoding']).toBe('gzip');
    const decoded = JSON.parse(gunzipSync(response.body).toString());
    expect(decoded.rows).toHaveLength(300);
    expect(response.body.length).toBeLessThan(JSON.stringify(decoded).length);

    await new Promise((resolve) => setImmediate(resolve));
    metrics.flush();
    metrics.close();
    const metricLine = lines
      .map((line) => JSON.parse(line))
      .find((entry) => entry.type === 'backend_runtime_metrics');
    expect(metricLine.routes[0].route).toContain('/report/:id');
    expect(JSON.stringify(metricLine)).not.toContain('sensitive-id');
    expect(JSON.stringify(metricLine)).not.toContain('private');
    expect(metricLine.routes[0].responseBytes).toBe(response.body.length);
  });

  test('leaves small JSON and image responses uncompressed', async () => {
    const app = express();
    app.use(
      compression({
        threshold: 1024,
        filter: (req, res) =>
          Boolean(res.getHeader('Content-Type')?.toString().includes('application/json')) &&
          compression.filter(req, res),
      })
    );
    app.get('/small', (_req, res) => res.json({ ok: true }));
    app.get('/image', (_req, res) => res.type('jpeg').send(Buffer.alloc(2048, 1)));
    server = app.listen(0, '127.0.0.1');
    await new Promise((resolve) => server.once('listening', resolve));

    const small = await request(server.address().port, '/small');
    const image = await request(server.address().port, '/image');
    expect(small.headers['content-encoding']).toBeUndefined();
    expect(image.headers['content-encoding']).toBeUndefined();
    expect(image.headers['content-type']).toContain('image/jpeg');
  });
});
