# Audit report

**Scope:** the complete `server/src`, `server/scripts`, `client/src`, tests, configuration and
deployment files on branch `arena/2f91679d-nexusflow-visual-iot-telemetry`.
**Date:** 2026-12-26. **Environment:** Debian 12, Node 22.22.3, npm 10.9.8.
**Constraint that shapes this report:** no MongoDB server and no Docker are available in this
environment, and the only reachable hosts are the GitHub API, the npm registry and PyPI.
Everything that needs a database, a container engine or a browser is therefore marked
**NOT VERIFIED HERE** rather than "passing". See [KNOWN_ISSUES.md](KNOWN_ISSUES.md).

## 1. Method

1. Static review of every module in `server/src` and `client/src` (6,846 lines of JS/JSX).
2. Mechanical searches for the usual defect classes: timers, event listeners, `process.env`
   outside the config module, `console.*` in shipped code, hard-coded credentials, unbounded
   queries, request objects passed straight into Mongo filters.
3. Dependency advisory scan with `npm audit` for both packages (production dependencies for
   the server).
4. Full test run: 92 unit tests, 20 HTTP/WebSocket/security tests (5 database-gated, skipped),
   client logic + smoke tests, client production build.
5. Every fix below was re-verified by re-running the suites listed in §4.

## 2. Findings and disposition

Severity: **Critical** = exploitable or data-losing; **Major** = correctness/security risk in a
real deployment; **Minor** = hygiene.

| ID | Severity | Finding | Evidence | Disposition |
|---|---|---|---|---|
| A1 | Critical | `mongodb` driver 6.20.0 (pulled by `mongoose` 8.24.8) carries three advisories: SRV validation can redirect database traffic, a timeout can expose other replies, OIDC `ENVIRONMENT` confusion bypasses `ALLOWED_HOSTS` (GHSA-qmhq-mh7j-xr7c, GHSA-77w5-j825-v4qm, GHSA-c5cf-gf4q-92vj). | `npm audit --omit=dev` → "2 critical, … node_modules/mongodb" | **Fixed.** Upgraded to `mongoose@9.13.6`, which depends on `mongodb@7.9.1` (patched). Re-audit reports **0 vulnerabilities**. |
| A2 | High | `ws@8.22.2` — memory-exhaustion DoS via unbounded automatic pong responses (GHSA-37g9-w4hg-h9qr). The WebSocket server is internet-facing in any deployment. | `npm audit` listed `ws 8.0.0 - 8.22.2` | **Fixed.** `ws@8.23.4`. |
| A3 | Moderate | `axios@1.21.1` — `allowAbsoluteUrls` bypass can redirect requests from a slash-only base URL (GHSA-26pv-57r2-4g6r). Directly relevant: webhook/SMS delivery uses `axios.request`. | `npm audit` in both packages | **Fixed.** `axios@1.23.0` in `server` and `client`. |
| A4 | Major | The Mongoose 9 upgrade is a breaking change. Audit of its migration notes against this code found: no `pre()` middleware using `next()`, no update pipelines, no `isValidObjectId(number)`, `insertMany(..., { lean: true })` still supported. One real problem: `new: true` on `findOneAndUpdate`/`findByIdAndUpdate` is deprecated and prints a runtime warning. | `grep -rn "new: true" server/src` → 4 sites; Mongoose 9 migration guide; `lean` handling confirmed in `node_modules/mongoose/lib/model.js` | **Fixed.** All 4 sites now use `returnDocument: 'after'` (works on both 8.x and 9.x). |
| A5 | Minor | Dead code: `telemetryController.js` had `extractInserted()` that only forwarded to `extractInsertedDocs()`. | Code review | **Fixed.** Wrapper removed; the import is called directly. |
| A6 | Minor | Log messages with a trailing colon (`'Telemetry fan-out failed:'`, `'WebSocket server error:'`). | Code review | **Accepted, not changed.** Cosmetic only; not worth touching hot-path files again. |
| A7 | Major | The engine is process-local: telemetry bus, outbound queue, cooldown map, active-graph map, rate-limit windows and the demo simulator all live in one Node process. Two API instances would not share routing, de-duplicate alerts or coordinate activation. | Design review of `services/*` | **Accepted, documented.** Correct for a single-instance demo; the fix is architectural (Redis Streams/Kafka + durable queue), out of scope here. Stated in README, ARCHITECTURE and KNOWN_ISSUES. |
| A8 | Major | `isActive` persistence is best-effort: the runtime map and the saved flag are written in sequence, so a crash between them, or a rapid recompile/deactivate, can leave the document disagreeing with the running engine. Re-hydration on boot trusts the document. | Review of `activeGraphManager`, `graphController` | **Accepted, documented.** No atomic two-phase commit was attempted; claiming crash-safe activation would be false. |
| A9 | Major | No user authentication, tenancy or per-user authorisation. Only ingestion can be key-protected (`INGEST_API_KEY`, required in production). Anyone who can reach the API can edit graphs and read telemetry/alerts. | Review of `app.js`, `middleware/security.js` | **Accepted, documented.** Deployment guide requires an authenticated proxy/network boundary; README warns not to expose the demo configuration. |
| A10 | Minor | A transform error is isolated per node (`catchError`), but that branch stops receiving events until reactivation; action errors are caught per event. Deactivation does not cancel deliveries already queued. | `streamCompiler.js`, `deliveryService.js` | **Accepted, documented.** Deliberate trade-off; restarting a branch automatically could hide persistent errors. |
| A11 | Major | `DeliveryLog` retains a request snapshot (headers/body) so a manual retry is faithful. That snapshot can contain an `Authorization` header or message text. API responses mask targets and never return the snapshot, but the data is at rest in MongoDB. | `deliveryService.js`, `webhookService.test.js` | **Accepted, documented.** Requires database-level protection (see DEPLOYMENT.md). Real secrets are discouraged in the UI and docs. |

