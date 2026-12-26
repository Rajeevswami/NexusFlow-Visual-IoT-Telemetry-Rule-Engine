# Presentation outline (12 slides / ~10 minutes)

Each slide lists what is on it and what to say. Timings are guidance, not a script to read aloud.
Numbers in `[PASTE REAL VALUE]` must be replaced from a real run before presenting — see
[PERFORMANCE_REPORT.md](PERFORMANCE_REPORT.md).

| # | Slide | Content | Say (≈) |
|---|---|---|---|
| 1 | Title | NexusFlow — Visual IoT Telemetry & Rule Engine. Name, stack badges, one-line problem statement. | “Operators can describe a rule in a sentence, but turning it into software takes a sprint.” 30 s |
| 2 | Problem | Three bullets: rules live in code; dashboards are disconnected from the rule; alerts are unauditable. | “The person who knows the plant is rarely the person who writes the deploy.” 45 s |
| 3 | Idea | One diagram: draw the rule → it becomes a live stream. Screenshot of the canvas (placeholder until captured). | “Same drawing, two lives: an editor and a runtime.” 45 s |
| 4 | Architecture | ASCII diagram from README: ingestion → time-series → bus → executor → RxJS graphs → alerts/deliveries → WebSocket → UI. | Name the four hops and the one hot-path rule (respond 202, evaluate after). 90 s |
| 5 | Visual builder | Node palette, 8 node types in 4 categories, inline config, validation panel, templates, undo/redo, auto-layout. | “Everything a rule needs is on the node; nothing is hidden in a JSON editor.” 60 s |
| 6 | Compiler | Validator → registry → stream chaining → `ActiveGraphManager`. Mention: no node logic inside the compiler, recompile disposes the old pipeline. | Quote the gate test: Sensor → MA(3) → Threshold(>80) with inputs 70,85,90,95 → exact expected outputs. 90 s |
| 7 | Live dashboard | Chart, stat cards, alert feed, engine status, glowing wires, Live Mode. | “The glow is data, not decoration: it is driven by per-node activity frames.” 60 s |
| 8 | Delivery + safety | Webhook templates, retry with backoff, delivery audit, SMS/email mock, SSRF blocking, masking. | “A failed delivery is a record with a status, not a silent drop.” 60 s |
| 9 | Evidence | Real outputs only: test counts, coverage, build time, advisories fixed. Leave `[PASTE REAL VALUE]` visibly blank if unmeasured. | “92 unit, 15 HTTP, 4 client smoke, build 10.8 s, 0 advisories. Database gates are open — here is why.” 60 s |
| 10 | Limitations | Single process, best-effort activation, no auth, mock integrations. | “This is a single-node demo, and these are the four things a production rollout must add.” 45 s |
| 11 | Roadmap | Durable queue, auth/tenancy, horizontal scale, metrics, more node types. | 30 s |
| 12 | Close | Repository tree, how to run in two commands, Q&A. | “`docker compose up --build`, then Run Demo.” 30 s |

## Delivery notes

- Lead with the demo *if* the room is warm; otherwise architecture first. Both orders are rehearsed
  in [DEMO_SCRIPT.md](DEMO_SCRIPT.md).
- Never show a screenshot you did not capture. Empty placeholders are more credible than a fabricated
  dashboard.
- Have `npm run gate1` and `npm test` output ready in a terminal tab in case a claim is questioned.
- If asked “does it really work”, answer with the exact command that proves it — and say plainly
  which commands you could not run.
