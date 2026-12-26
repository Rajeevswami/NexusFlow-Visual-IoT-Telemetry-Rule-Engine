# Portfolio / resume text

Short, copy-paste ready, and consistent with what the repository actually contains. Do not paste a
metric that is still `[PASTE REAL VALUE]` in [PERFORMANCE_REPORT.md](PERFORMANCE_REPORT.md).

## One-liner

**NexusFlow** — a visual IoT rule engine: draw Sensor → Moving Average → Threshold → SMS/Webhook in
the browser and a server-side RxJS compiler turns that graph into a live stream over MongoDB
time-series telemetry.

## Resume bullets (pick 3–5)

- Built a full-stack IoT rule engine (Node 22, Express, MongoDB time-series, RxJS 7, React 19 +
  React Flow) that compiles a drag-and-drop graph into a validated RxJS pipeline evaluated against
  live telemetry.
- Designed the ingestion hot path: zod-validated single/batch writes (up to 1000 readings),
  `insertMany` with `ordered:false`, immediate `202`, then asynchronous fan-out — with the durable
  documents recovered from partial bulk-write failures so rules never miss persisted data.
- Implemented O(1) rule dispatch (`Map<deviceId:sensorType, pipelines>`), per-node `catchError`
  isolation, idempotent recompile/deactivate, and boot-time re-hydration of active graphs.
- Built a WebSocket layer with a channel protocol (`telemetry:<device>`, `alerts`, `graph:<id>`),
  heartbeat/dead-socket reaping, per-device throttling and ≤10 Hz activity frames driving glow in
  the editor without full-canvas re-renders.
- Hardened outbound delivery: templated webhooks, 5 s timeout, exponential-backoff retries, bounded
  queue with per-graph rate limits, SSRF protection (DNS-pinned, private ranges blocked), secret
  masking and an auditable `DeliveryLog` with manual retry.
- Closed three dependency-advisory classes (MongoDB driver, `ws`, `axios`) found by `npm audit` and
  migrated the Mongoose major version without breaking the suite; 0 advisories remain.
- Testing: 92 unit tests (Vitest) + 20 HTTP/WebSocket/security tests (`node --test`) + React Flow
  smoke tests; database-gated suites skip explicitly rather than silently pass.

## Project blurb (100 words)

NexusFlow is a visual rule engine for factory telemetry. Operators compose sensors, moving
averages, thresholds and actions on a React Flow canvas; the API validates the graph and compiles it
into a live RxJS pipeline that evaluates every incoming reading, firing cooldown-limited alerts and
audited webhook/SMS/email deliveries. Telemetry is stored in MongoDB time-series collections and
streamed to dashboards over a channel-scoped WebSocket protocol, which also drives glowing wires in
the editor. The stack is Node, Express, Mongoose, RxJS, WebSocket, React, Vite and Docker.

## What to say about limits (interviewers value this)

Single-process engine by design, best-effort activation persistence, no authentication (demo
configuration only), and every performance figure is left as `[PASTE REAL VALUE]` until measured —
the repository ships an audit report that separates verified from unverified claims.
