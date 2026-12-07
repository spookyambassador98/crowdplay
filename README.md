# Crowdplay

**Unofficial concept.** A realtime live-challenge platform: a host starts a round, every viewer answers at the same moment, and the leaderboard updates live. Around it: a guest account with points, streaks, levels and achievements, and a rewards shop with Stripe Checkout in **test mode only**.

Built by Rauf Pashabayli by directing Claude Code. Not affiliated with any creator or company.

## What's inside

| Area | What it does |
| --- | --- |
| Live rounds | Quiz (10 s, 4 options, faster = more points) and “press first” (random GO, false starts are out). Server-authoritative timing. |
| Last One Standing | Elimination show: every stage is a reflex test (tap on green, or tap the exact glyph among decoys that share its shape or colour). Early, wrong or late is out; of the rest only the fastest half go on, until one is left. The arena of dots goes dark half at a time. Server-stamped timing; simulated entrants ("(sim)") draw their times at GO. Opens every show in the `LIVE` room (`SURVIVAL_SIMS`, default 940 + 60 bots); hosts start it from `/host` with 0–10,000 sims. |
| Crowd vs Host | Every viewer votes left / stay / right each 1.7 s beat to steer one runner down a 24-row, five-lane course; the plurality move wins. The host drops walls two rows ahead (the autopilot host aims where the crowd leans), never on the course's guaranteed path. Three hits and the host wins. Live tally in every leaderboard frame. |
| The Million Button | Press and hold before GO; let go (pointer up, Space up, tab hidden, dropped socket) and you are out, stamped by the server. Distractions every few seconds: a bait button, a fake "time's up", an earthquake, a fake countdown; they come faster after a minute. Last finger wins; at the 2-minute cap the rest share it. |
| Leaderboard | Top 10 broadcast at most 10×/s (stretched for big rooms to cap fan-out at 50k frames/s), exact rank in every answer ack via a Fenwick tree. |
| Host console | `/host`: create a room, QR/link to join, start rounds, live answer distribution, reset show. |
| Public room | `LIVE` runs on autopilot with 60 simulated players marked “(sim)”, so a visitor always lands in a game. |
| Account | `/account`: guest identity in the browser, coins, XP levels, day streak, accuracy, 9 achievements, badges, orders. |
| Shop | `/shop`: badges for coins (one tap, optimistic UI), coin packs via Stripe Checkout (test keys only; a live key makes the server refuse to start), signed webhook, idempotent fulfilment. |
| Build notes | `/how`: architecture, decisions, every measured number with method. |

## Stack

- `web/`: Next.js 16 (App Router, React 19), Tailwind 4, three.js (WebGL crowd), GSAP + Lenis on the landing page. Deploys to Vercel.
- `server/`: Node 22, `ws`, `node:sqlite` (WAL, batched writes), Stripe SDK. Needs a host that keeps processes and sockets alive (Fly.io, Render, Railway, a VM); not serverless.

## Run locally

```bash
pnpm install
pnpm --filter server dev          # :8787, prints the LIVE room host key
pnpm --filter web dev             # :3000
```

Environment (server): `PORT`, `WEB_ORIGIN` (comma list, default `http://localhost:3000`), `DB_PATH`, `HOST_KEY`, `MAIN_BOTS` (60), `MAIN_AUTOPILOT` (1), `LB_TICK_MS` (100), `LB_FRAME_BUDGET` (50000), `STRIPE_SECRET_KEY` (`sk_test_…` only), `STRIPE_WEBHOOK_SECRET`.
Environment (web): `NEXT_PUBLIC_API_URL` (default `http://localhost:8787`).

Stripe webhook locally: `stripe listen --forward-to localhost:8787/api/stripe/webhook`.

## Deploy

- **Server → Render** (Free plan, no card). New → Blueprint → this repo; `render.yaml` builds `server/Dockerfile`. Set `WEB_ORIGIN` to the Vercel URL. The free instance sleeps after 15 idle minutes. The server keeps itself awake during US working hours by requesting its own `/health` every 10 minutes (`KEEPALIVE_HOURS_UTC`, default `12-2`; `KEEPALIVE_DAYS_UTC`, default `1-5`; Render provides `RENDER_EXTERNAL_URL`), and `.github/workflows/wake-server.yml` wakes it at 12:00 UTC on weekdays. That uses about 300 of the workspace's 750 free instance hours a month. Guest accounts reset when the instance restarts.

- **Server → Railway** (Free plan works). New project → Deploy from GitHub repo → `crowdplay`. `railway.json` points the build at `server/Dockerfile` and the health check at `/health`. Generate a public domain in the service's Networking tab. Variables: `WEB_ORIGIN` = the Vercel URL, `HOST_KEY` = any secret, optionally `STRIPE_SECRET_KEY` (`sk_test_…`) and `STRIPE_WEBHOOK_SECRET`. The free plan sleeps the service after a few idle minutes; the first visitor wakes it. SQLite lives in `/tmp`, so guest accounts reset on redeploy.
- **Web → Vercel**. Import the repo, Root Directory `web`, env `NEXT_PUBLIC_API_URL` = the Railway URL (`https://…up.railway.app`).

## Tests and measurements

Every number on the site comes from these scripts and is written to `web/src/data/metrics.json` by `scripts/summarize.mjs`. Raw outputs are committed under `loadtest/`.

```bash
pnpm --filter server test                 # unit tests (node:test)
./scripts/e2e.sh                          # Playwright E2E on production builds + web/server coverage (needs stripe-mock on :12111)
K6=k6 ./scripts/loadtest.sh 1000 5000 10000 15000 18000   # k6 live-round load test
./scripts/lighthouse.sh                   # Lighthouse mobile + slow network, 3 runs each (needs web on :3000, server on :8787)
node scripts/summarize.mjs                # collect results into the site
```

Last One Standing, on a Windows laptop with the load generator on the same machine (`node loadtest/survival-load.mjs 3000 7000`): 3,000 real WebSocket players + 7,000 sims = 10,000 entrants, 14 stages to one winner, 4,050/4,050 taps acknowledged, 0 socket errors, ack p95 422 ms.

Crowd vs Host and the Million Button on the same laptop (`node loadtest/modes-load.mjs 3000 7000`): 10,000 voters in the live tally, 27,000 real votes; 10,000 holders, 3,000/3,000 real releases acknowledged, one winner at 93.5 s, 0 socket errors.

The LIVE room opens each show with one of the three modes in turn, then regular rounds.

Measured on a 4-vCPU sandbox VM with k6 and the server on the same machine (see `/how` for the full table and caveats):

- **10,000 simulated viewers**, 50,000 answers in 2-second bursts, all acknowledged, 0 errors. Answer → leaderboard update p95 **453 ms**; at 5,000 viewers p95 191 ms; at 1,000 viewers 105 ms.
- Largest run 18,000 viewers (limit: 20,000 open files per process in the sandbox), 90,000/90,000 answers acknowledged.
- Lighthouse mobile, landing: Performance 92, Accessibility 100, Best practices 100, SEO 100 (median of 3).
- Playwright: 15/15 E2E tests; server unit tests 15/15.
