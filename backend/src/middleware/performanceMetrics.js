import { monitorEventLoopDelay, performance } from 'node:perf_hooks';

const DEFAULT_REPORT_INTERVAL_MS = 60000;

const chunkLength = (chunk, encoding) => {
  if (chunk === undefined || chunk === null) return 0;
  if (typeof chunk === 'string') return Buffer.byteLength(chunk, encoding);
  return chunk.byteLength ?? chunk.length ?? 0;
};

export function createPerformanceMetrics({
  enabled = process.env.BACKEND_PERF_METRICS === 'true',
  reportIntervalMs = DEFAULT_REPORT_INTERVAL_MS,
  logger = (line) => console.info(line),
} = {}) {
  if (!enabled) {
    const disabled = (_req, _res, next) => next();
    disabled.flush = () => {};
    disabled.close = () => {};
    return disabled;
  }

  const eventLoopDelay = monitorEventLoopDelay({ resolution: 20 });
  const routeStats = new Map();
  let previousCpuUsage = process.cpuUsage();
  eventLoopDelay.enable();

  const flush = () => {
    const cpuUsage = process.cpuUsage(previousCpuUsage);
    previousCpuUsage = process.cpuUsage();
    const memory = process.memoryUsage();
    const routes = [...routeStats.entries()].map(([route, stats]) => ({
      route,
      requests: stats.requests,
      meanDurationMs: Number((stats.totalDurationMs / stats.requests).toFixed(2)),
      p95DurationMs: Number(
        [...stats.durationsMs]
          .sort((left, right) => left - right)
          [
            // eslint-disable-next-line no-unexpected-multiline
            Math.ceil(stats.durationsMs.length * 0.95) - 1
          ].toFixed(2)
      ),
      maxDurationMs: Number(stats.maxDurationMs.toFixed(2)),
      meanResponseBytes: Math.round(stats.responseBytes / stats.requests),
      responseBytes: stats.responseBytes,
      statuses: stats.statuses,
    }));

    logger(
      JSON.stringify({
        type: 'backend_runtime_metrics',
        intervalMs: reportIntervalMs,
        cpuMs: Number(((cpuUsage.user + cpuUsage.system) / 1000).toFixed(2)),
        memoryBytes: { rss: memory.rss, heapUsed: memory.heapUsed },
        eventLoopDelayMs: {
          mean: Number((eventLoopDelay.mean / 1e6 || 0).toFixed(2)),
          p95: Number((eventLoopDelay.percentile(95) / 1e6 || 0).toFixed(2)),
          max: Number((eventLoopDelay.max / 1e6 || 0).toFixed(2)),
        },
        routes,
      })
    );
    routeStats.clear();
    eventLoopDelay.reset();
  };

  const timer = setInterval(flush, reportIntervalMs);
  timer.unref?.();

  const middleware = (req, res, next) => {
    const startedAt = performance.now();
    let responseBytes = 0;
    const originalWrite = res.write;
    const originalEnd = res.end;

    res.write = function writeWithMetrics(chunk, encoding, callback) {
      responseBytes += chunkLength(chunk, typeof encoding === 'string' ? encoding : undefined);
      return originalWrite.call(this, chunk, encoding, callback);
    };
    res.end = function endWithMetrics(chunk, encoding, callback) {
      responseBytes += chunkLength(chunk, typeof encoding === 'string' ? encoding : undefined);
      return originalEnd.call(this, chunk, encoding, callback);
    };

    res.once('finish', () => {
      const route = req.route ? `${req.baseUrl}${req.route.path}` || '/' : '<unmatched>';
      const key = `${req.method} ${route}`;
      const duration = performance.now() - startedAt;
      const stats = routeStats.get(key) || {
        requests: 0,
        totalDurationMs: 0,
        durationsMs: [],
        maxDurationMs: 0,
        responseBytes: 0,
        statuses: {},
      };
      stats.requests += 1;
      stats.totalDurationMs += duration;
      if (stats.durationsMs.length < 2000) stats.durationsMs.push(duration);
      stats.maxDurationMs = Math.max(stats.maxDurationMs, duration);
      stats.responseBytes += responseBytes;
      stats.statuses[res.statusCode] = (stats.statuses[res.statusCode] || 0) + 1;
      routeStats.set(key, stats);
    });

    next();
  };

  middleware.flush = flush;
  middleware.close = () => {
    clearInterval(timer);
    eventLoopDelay.disable();
  };
  return middleware;
}

export default createPerformanceMetrics;
