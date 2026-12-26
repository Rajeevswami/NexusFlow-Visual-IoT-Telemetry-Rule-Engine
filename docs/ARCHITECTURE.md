# Architecture and design decisions

NexusFlow is one HTTP/WebSocket API process plus a static single-page client, backed by one MongoDB
database whose telemetry lives in a time-series collection. This document explains the module
boundaries, the two lifecycles (ingestion and rule evaluation), the protocols, and the trade-offs
that are deliberate rather than accidental.

## 1. Component map

```text
client (React 19 + Vite)                       server (Node 22, Express, ESM)
┌──────────────────────────────┐               ┌────────────────────────────────────────────┐
│ pages/          Editor,      │  REST /api    │ routes/ + controllers/   zod-validated HTTP│
│                 Dashboard,   │ ────────────► │ middleware/  security, validate, errors     │
│                 Alerts       │               │                                             │
│ components/                  │  WS /ws       │ services/telemetryBus  (RxJS Subject)       │
│  canvas/   FlowCanvas,       │ ◄──────────── │ services/ruleExecutor  (O(1) device index)  │
│            NodePalette,      │               │ services/activeGraphManager  (graphId→pipe) │
│            AnimatedEdge      │               │ compiler/  validator → registry → streams   │
│  nodes/    8 node types      │               │ services/deliveryService + outboundQueue    │
│  dashboard/ chart, cards,    │               │ integrations/ webhook, sms, email, urlSafety│
│            feed, status      │               │ models/  Telemetry(timeseries), Graph,      │
│ ws/     WebSocketProvider,   │               │          Alert, DeliveryLog, Device         │
│         useChannel           │               │ config/  env(zod), db(bootstrap), logger    │
│ services/ api, serializer,   │               └───────────────┬────────────────────────────┘
│           autoLayout,        │                               │ Mongoose 9 / driver 7
│           activityStore      │                               ▼
└──────────────────────────────┘                     MongoDB 7 (nexusflow)
```

Client bundles are split (React, React Flow, Recharts, Dagre as separate chunks) so the editor does
not pay for the dashboard's chart library on first load.

## 2. Two lifecycles

### 2.1 Ingestion (latency-critical)

1. `POST /api/telemetry` or `/api/telemetry/batch` — the route is mounted **before** the general
   `/api` limiter so it gets its own budget (`INGEST_RATE_LIMIT`, default 6000/min/IP) rather than
   the 300/min public budget; an optional `x-api-key` is compared in constant time.
2. Zod validates/casts: timestamps become `Date`, at most 32 extra numeric measurements, batch
   capped at 1000 readings. Rejections are `400` with field paths, never a 500.
3. `Telemetry.insertMany(docs, { ordered: false, lean: true })`. Partial failures are recovered from
   the bulk-write error so the durable subset is still published (a 500 would lose data that *was*
   written).
4. `202 { accepted }` is sent. `setImmediate` then publishes to `telemetryBus`, so rule evaluation
   and WebSocket fan-out happen after the client already has its answer.
5. `ruleExecutor` looks up `Map<"deviceId:sensorType", Set<pipeline>>` and pushes into the matching
   subjects — O(1), no scan over graphs. Simultaneously the bus feeds the channel broadcaster.

### 2.2 Rule lifecycle (authoring → runtime)

1. **Author**: the editor keeps `{nodes:[{id,type,data,position}], edges:[{id,source,target}]}`.
   Node configuration lives in `data.config`; the serialized graph contains nothing else, so a
   save → reload round trip is loss-free.
2. **Validate**: `POST /api/graphs/validate` runs the *same* `graphValidator` the compiler uses
   (shape, unique ids, edge references, known types, no self-loop, cycle detection via topological
   sort, category flow, at least one source and one action, per-node config). The canvas mirrors
   this with `isValidConnection` while drawing, so the user is not surprised at activation time.
3. **Compile**: `streamCompiler` asks `nodeRegistry` for a factory per node type and chains the
   RxJS operators; the compiler itself contains no node-specific logic. Branching shares upstream
   work with `share()`; every node is wrapped in `catchError` so one bad node cannot kill siblings.
4. **Activate**: `ActiveGraphManager.compile(graphId)` disposes any existing pipeline for that graph
   *first* (activation is idempotent), stores the new pipeline and returns `{sources, dispose}`.
   `isActive` is persisted on the graph document; the manager can re-hydrate all active graphs at
   boot.
5. **Deactivate**: dispose subscriptions, remove from the map, flip the flag, broadcast
   `graph_status`. Editing or deleting an active graph deactivates it first — otherwise the engine
   would keep routing to a graph that no longer matches (a real bug found and regression-tested).

## 3. Protocols

- **REST**: JSON; errors are `{ error: { message, code, requestId, details? } }`, successes mostly
  `{ data: … }`. Every request gets a UUID echoed in `X-Request-Id` and in logs.
