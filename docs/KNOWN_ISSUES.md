# Known issues

Truthful list of what is missing, limited or unverified. Nothing here is a "known bug" that is
hidden — every item is visible in the product, the docs, or the test skips.

## 1. Verification gaps (environment, not code)

| # | Issue | Impact | How to close it |
|---|---|---|---|
| 1 | **No MongoDB in the development sandbox.** `fastdl.mongodb.org`, `repo.mongodb.org` and Debian mirrors are unreachable, so `mongodb-memory-server` cannot download a binary and no local `mongod` can be installed. | The time-series bootstrap, ingestion, `/api/telemetry/stats`, alerts, deliveries, re-hydration and 5 integration/E2E test cases are **unverified** here. They skip explicitly (`Set TEST_MONGODB_URI…`) instead of silently passing. | Run on any machine with MongoDB 7: `npm run gate1`, then `TEST_MONGODB_URI=… npm run test:db`. |
| 2 | **No Docker in the sandbox.** | `docker compose up --build` has not been executed. The compose file parses and was reviewed, but "builds and starts" is not claimed. | `docker compose up --build` on a machine with Docker. |
| 3 | **No browser automation in the sandbox.** | Glow animation, live chart movement, auto-reconnect, theme switch, console cleanliness and the save/reload round trip in the UI are unverified. The canvas is covered by 4 jsdom smoke tests, which is not the same thing. | Follow [DEMO_CHECKLIST.md](DEMO_CHECKLIST.md) with a real browser. |
| 4 | **Mongoose 9 upgrade not proven against a live database.** | The upgrade (forced by critical driver advisories, see [AUDIT_REPORT.md](AUDIT_REPORT.md#2-findings-and-disposition)) passes 92 unit + 15 HTTP tests and a static review of the v9 migration notes, but no query actually reached a server here. | `npm run gate1` + `npm run test:db` against MongoDB 7. |
| 5 | **No screenshots or demo video.** | README links to `docs/screenshots/*` placeholders. | Capture 1920×1080 dark-theme images per [DEMO_VIDEO_SCRIPT.md](DEMO_VIDEO_SCRIPT.md). |

## 2. Architectural limitations (by design, stated in ARCHITECTURE.md)

| # | Limitation | Consequence |
|---|---|---|
| 6 | **Single process.** Telemetry bus, active graphs, cooldowns, outbound queue, rate-limit windows and the demo simulator are in-memory. | Horizontal scaling would duplicate alerting and split routing. Fix = Redis Streams/Kafka + durable worker queue + ownership coordination. |
| 7 | **`isActive` is best-effort.** Runtime state and the saved flag are written in sequence. | A crash between writes, or a very rapid recompile/deactivate, can leave the document disagreeing with the engine. Re-hydration trusts the document on boot. Do not claim crash-safe activation. |
| 8 | **No authentication or tenancy.** Only ingestion can require `x-api-key`. | Anyone who reaches the API can edit graphs and read data. Deploy behind an authenticated proxy; never expose the demo configuration (it enables private webhook targets). |
| 9 | **A transform error stops that branch** until the graph is reactivated. Action errors are caught per event. | A malformed operator config fails loudly once and then the branch is quiet — visible in logs, not auto-healing. |
| 10 | **Deactivation does not cancel queued deliveries.** | Alerts already accepted may still reach a webhook/SMS after the graph is stopped. |
| 11 | **Retention is creation-only.** `TELEMETRY_RETENTION_SECONDS` applies when the time-series collection is first created; changing it later logs a warning and does nothing. | Prevents silently deleting history; requires a manual `collMod` to change. |
| 12 | **Delivery snapshots can contain secrets** (an `Authorization` header, message text). Masked in logs and API responses, stored for faithful manual retry. | Protect the database and its backups; use throwaway credentials in demos. |
| 13 | **Mock receiver and demo endpoints are in-memory** and intended for demonstrations. | Do not expose them publicly in production (`MOCK_RECEIVER_ENABLED`/`DEMO_ENABLED` default off in production). |

## 3. Code-level notes (accepted, not fixed)

| # | Note |
|---|---|
| 14 | Two log messages end with a trailing colon (`'Telemetry fan-out failed:'`). Cosmetic. |
| 15 | Client uses `console.error`/`console.warn` in three error paths (error boundary, WebSocket handler failure, server `error` frame). Intentional: these must reach the browser console, which pino cannot. |
| 16 | `useTelemetrySeries` flushes on a ~200 ms cadence; a very slow device renders fewer points than it receives by design (rolling 60-point window). |

## 4. Submission status

Do **not** present this project as "fully verified" until the items in
[SUBMISSION_CHECKLIST.md](SUBMISSION_CHECKLIST.md) §"Open gates" are ticked with real output.
The honest one-line status is: *code complete, dependency-clean, unit/HTTP/client-build verified;
database, Docker and browser gates open in this environment.*
