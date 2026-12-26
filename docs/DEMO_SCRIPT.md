# Five-minute demo script

Preconditions: the stack is running (`docker compose up --build` → <http://localhost:8080>, or
`npm run dev` + `npm run dev:client` → <http://localhost:5173>), `server/.env` has
`ALLOW_PRIVATE_WEBHOOKS=true` for the local mock receiver, and the browser window is 1920×1080 in
dark theme. Run [DEMO_CHECKLIST.md](DEMO_CHECKLIST.md) before you start.

---

**0:00 — Frame it (20 s)**
“NexusFlow turns an IoT rule that someone can describe in a sentence into a live stream, without a
deploy. I will draw a rule, activate it, send data, and show the alert and the delivery audit.”

**0:20 — Draw the rule (60 s)**
Editor page. Drag **Sensor** (device `turbine-001`, sensor `temperature`), **Moving Average**
(window 5), **Threshold** (`>`, 80), **SMS Alert** and **Webhook**. Rename the nodes after the
plant language (“5-reading average”, “Overheat”, “Shift lead”).
Say: “Configuration lives inside the node, so the drawing is the specification.”

**1:20 — Validate (40 s)**
Click **Validate Graph**. Point at the warning-free panel. Then try to connect an action back into
the sensor to show the rejected cycle (red connection, `isValidConnection`).
Say: “The same rules the server enforces are enforced while drawing: no self-loops, no cycles,
sensor → transform → condition → action.”

**2:00 — Activate + Live Mode (40 s)**
Click **Activate**; status badge turns active. Enable **Live Mode**. Open Dashboard in a second tab
(or use the split view). Click **Run Demo** in the editor.
Say: “Activation compiles the saved JSON into an RxJS pipeline; the server is now evaluating every
reading for this device.”

**2:40 — Watch data move (60 s)**
Point at: wires pulsing, node value badges, the rolling chart crossing the threshold band, the stat
cards, then the alert appearing in the feed and as a toast.
Say: “The glow is not decoration — those are NodeActivity and EdgeActivity frames from the engine,
throttled to 10 Hz so a spike cannot flood the socket.”

**3:40 — Delivery audit (40 s)**
Alerts page: show the alert row with **SMS = success (mock)** and **Webhook = success**, expand the
delivery, show masked target and response code. Hit **Retry** on a failed row if one exists.
Say: “Every send is a record: attempts, response code, masked target. Nothing silently disappears.”

**4:20 — Deactivate (20 s)**
Back in the editor, click **Deactivate** while the simulator keeps sending; alerts stop, no new
deliveries. (Already-queued deliveries may still land — say so.)
Say: “Deactivation disposes the pipeline; routing stops on the next reading.”

**4:40 — Honesty slide (20 s)**
“Two things I will not claim: this box has no Docker or MongoDB, so the database gates are open, and
this demo configuration has no authentication — it is a single-machine showcase, not a production
deployment.”
Offer the terminal: `npm test`, `npm run gate1`, and the audit table in
[AUDIT_REPORT.md](AUDIT_REPORT.md).

---

## If something breaks

| Symptom | What to do |
|---|---|
| Health indicator red | Backend not up or MongoDB not reachable: `docker compose ps`, then check `/api/health`. |
| No glow while data flows | Live Mode off, or `NODE_ACTIVITY_ENABLED=false`; node badges still update. |
| No webhook delivery | `ALLOW_PRIVATE_WEBHOOKS=false` blocks the local receiver by design — fix the env, restart the API. |
| Demo button missing | `DEMO_ENABLED=false` in production mode. |
| Alerts but no SMS | `SMS_PROVIDER` is not `mock` and Twilio credentials are unset. |
