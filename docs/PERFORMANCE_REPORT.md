# Performance report

**Rule for this document:** measured values appear only when they were produced by a command
in this repository on 2026-12-26 (Debian 12, Node 22.22.3, npm 10.9.8). Everything that needs
a MongoDB server, a container engine or a browser is left as `[PASTE REAL VALUE]` with the exact
command that fills it. No throughput, latency, memory or storage figure is estimated.

## 1. Measured here (real numbers)

### 1.1 Test-suite timings

| Suite | Command | Result |
|---|---|---|
| Unit (compiler, operators, executor, bootstrap) | `npm --prefix server run test:unit` | 10 files, **92 tests**, **7.64 s** |
| HTTP / WebSocket / security | `npm --prefix server test` | 20 tests, 15 passed, 5 skipped (no DB), **~17 s** |
| Client logic | `npm --prefix client run test:unit` | 1 test, **71 ms** |
| Client smoke (React Flow canvas) | `npm --prefix client run test:smoke` | 4 tests, **~2.9 s** |
| E2E checker contract (fake fixture) | `node --test scripts/e2eCheck.test.js` | 3 tests, **3.47 s** |

### 1.2 Coverage (unit suites only, `npm --prefix server run test:coverage`)

| Metric | Value |
|---|---|
| Statements | **44.30 %** (837/1889) |
| Branches | **44.31 %** (526/1187) |
| Functions | **42.36 %** (147/347) |
| Lines | **47.34 %** (730/1542) |
| Configured thresholds | lines 40 / statements 40 / functions 30 / branches 30 — **pass** |

Coverage is intentionally honest about its shape: the Vitest suites cover the compiler,
operators, registry, executor, webhook service, queue, cooldowns, re-hydration and config, while
controllers, routes and the WebSocket layer are exercised by the `node --test` HTTP suites, which
are **not** included in this v8 coverage run. Highlights from the report: `ruleExecutor.js`
88.9 % statements, `activeGraphManager.js` 82.5 %, `telemetryBus.js` 80.6 %, `outboundQueue.js`
66.0 %, `httpError.js`/`mongoErrors.js` 100 %. Combined coverage needs a MongoDB and is listed
in §2.

### 1.3 Client production build

| Asset | Size | Gzip |
|---|---|---|
| `index.html` | 0.84 kB | 0.42 kB |
| `index-*.css` | 67.17 kB | 15.23 kB |
| `react-*.js` (vendor) | 38.51 kB | 13.91 kB |
| `dagre.esm-*.js` | 48.77 kB | 17.01 kB |
| `flow-*.js` (React Flow) | 204.40 kB | 66.82 kB |
| `charts-*.js` (Recharts) | 362.01 kB | 103.76 kB |
| `index-*.js` (app) | 388.36 kB | 121.91 kB |
| Build time | **10.78 s** | — |

### 1.4 Dependency install

| Step | Result |
|---|---|
| `npm ci` (server) | 242 packages in 22 s |
| `npm ci` (client) | 278 packages in 12 s |
| `npm audit` advisories | 0 server, 0 client (after the fixes in AUDIT_REPORT §2) |

## 2. Not measurable in this environment

This sandbox has no `mongod`, no Docker and no outbound access to `fastdl.mongodb.org` (the
MongoDB download host), so the following are **unmeasured**. Each row states the command that
produces the real value on a machine with MongoDB 7 running.

| Metric | Command | Value |
|---|---|---|
| Writes/sec, p50/p95/p99, errors (30 s run) | `npm run benchmark -- --duration 30 --batch-size 100 --concurrency 16` | `[PASTE REAL VALUE]` |
| Writes/sec with a 5,000-target closed loop | `npm run benchmark -- --duration 60 --target 5000 --concurrency 32` | `[PASTE REAL VALUE]` |
| Ingestion → WebSocket alert latency (avg, p95) | `npm run rule-latency` (server running, graph active) | `[PASTE REAL VALUE]` |
| Time-series vs regular collection size, same data | `npm run storage-report` | `[PASTE REAL VALUE]` |
| RSS at start / after 5 min simulator load | `npm run simulate -- --devices 10 --interval 1000` + `ps -o rss= -p <pid>` | `[PASTE REAL VALUE]` |
| Combined coverage including DB suites | `TEST_MONGODB_URI=… npm run test:db; npm run test:coverage` | `[PASTE REAL VALUE]` |
| Boot-to-ready time (Mongo connect + re-hydration) | `time node server/src/server.js` | `[PASTE REAL VALUE]` |

### How to record a benchmark honestly

1. Start MongoDB and the API (`docker compose up --build`, or `npm run dev` + a local `mongod`).
2. Let the server settle for ~10 s; note RSS.
3. Run the benchmark with `--warmup` left at its default so JIT and connection setup are
   excluded from the measurement window.
4. Report the whole line the script prints (throughput, p50/p95/p99, error count) and the
   hardware it ran on. A closed-loop client is its own ceiling — if throughput lands below the
   target, raise `--concurrency` before blaming the server.
5. Nothing in this report may be filled from intuition. If a number was not produced by one of
   the commands above, it stays `[PASTE REAL VALUE]`.

## 3. Where the time goes (design-level, no invented numbers)

- **Hot path:** zod validation → `insertMany(..., { ordered: false, lean: true })` → HTTP 202 →
  `setImmediate` fan-out. The response never waits for rule evaluation, so ingestion latency is
  dominated by the write, not by the pipelines.
- **Routing:** `ruleExecutor` keeps a `Map` from `deviceId:sensorType` to the set of subscribed
  pipelines, so dispatch is O(1) per reading rather than a scan over active graphs.
- **Broadcast damping:** telemetry frames are throttled per device (`sampleTime`) while every
  reading is still evaluated; node/edge activity frames are throttled to ≤10 Hz per key with a
  trailing event, which bounds WebSocket traffic during spikes.
- **Client rendering:** the chart buffers readings and flushes ~every 200 ms; glow state lives in
  a small external store with per-node/per-edge subscriptions, so a 40-reading burst does not
  re-render the canvas. Measured proof of the buffering behaviour exists as a smoke test
  (“buffers live telemetry instead of re-rendering per WebSocket message”), not as a frame-rate
  number.
- **Costs that grow:** outbound deliveries are bounded by `OUTBOUND_CONCURRENCY` (4) and
  `OUTBOUND_QUEUE_LIMIT` (1000) with a per-graph sliding window (30/min); beyond that, sends are
  rejected rather than silently dropped, and the rejection is recorded.
