# Submission checklist

Legend: **[x]** done and evidenced in this repository · **[ ]** open (with the command that closes it).
The status below reflects the environment this branch was prepared in: Debian 12, Node 22.22.3,
**no MongoDB, no Docker, no browser**.

## 1. Code

- [x] Server, client and scripts are ES modules (`"type": "module"`), Node 22 LTS.
- [x] `package-lock.json` committed for both `server` and `client`.
- [x] Single validated configuration module (`server/src/config/env.js`, zod) + `.env.example` for
      server and client; no `process.env` reads elsewhere.
- [x] Central error handling, async wrapper, pino structured logging, graceful shutdown.
- [x] Time-series bootstrap with explicit shape guard, TTL at creation, `device_timestamp` index.
- [x] Compiler: validator (cycles, references, categories, config), node registry, operators,
      `streamCompiler`, `ActiveGraphManager` with idempotent activation and disposal on recompile.
- [x] WebSocket protocol: subscribe/unsubscribe, telemetry/alert/node_activity/edge_activity/
      graph_status, heartbeat, dead-socket cleanup, per-message try/catch.
- [x] Integrations: webhook (templates, timeout, backoff retries, SSRF guard), SMS/email with mock
      providers, bounded queue, per-graph rate limit, `DeliveryLog` + manual retry, mock receiver.
- [x] Frontend: editor, palette, 8 node types with inline config, validation, templates, undo/redo,
      shortcuts, auto-layout, dashboard, alerts page, glow edges, theme, error boundary, empty and
      loading states, Live Mode, Run Demo.
- [x] **Dependency audit clean**: `npm audit --omit=dev` (server) and `npm audit` (client) both
      report 0 vulnerabilities after the fixes in [AUDIT_REPORT.md](AUDIT_REPORT.md).
- [x] No secrets committed; no tracked `.env`; only `.env.example` files.

## 2. Verification — run and green in this environment

- [x] `npm --prefix server run test:unit` → 10 files, **92 tests passed** (7.6 s).
- [x] `npm --prefix server test` → 20 tests: **15 passed, 5 skipped** (skip reason printed).
- [x] `npm --prefix client test` → **1 logic + 4 smoke tests passed**.
- [x] `npm --prefix client run build` → **built in 10.78 s**, 0 errors.
- [x] `npm test` (root: server + client + checker contract) → **exit 0**.
- [x] `npm --prefix server run test:coverage` → statements 44.30 %, branches 44.31 %,
      functions 42.36 %, lines 47.34 % (thresholds pass).
- [x] Startup failure path: without MongoDB the server logs a fatal error, shuts down gracefully
      and exits 1 in ~4 s.

## 3. Verification — open gates (need MongoDB / Docker / a browser)

- [ ] `npm run gate1` → all Phase 1 items PASS, including the real `listCollections` document with
      `type: "timeseries"`, `timeField: "timestamp"`, `metaField: "metadata"`,
      `granularity: "seconds"`.
- [ ] `TEST_MONGODB_URI=mongodb://127.0.0.1:27017/nexusflow_test npm run test:db` → the 5
      database-gated suites run instead of skipping (server HTTP tests: 20 passed, 0 skipped).
- [ ] `npm run engine-check` → PASS/FAIL against a running API for the turbine rule.
- [ ] `node --env-file=server/.env scripts/e2eCheck.js` → every step PASS (save/load round trip,
      activation, alerts, both delivery channels, receiver evidence, WebSocket events, deactivation).
- [ ] `docker compose up --build` → `mongo` healthy, `server` healthy, client on
      <http://localhost:8080>.
- [ ] `npm run benchmark`, `npm run rule-latency`, `npm run storage-report` → fill the
      `[PASTE REAL VALUE]` cells in [PERFORMANCE_REPORT.md](PERFORMANCE_REPORT.md).
- [ ] Browser run-through per [DEMO_CHECKLIST.md](DEMO_CHECKLIST.md) (save → reload → activate →
      glow → alerts → deactivate → restart-and-rehydrate).
- [ ] Mongoose 9.13.6 verified against a live MongoDB 7 (see KNOWN_ISSUES #4).
- [ ] Memory observation: RSS at start vs after 5 minutes of simulator load.

## 4. Report & documents

- [x] `README.md`: overview, ASCII architecture, features, quick start, env table, API table,
      WebSocket protocol, tests, known issues, submission gate.
- [x] `docs/ARCHITECTURE.md`, `docs/FINAL_REPORT.md`, `docs/DEPLOYMENT.md`.
- [x] `docs/AUDIT_REPORT.md` — findings, fixes, residual risk, unverified list.
- [x] `docs/PERFORMANCE_REPORT.md` — measured values only; placeholders elsewhere.
- [x] `docs/KNOWN_ISSUES.md`, `docs/VIVA_QA.md` (28 Q&A), `docs/PRESENTATION_OUTLINE.md`.
- [x] `docs/DEMO_SCRIPT.md`, `docs/DEMO_CHECKLIST.md`, `docs/DEMO_VIDEO_SCRIPT.md`,
      `docs/PORTFOLIO_TEXT.md`.
- [ ] Screenshots captured and README placeholders replaced.
- [ ] Demo video link added.

## 5. Final honesty pass

- [x] Every number quoted in the docs was produced by a command in this repository.
- [x] No benchmark, screenshot, throughput or latency figure is invented; unmeasured cells say
      `[PASTE REAL VALUE]`.
- [x] Limitations that affect a reviewer's trust (single process, best-effort activation, no auth,
      open DB/Docker/browser gates) appear in README, AUDIT_REPORT and KNOWN_ISSUES.
- [ ] Re-read README immediately before submission: if a claim stopped being true, fix the README,
      not the memory of it.
