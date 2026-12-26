# Demo video / screenshot recording guide

Target: a **3–5 minute screen recording** plus four stills. Record at 1920×1080, dark theme, 30 fps,
no personal notifications, no fabricated footage — if a feature is not running, cut it.

## Before recording

1. `docker compose up --build` (or local dev pair) and wait for `/api/health` → `ok`.
2. Set `server/.env` for the demo (mock SMS/email, mock receiver, activity enabled, private
   webhooks allowed **for local recording only**).
3. `npm run seed` so the turbine template exists.
4. Close unused tabs; hide bookmarks; set the terminal font large enough to read after compression.
5. Do one dry run of [DEMO_SCRIPT.md](DEMO_SCRIPT.md). Recording is the second take.

## Shot list

| # | Shot | Duration | Notes |
|---|---|---|---|
| 1 | Title card (repo name + one-line problem) | 5 s | Text-only card is fine. |
| 2 | Architecture diagram (from README) | 15 s | Zoom to the hot path arrow. |
| 3 | Editor: drag 5 nodes, connect, name them | 45 s | Slow the pointer; no cuts needed. |
| 4 | Validate Graph + rejected cycle | 20 s | Show the red connection attempt. |
| 5 | Activate + Live Mode | 15 s | Status badge change is the beat. |
| 6 | Split view / dashboard with glow and chart | 60 s | The money shot: wires pulsing, badges, chart. |
| 7 | Alert feed + toast | 15 s | Let the toast appear on its own. |
| 8 | Alerts page: delivery status, masked target, retry | 40 s | Show one successful webhook + mock SMS. |
| 9 | Deactivate while ingestion continues | 20 s | Prove alerts stop. |
| 10 | Terminal: `npm test` summary, `npm run gate1`, one benchmark | 30 s | Only real output; if unavailable, show the skip reason. |
| 11 | Honesty card: limitations (single process, no auth, DB gates) | 15 s | Ends the video credibly. |

Trim: keep each beat under the listed duration; total ≈ 4:40.

## Stills to export (filenames are referenced by README)

| File | Content |
|---|---|
| `docs/screenshots/editor.png` | Complete turbine graph, validation panel clean |
| `docs/screenshots/dashboard.png` | Chart, stat cards, alert feed with live readings |
| `docs/screenshots/alerts-delivery.png` | Alert row expanded with delivery statuses |
| `docs/screenshots/canvas-glow.png` | Glowing wires + value badges mid-simulation |

Then replace the placeholder rows in `README.md` (“capture pending”) with the real images, and delete
the placeholders note. Until that is done, the README must keep saying the captures are pending.

## Encoding

```sh
ffmpeg -i raw.mkv -vf "scale=1920:-2,fps=30" -c:v libx264 -crf 23 -preset slow \
       -c:a aac -b:a 128k nexusflow-demo.mp4
```

Upload to a host that keeps the link alive (YouTube unlisted / Drive with view access) and paste the
URL into `README.md` and `docs/FINAL_REPORT.md` §“Demo link”.