### Checks performed that found no defect

| Check | Result |
|---|---|
| `process.env` read outside `config/env.js` | **None.** All configuration funnels through one zod-validated module. |
| Committed secrets / tracked `.env` | **None.** Only `server/.env.example` and `client/.env.example` are tracked; no `password=`/`token=` literals matched a credential-shaped scan. |
| Unhandled promise rejections | `unhandledRejection` and `uncaughtException` handlers log and (for uncaught) exit non-zero after a graceful shutdown. |
| Timers left running | Every `setInterval` in the server is cleared on shutdown or `unref()`'d: WebSocket heartbeat `unref()` + cleared on `close`, device flusher timers cleared, demo timers cleared in `stopDemo`, queue drain timers unref'd. Client timers are cleared in `useEffect` cleanups (checked in 12 components/hooks). |
| RxJS subscription leaks | `ActiveGraphManager.deactivate` disposes the pipeline before replacing it; recompiling the same graph disposes the previous one; `disposeAll()` on shutdown; per-node `catchError` prevents a dead stream taking siblings down. |
| Socket cleanup | Dead sockets are terminated by the 30 s heartbeat; channel subscriptions are dropped with the socket; per-device broadcast flushers are cleared on server `close`. |
| NoSQL injection | No request body/query/params object is passed into a Mongo filter. Every route validates with zod (`.strict()` where a fixed shape is expected) and controllers build filters field by field (`filter['metadata.deviceId'] = deviceId`). ObjectId params are regex-validated before use. |
| CORS | Allow-list from `CLIENT_ORIGIN` (comma separated); empty list is a hard startup error rather than a silent deny. |
| Rate limiting | Separate budgets: ingestion (`INGEST_RATE_LIMIT`, default 6000/min/IP) vs everything else (`API_RATE_LIMIT`, default 300/min/IP). Health check is excluded. |
| Payload limits | `REQUEST_SIZE_LIMIT` (default 1 mb) on JSON, 16 kb on urlencoded; batch ingestion capped at 1000 readings by the zod schema. |
| Log noise / secrets in logs | Ingestion success is logged at `silent`; failures at `warn`. Targets are masked (`maskPhone`, `maskEmail`, `safeUrl`), headers redacted (`safeHeaders`), errors reduced to a code (`safeError`). |
| `console.*` in shipped code | Server: none. Client: three calls, all in error paths (`ErrorBoundary.componentDidCatch`, WebSocket handler failure, server-sent `error` frame) — intentional, they surface a browser-visible fault that pino cannot. |
| Graceful shutdown | SIGINT/SIGTERM → stop demo, stop executor, dispose graphs, terminate sockets, close server, drain deliveries, disconnect Mongo, with a 10 s force-exit guard. Verified for the startup-failure path (below). |

## 3. What was actually executed for this audit

```text
server  npm run test:unit        → 10 files, 92 tests passed          (7.6 s)
server  npm test                 → 20 tests: 15 passed, 5 skipped    (DB-gated)
client  npm test                 → 1 logic test + 4 smoke tests passed
client  npm run build            → built in 10.78 s, 0 errors
server  npm audit --omit=dev     → 0 vulnerabilities (was 4: 2 critical, 1 high, 1 moderate)
client  npm audit                → 0 vulnerabilities (was 1 moderate)
server  node src/server.js (no DB) → fatal MongooseServerSelectionError, graceful
                                    shutdown, exit code 1, ~4 s
```

## 4. Not verified here (and therefore not claimed)

- Any behaviour that needs a live MongoDB: creation of the time-series collection, ingestion,
  aggregation stats, alerts, deliveries, re-hydration, and the 5 skipped integration/E2E suites.
- `docker compose up --build` — no container engine in this environment.
- `scripts/e2eCheck.js`, `scripts/engineCheck.js`, `benchmark`, `storageReport`,
  `ruleLatency` — no running stack to measure.
- Browser behaviour: glow animation, chart updates, reconnect, console cleanliness, theme.
- The Mongoose 9 upgrade is verified by unit/HTTP suites and by static review of the migration
  notes, **not** by a real database round trip. Re-run `npm run gate1` and `npm run test:db`
  against MongoDB 7 before trusting it in a deployment.

## 5. Residual risk summary

The code paths that are verifiable in this environment are tested and green, and the two
dependency-advisory classes that mattered (database driver, WebSocket) are closed. The
remaining risk is **environmental rather than code-level**: single-process state, no
authentication layer, and a database/container/browser surface that has to be exercised on a
machine that has MongoDB. Those are stated as open gates in
[SUBMISSION_CHECKLIST.md](SUBMISSION_CHECKLIST.md), not as completed work.