- **WebSocket** (`/ws`, same HTTP server): client sends `subscribe` / `unsubscribe` /
  `ping` / `telemetry`; the server emits `connected`, `subscribed`, `unsubscribed`, `ack`, `pong`,
  `error` plus channel events `telemetry`, `alert`, `delivery`, `node_activity`, `edge_activity`,
  `graph_status`. Channels: `telemetry:<deviceId>`, `alerts`, `graph:<graphId>`. Every inbound
  message is validated inside `try/catch`; a malformed frame answers `error` and never throws.
- **Throttling**: telemetry frames are rate-limited per device (every reading is still evaluated);
  `edge_activity` is throttled per edge to ~10 Hz with a trailing event so the last state is not
  lost; `node_activity` is only produced when `NODE_ACTIVITY_ENABLED` is true.
- **Liveness**: 30 s heartbeat, `unref()`'d so it cannot hold the process open; sockets that miss a
  pong are terminated; per-device flushers are cleared when the server closes.

## 4. Data model

| Collection | Kind | Notes |
|---|---|---|
| `telemetry` | **time-series** | `timeField: timestamp` (Date), `metaField: metadata {deviceId, sensorType, location}`, `granularity: seconds`, optional `expireAfterSeconds` at creation only; index `{metadata.deviceId: 1, timestamp: -1}` named `device_timestamp`. Created explicitly at boot and shape-checked; Mongoose never auto-creates it (`autoCreate: false`). |
| `graphs` | document | nodes/edges JSON, `isActive`, `version`, timestamps, optional `templateKey`. |
| `alerts` | document | graphId, nodeId, deviceId, value, message, severity, triggeredAt. |
| `deliverylogs` | document | alertId, graphId, nodeId, channel, masked target, status, attempts, responseCode, error, timestamps, request snapshot (hidden from API responses). |
| `devices` | document | deviceId (unique), name, type, location, createdAt. |
| `mockreceiverpayloads` | document | payload, receivedAt (demo only). |

Retention is deliberately creation-only: changing `TELEMETRY_RETENTION_SECONDS` after the fact logs
a warning instead of silently deleting history.

## 5. Delivery and safety

Actions create a `DeliveryLog` before queueing. A bounded in-memory queue limits parallel deliveries
(`OUTBOUND_CONCURRENCY`, default 4) and rejects when full (`OUTBOUND_QUEUE_LIMIT`, default 1000)
rather than growing without bound; a per-graph sliding-window budget (`OUTBOUND_RATE_PER_MINUTE`,
default 30) and per-node cooldown reduce bursts. Webhooks validate the scheme, resolve every DNS
answer, reject loopback/private/link-local targets, pin the validated address for the connection,
disallow redirects, time out at 5 s and retry only network/5xx failures (250 ms, 500 ms → three
attempts total). Manual retry atomically claims a failed record and replays its stored request.
Targets are masked in logs and API output; headers are redacted; axios errors are reduced to a code.

## 6. Client rendering strategy

The canvas is the expensive surface, so updates are pushed *to the smallest scope possible*:

- `activityStore` is a plain external store: per-node and per-edge listener sets, glow expiry of
  600 ms, one self-stopping 80 ms sweep while anything is active, and an alert tone that is not
  immediately overwritten by normal traffic on a busy path.
- Node badges subscribe to their own node id; edges subscribe to their own edge id. A burst of
  readings therefore re-renders a handful of components, not the graph.
- `useTelemetrySeries` buffers readings and flushes ~every 200 ms into a rolling 60-point window; the
  chart has animation disabled.
- React Flow state is kept in one place with a history hook for undo/redo (bounded), and layout is
  computed on demand with Dagre.

## 7. Failure modes and what the system does

| Failure | Behaviour |
|---|---|
| MongoDB unreachable at boot | `serverSelectionTimeoutMS: 5000` → fatal log, graceful shutdown, exit 1 (~4 s, measured). |
| MongoDB unreachable while running | Writes fail with a driver error → HTTP 500 with request id; `bufferCommands: false` prevents infinite buffering. |
| Partial batch write | Durable documents are recovered from the error, published to the engine, `202` with the real accepted count, warning logged. |
| One graph's pipeline throws | `catchError` per node ends that branch only; siblings and other graphs keep running. |
| Webhook fails | Retried on network/5xx with backoff, then `failed` in `DeliveryLog` with an error code; manual retry available. |
| Client loses the socket | Reconnect with exponential backoff; `useChannel` re-subscribes on reconnect; heartbeat on the server reaps dead peers. |
| Process crash | Active graphs are re-hydrated from `isActive` on boot (best-effort: flag and runtime are not written atomically). Pending deliveries are not recovered — no durable queue. |

## 8. Scale and production work (stated, not implemented)

The bus, queue, cooldowns, active graphs, rate-limit windows, demo simulator and mock receiver are
process-local; multiple API instances do not share routing or coordinate delivery. The documented
path is Redis Streams/Kafka partitioned by device or graph, a durable worker queue with idempotency
keys and dead-lettering, ownership coordination for activation and rate limits, worker threads for
CPU-heavy evaluation, plus observability/metrics, secrets management, tenant isolation and RBAC.
The public API and WebSocket subscriptions have **no user authentication**; an ingestion key alone
does not secure the application — deploy behind authenticated infrastructure with TLS and egress
restrictions.
