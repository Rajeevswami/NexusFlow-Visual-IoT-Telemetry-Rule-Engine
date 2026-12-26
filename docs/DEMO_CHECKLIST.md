# Demo checklist

Tick boxes are honest: a box is ticked only after the action was performed in that environment.
In the sandbox where this repository was prepared, the browser rows stay unticked (no browser, no
MongoDB) — see [KNOWN_ISSUES.md](KNOWN_ISSUES.md).

## Before the demo (15 minutes ahead)

- [ ] MongoDB up and reachable: `docker compose ps` shows `mongo` healthy.
- [ ] API healthy: `curl -s localhost:5000/api/health` → `{"status":"ok","database":"connected"}`.
- [ ] `server/.env`: `SMS_PROVIDER=mock`, `EMAIL_PROVIDER=mock`, `MOCK_RECEIVER_ENABLED=true`,
      `DEMO_ENABLED=true`, `NODE_ACTIVITY_ENABLED=true`, `ALLOW_PRIVATE_WEBHOOKS=true` (local only).
- [ ] Client reachable and showing a green backend indicator.
- [ ] Demo template loaded once (so Run Demo updates a known graph rather than creating noise):
      start and immediately stop the demo, or run `npm run seed`.
- [ ] Old demo graphs/alerts cleared or clearly labelled, so the audience is not confused by
      yesterday's alerts.
- [ ] Terminal tabs prepared: `npm test`, `npm run gate1`, `npm run simulate`.
- [ ] Browser zoom 100 %, dark theme, one tab editor + one tab dashboard (or split view).
- [ ] Notifications off; nothing personal on screen.

## During the demo

- [ ] Validate Graph shows no errors.
- [ ] Cycle attempt is visibly rejected.
- [ ] Activate → status badge active.
- [ ] Live Mode on → wires glow, node badges show values.
- [ ] Chart moves; stat cards update.
- [ ] Alert appears in feed and as a toast.
- [ ] Delivery rows show `success` for mock SMS and webhook.
- [ ] Deactivate → alerts stop while ingestion continues; state the queued-delivery caveat aloud.

## After the demo

- [ ] Stop the simulator / Run Demo.
- [ ] Deactivate the graph (so nothing fires overnight).
- [ ] `docker compose down` (add `-v` only if you want to drop the data volume).
- [ ] Note anything that did not behave as described and correct the docs the same day. A doc that
      was wrong during the demo is a bug, not a typo.

## Evidence to capture for the submission

- [ ] `docs/screenshots/editor.png` — canvas with a complete graph, dark theme, 1920×1080.
- [ ] `docs/screenshots/dashboard.png` — chart + stat cards + alert feed with live data.
- [ ] `docs/screenshots/alerts-delivery.png` — alert with successful SMS + webhook deliveries.
- [ ] `docs/screenshots/canvas-glow.png` — wires glowing mid-simulation.
- [ ] Terminal capture of `npm test`, `npm run gate1` and one benchmark run.
- [ ] mongosh capture: `db.getCollectionInfos({name:"telemetry"})` showing `type: "timeseries"`.
