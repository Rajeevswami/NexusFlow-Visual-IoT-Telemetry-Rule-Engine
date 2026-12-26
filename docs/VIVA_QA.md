# Viva / interview Q&A

Honest answers, written the way they would be said out loud. Where something is unverified, the
answer says so — that is the point of the exercise.

### 1. What problem does NexusFlow solve?
Factory telemetry arrives continuously, but writing a rule (“if the 5-reading average temperature
of turbine-001 exceeds 80 °C, alert the shift lead”) normally means code, a deploy, and a
dashboard nobody can trace back to the rule. NexusFlow lets a non-programmer draw that rule as a
graph in the browser; the server compiles the saved graph into an RxJS pipeline and evaluates it
against live readings, and the canvas shows data moving through the same graph the user drew.

### 2. Why MongoDB time-series collections instead of a normal collection?
Readings are append-only, timestamped, and always queried by device + time range. A time-series
collection buckets by time and `metaField`, so storage is smaller and range queries touch fewer
buckets. The project creates it explicitly at boot with `timeField: "timestamp"`,
`metaField: "metadata"`, `granularity: "seconds"`, and refuses to run if an existing `telemetry`
collection has a different shape.

### 3. Why RxJS instead of writing your own rule engine?
The pipeline shape the product needs *is* a reactive stream: filter by device, buffer N samples,
emit only when a predicate holds, then trigger side effects. RxJS gives buffer/window operators,
per-node error isolation (`catchError`) and deterministic teardown (`unsubscribe`) for free. The
compiler therefore contains almost no operator logic of its own — it wires a registry.

### 4. Walk me through the ingestion hot path.
`POST /api/telemetry` → `ingestionLimiter` (own budget) → optional `x-api-key` check → zod
validation (single reading, or an array capped at 1000) → `Telemetry.insertMany(docs, { ordered:
false, lean: true })` → `202 { accepted }` → `setImmediate(() => telemetryBus.ingest(inserted))`.
The response never waits for rule evaluation. If MongoDB partially fails, the durable documents are
recovered from the bulk-write error and still published, so rules do not miss data that was saved.

### 5. Why 202 instead of 201 or 200?
The contract is “accepted for ingestion”, not “fully processed”. Rules, alerts and deliveries happen
after the response. 202 states exactly that and avoids implying the whole pipeline finished.

### 6. How does a reading reach the right graph in O(1)?
`ruleExecutor` keeps a `Map` keyed by `deviceId:sensorType`; each key holds the set of pipeline
nodes interested in it. On a reading it looks up one key and pushes into those subjects. There is no
scan across graphs or nodes.

### 7. How does the compiler decide a graph is valid?
`graphValidator` checks shape (nodes/edges arrays, unique ids), that every edge references existing
nodes, types that the registry knows, `isValidConnection`-level rules (no self-loop, no cycle via
topological sort, category flow sensor → transform → condition → action), at least one source and
one action, and per-node config (e.g. `windowSize >= 1`, threshold operator in a fixed set).

### 8. What happens if two graphs run the same rule?
They are independent pipelines. Alert de-duplication is per graph/node, not global. A global dedupe
would need a shared key (device + rule identity) and is listed as future work.

### 9. Where are cooldowns enforced?
At the action node, in the compiler/action layer (`cooldownSeconds`), not in the UI. A 10-second
cooldown means a burst of 50 over-threshold readings produces one SMS. The UI default exists, but
the server is authoritative.

### 10. What stops a runaway webhook loop?
Four layers: node cooldown, a per-graph sliding-window rate limit (default 30/min), a bounded queue
(`OUTBOUND_QUEUE_LIMIT`, default 1000, rejects when full rather than growing without bound) and
bounded concurrency (4). Rejections are recorded, not swallowed.

### 11. How do you prevent SSRF?
`urlSafety` allows only `http`/`https`, resolves every DNS answer and rejects loopback, private,
link-local and other non-public ranges (an IPv6 answer is checked too), pins the validated address
for the connection, and forbids redirects. `ALLOW_PRIVATE_WEBHOOKS=true` exists only for the local
demo and is documented as unsafe for anything internet-facing.

### 12. How are secrets kept out of logs?
Phone numbers, emails and URLs are masked (`maskPhone`, `maskEmail`, `safeUrl`), sensitive headers
are replaced with `[REDACTED]`, and axios errors are reduced to a code (`safeError`) because they
embed the full URL and config. Delivery logs store a request snapshot for retry — that snapshot is
never returned by the API.

### 13. How is NoSQL injection prevented?
No request object reaches a Mongo filter. Every route validates with a zod schema (`.strict()` where
the shape is fixed) and controllers build filters field by field, e.g.
`filter['metadata.deviceId'] = deviceId`. ObjectId params are regex-validated. There is no
`Model.find(req.query)` anywhere.

