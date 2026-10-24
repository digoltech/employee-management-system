# Backend performance checks

Run `bun run perf:baseline` in `backend` to measure the controlled 120-employee MongoDB workload and inspect execution plans. Run `bun run perf:baseline --check` to compare query p50 and p95 timings with `baseline.json`; the local regression budget is twice the measured baseline for each query.

This harness measures database query paths against an in-memory MongoDB instance. It does not model network latency, production hardware, or full HTTP endpoint time, so use staging traffic measurements before setting production latency objectives.

## Backend runtime checks (separate from database benchmarks)

Run `bun run perf:runtime` for a no-database runtime benchmark covering gzip of a generated 500-row report and the legacy versus raw-intermediate selfie image pipelines. `bun run perf:runtime:record` refreshes `runtime-baseline.json`; `bun run perf:runtime:check` enforces a 2x p95 CPU-time regression budget against that recorded run. On this local run, the generated JSON workload compressed from 290,598 bytes to 10,289 bytes (96.5% smaller); the selfie transform p95 changed from 39 ms to 30.16 ms with identical output size (4,843 bytes). These synthetic inputs do not replace staging traffic measurements. Timings vary by CPU and runtime, so record and check on the same class of runner.

Opt-in HTTP/process telemetry is enabled with `BACKEND_PERF_METRICS=true`. It emits route-template aggregates (never query strings, IDs, request bodies, or tokens), response byte counts, mean/p95/max request duration, CPU time, RSS/heap, and event-loop delay every minute. The in-process p95 uses a bounded sample of 2,000 observations per route per interval. These are deployment measurements rather than synthetic endpoint latency budgets; capture a representative staging interval before setting service-level latency or memory objectives. Gzip is limited to JSON responses of at least 1 KB and is skipped when the client does not accept gzip.

Run `bun run db:performance-indexes` against the intended MongoDB environment to create the named, non-unique performance indexes. Review the environment and deployment window before running it; the command requires `MONGO_URL` and does not delete or modify application records.