### 14. What was the hardest bug?
Graph lifecycle. Deleting or editing a graph that was currently active used to leave the RxJS
pipeline running: telemetry kept being routed to a graph that no longer existed and alerts kept
firing. The fix was to make the controller own deactivation (`activeGraphManager.deactivate` +
`graph_status` broadcast on update/delete) and add regression tests. The general lesson: the
runtime map and the persisted document are two sources of truth.

### 15. Which parts are not crash-safe?
Activation intent. `isActive` is written and the pipeline is installed in sequence, so a crash
between the two can leave them disagreeing; boot re-hydration trusts the document. That is stated
in `docs/KNOWN_ISSUES.md` rather than papered over.

### 16. How does the client avoid re-rendering the whole canvas on every message?
Three mechanisms: telemetry frames are throttled server-side per device; the chart buffers and
flushes ~every 200 ms; and glow state lives in a small external store (`activityStore`) with
per-node/per-edge listener sets, so only the node or edge that changed re-renders. Glow decays after
600 ms on an 80 ms sweep timer that stops itself when nothing is active.

### 17. What did your tests actually cover, and what did they not?
Covered and green: 92 unit tests (validator, operators, compiler, executor, queue, cooldowns,
re-hydration, webhook retry/backoff, template rendering, time-series bootstrap) plus 15
HTTP/WebSocket/security tests and 4 client smoke tests. Not covered here: the 5 database-gated
integration/E2E tests, Docker, and anything requiring a browser. Those skip with an explicit reason
instead of pretending to pass.

### 18. Your audit found critical vulnerabilities — how did that happen?
`mongoose@8` pinned `mongodb@6`, which received three advisories after this project's lockfile was
written, and `ws@8.22.2` had a pong-flood DoS. `npm audit` surfaced them during this phase. I moved
to `mongoose@9.13.6` (driver 7.9.1), `ws@8.23.4` and `axios@1.23.0`, then repaired the one real
breakage from the major upgrade (`new: true` → `returnDocument: 'after'`), and re-ran everything:
0 advisories, 92 + 15 tests still green.

### 19. Why is coverage only ~47 % lines?
Because the v8 coverage run only instruments the Vitest (pure-logic) suites. Controllers, routes and
the WebSocket layer are covered by `node --test` HTTP suites that run outside that instrumentation
run. Quoting 47 % as “the project's coverage” without that context would be misleading, so the
report states both. A combined number needs a database and is marked `[PASTE REAL VALUE]`.

### 20. How would this scale to 10,000 devices?
Ingestion scales first: it is a single bulk write plus an O(1) dispatch, and it is already batched.
The bottlenecks are the in-process bus, the in-process outbound queue and single-instance rule
ownership. The documented path is Redis Streams/Kafka partitioned by device or graph, a durable
worker queue with idempotency keys and dead-lettering, and coordination for activation and rate
limits. Time-series storage scales with proper retention and sharding.

### 21. Why not evaluate rules in the browser?
Trust and durability. Rules must fire when no browser is open, alerts must be auditable, and the
graph must be validated server-side before it can send an SMS. The client is a control surface, not
the engine.

### 22. How does a saved graph reload identically?
Serialization is deliberately minimal: `{nodes:[{id,type,data,position}], edges:[{id,source,target}]}`.
Node config lives in `data.config`, so a round trip is loss-free; the server validates the same shape
it stores. The gate step `npm run gate1` compares a save→reload round trip field by field.

### 23. What happens to WebSocket subscribers when ingestion stops?
The heartbeat (30 s, `unref()`'d) terminates dead sockets; channel subscriptions die with the socket;
per-device broadcast flushers are cleared when the server closes. Clients reconnect with exponential
backoff and re-subscribe from the `useChannel` hook's cleanup/effect pair.

### 24. How do you know a webhook actually succeeded?
Every send creates a `DeliveryLog` with `status: pending|success|failed`, `attempts`,
`responseCode`, masked target and an error code. Network errors and 5xx retry with exponential
backoff (250 ms, 500 ms → three attempts); 4xx does not retry. Failed records can be retried
manually through `POST /api/deliveries/:id/retry`, which claims the record atomically.

### 25. What would you do with two more weeks?
Close the verification gates first (Mongo-backed suites, Docker build, browser run-through), then
authentication/tenancy, then durable delivery (Redis/BullMQ) with idempotency, then metrics
(Prometheus) and alerting on the engine itself. Only after that would I touch new node types.

### 26. What is the single most important limitation to state in a demo?
That the demo configuration is intentionally insecure: no authentication, private webhook targets
enabled, mock SMS/email. It is a single-machine showcase, not a production deployment.

### 27. Which claim in your README is weakest?
Any performance claim. Throughput, latency and storage numbers are `[PASTE REAL VALUE]` because
there is no MongoDB or Docker in the environment where this branch was prepared. I would rather
show a blank than a fabricated benchmark.

### 28. What did you learn?
That two sources of truth (runtime engine state and persisted graph state) is where lifecycle bugs
live, that dependency advisories arrive *after* a lockfile is written and must be re-audited, and
that “verified” has to mean “a command produced this output” — otherwise the report is fiction.
