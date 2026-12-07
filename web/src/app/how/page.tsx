import type { Metadata } from 'next';
import metrics from '@/data/metrics.json';

export const metadata: Metadata = { title: 'How it’s built — Crowdplay' };

type Lh = { perf: number; a11y: number; bp: number; seo: number; lcpS: number; tbtMs: number; cls: number; fcpS: number };
type Metrics = {
  measured: boolean;
  measuredAt?: string;
  machine?: string;
  load?: {
    tool: string;
    viewers: number;
    connected: number;
    burstWindowS: number;
    rounds: number;
    answers: number;
    acked: number;
    ackP50: number;
    ackP95: number;
    lbP50: number;
    lbP95: number;
    lbP99: number;
    errors: number;
    serverRssMb?: number;
    loopDelayP99Ms?: number;
    notes?: string;
  };
  loadRuns?: {
    viewers: number;
    lbP95: number;
    ackP95: number;
    answers: number;
    acked: number;
    wsErrors: number;
    serverCpuMax: number;
    k6CpuMax: number;
    serverRssMb: number;
  }[];
  lighthouse?: { url?: string; mobile?: Lh; slow?: Lh; playMobile?: Lh; playSlow?: Lh; notes?: string };
  e2e?: {
    tests: number;
    passed: number;
    coverageLines?: number;
    coverageFunctions?: number;
    coverageScope?: string;
    serverCoverageLines?: number;
    serverCoverageFunctions?: number;
  };
  unit?: { tests: number; passed: number };
  build?: { startedAt: string; finishedAt: string; wallClockHours: number; days: number; agent: string; commits: number };
};

const m = metrics as Metrics;

function H2({ id, children }: { id?: string; children: React.ReactNode }) {
  return (
    <h2 id={id} className="mt-20 scroll-mt-20 font-display text-2xl font-bold sm:text-3xl">
      {children}
    </h2>
  );
}

function Arch() {
  const box = 'fill-[#0f0f15] stroke-[#262632]';
  return (
    <svg viewBox="0 0 860 330" className="mt-8 w-full" role="img" aria-label="Architecture diagram">
      <defs>
        <marker id="a" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto">
          <path d="M0 0L10 5L0 10z" fill="#8a8a9c" />
        </marker>
      </defs>
      <g fontFamily="var(--font-jetbrains)" fontSize="12" fill="#f4f1ea">
        <rect x="10" y="30" width="190" height="110" rx="14" className={box} />
        <text x="26" y="58" fill="#d7ff3a">BROWSERS</text>
        <text x="26" y="82">players (phones)</text>
        <text x="26" y="102">host console</text>
        <text x="26" y="122">landing · shop · account</text>

        <rect x="10" y="200" width="190" height="90" rx="14" className={box} />
        <text x="26" y="228" fill="#38e1ff">NEXT.JS 16 on VERCEL</text>
        <text x="26" y="252">UI, static shell</text>
        <text x="26" y="272">no server state</text>

        <rect x="320" y="30" width="250" height="260" rx="14" className={box} />
        <text x="336" y="58" fill="#ff3d7f">NODE REALTIME SERVER</text>
        <text x="336" y="86">ws: one socket per viewer</text>
        <text x="336" y="108">Room: rounds, timing, scoring</text>
        <text x="336" y="130">RankIndex (Fenwick tree)</text>
        <text x="336" y="152">top-10 kept sorted on write</text>
        <text x="336" y="174">10 Hz leaderboard tick:</text>
        <text x="350" y="194">serialize once, fan out N</text>
        <text x="336" y="216">slow sockets skip frames</text>
        <text x="336" y="238">HTTP API: guest, me, shop,</text>
        <text x="350" y="258">checkout, webhook, host</text>

        <rect x="680" y="30" width="170" height="110" rx="14" className={box} />
        <text x="696" y="58" fill="#ffb020">SQLITE (WAL)</text>
        <text x="696" y="82">accounts, orders</text>
        <text x="696" y="102">1 transaction per</text>
        <text x="696" y="122">second, batched</text>

        <rect x="680" y="200" width="170" height="90" rx="14" className={box} />
        <text x="696" y="228" fill="#38e1ff">STRIPE (TEST)</text>
        <text x="696" y="252">Checkout Session</text>
        <text x="696" y="272">signed webhook</text>
      </g>
      <g stroke="#8a8a9c" strokeWidth="1.5" fill="none" markerEnd="url(#a)">
        <path d="M200 70 H318" />
        <path d="M105 140 V198" />
        <path d="M570 85 H678" />
        <path d="M570 245 H678" />
        <path d="M678 265 H572" />
      </g>
      <g fontFamily="var(--font-jetbrains)" fontSize="11" fill="#8a8a9c">
        <text x="222" y="62">WS + HTTP</text>
        <text x="590" y="78">flush 1/s</text>
        <text x="590" y="238">create</text>
        <text x="590" y="284">webhook</text>
      </g>
    </svg>
  );
}

function Row({ k, v }: { k: string; v: React.ReactNode }) {
  return (
    <div className="flex justify-between gap-4 border-b border-line py-2.5 text-sm">
      <span className="text-mute">{k}</span>
      <span className="text-right font-mono">{v}</span>
    </div>
  );
}

function LhTable({ title, r }: { title: string; r: Lh }) {
  return (
    <div className="rounded-2xl border border-line bg-ink-2 p-5">
      <p className="font-display text-sm font-bold">{title}</p>
      <Row k="Performance" v={r.perf} />
      <Row k="Accessibility" v={r.a11y} />
      <Row k="Best practices" v={r.bp} />
      <Row k="SEO" v={r.seo} />
      <Row k="First Contentful Paint" v={`${r.fcpS} s`} />
      <Row k="Largest Contentful Paint" v={`${r.lcpS} s`} />
      <Row k="Total Blocking Time" v={`${r.tbtMs} ms`} />
      <Row k="Cumulative Layout Shift" v={r.cls} />
    </div>
  );
}

export default function HowPage() {
  return (
    <article className="mx-auto max-w-4xl px-4 py-12 sm:px-6">
      <p className="font-mono text-xs tracking-[0.3em] text-mute">BUILD NOTES</p>
      <h1 className="mt-3 font-display text-4xl font-black sm:text-6xl">
        How it’s <span className="font-serif font-normal italic cp-iris">built</span>
      </h1>
      <p className="mt-5 max-w-2xl text-paper/80">
        Crowdplay is a live-challenge platform: a host starts a round, every viewer answers at the same moment, and a leaderboard
        updates in real time. Around it sit an account with progression and a rewards shop with checkout. It was built by directing
        an AI coding agent from a written spec, then measured with scripts that live in the repository.
      </p>

      <H2>Architecture</H2>
      <Arch />
      <p className="mt-4 text-sm text-mute">
        The UI is a Next.js app with no server state, so it deploys to Vercel. Live state needs long-lived sockets, which serverless
        functions don’t hold, so it lives in one Node process with the <code>ws</code> library. The server is authoritative for
        every clock: round start, GO time and reaction times are measured server-side, so a fast client can’t cheat by lying about time.
      </p>

      <H2>Decisions that keep fan-out cheap</H2>
      <ul className="mt-6 space-y-5 text-sm leading-relaxed">
        <li>
          <b className="text-volt">Serialize once, send N times.</b> A leaderboard frame is built and stringified once per tick and the
          same string goes to every socket. Per-viewer work is one <code>send()</code>.
        </li>
        <li>
          <b className="text-volt">Batched leaderboard ticks.</b> Answers change scores immediately, but the board is broadcast at most 10
          times a second and only when something changed. A burst of thousands of answers costs ten broadcasts per second, not thousands.
        </li>
        <li>
          <b className="text-volt">Exact rank in O(log n).</b> A Fenwick tree indexed by score counts players above any score, so every
          answer’s acknowledgement carries the player’s exact rank without sorting everyone.
        </li>
        <li>
          <b className="text-volt">Top ten maintained on write.</b> Scores only grow inside a show, so a player can only move up. Keeping a
          sorted list of ten is a constant-time update per answer.
        </li>
        <li>
          <b className="text-volt">Slow viewers skip frames.</b> If a socket has more than 1 MB queued, leaderboard frames are skipped for
          it. Frames are full snapshots, so the next one repairs the view and server memory stays flat.
        </li>
        <li>
          <b className="text-volt">Writes batched to one transaction per second.</b> Accounts are updated in memory and flushed to SQLite
          once a second. A burst of answers is one write transaction, not one per answer.
        </li>
        <li>
          <b className="text-volt">Checkout fulfilment exactly once.</b> The Stripe webhook is signature-checked and fulfils an order with a
          conditional update (<code>pending → paid</code>). The success page can also confirm with Stripe directly, and whichever arrives
          second does nothing.
        </li>
      </ul>

      <H2 id="numbers">Measured numbers</H2>
      {!m.measured ? (
        <p className="mt-4 text-sm text-mute">Not measured yet.</p>
      ) : (
        <div className="mt-6 space-y-8">
          <p className="text-sm text-mute">
            Measured {m.measuredAt} on {m.machine}. Raw outputs are in <code>loadtest/results/</code> in the repository.
          </p>
          {m.load && (
            <div className="rounded-2xl border border-line bg-ink-2 p-5">
              <p className="font-display text-sm font-bold">Load test ({m.load.tool})</p>
              <Row k="Simulated viewers (WebSocket connections)" v={m.load.viewers.toLocaleString('en-US')} />
              <Row k="Connected during the test" v={m.load.connected.toLocaleString('en-US')} />
              <Row k="Rounds" v={m.load.rounds} />
              <Row k="Answer burst window" v={`${m.load.burstWindowS} s after the round opens`} />
              <Row k="Answers sent / acknowledged" v={`${m.load.answers.toLocaleString('en-US')} / ${m.load.acked.toLocaleString('en-US')}`} />
              <Row k="Answer → ack, p50 / p95" v={`${m.load.ackP50} / ${m.load.ackP95} ms`} />
              <Row k="Answer → leaderboard update received, p50 / p95 / p99" v={`${m.load.lbP50} / ${m.load.lbP95} / ${m.load.lbP99} ms`} />
              {m.load.serverRssMb !== undefined && <Row k="Server memory at peak (RSS)" v={`${m.load.serverRssMb} MB`} />}
              {m.load.loopDelayP99Ms !== undefined && <Row k="Server event-loop delay p99" v={`${m.load.loopDelayP99Ms} ms`} />}
              <Row k="Errors" v={m.load.errors} />
              {m.load.notes && <p className="mt-3 text-xs leading-relaxed text-mute">{m.load.notes}</p>}
            </div>
          )}
          {m.loadRuns && m.loadRuns.length > 1 && (
            <div className="overflow-x-auto rounded-2xl border border-line bg-ink-2 p-5">
              <p className="font-display text-sm font-bold">All load runs (5 rounds each, 2 s answer burst)</p>
              <table className="mt-3 w-full min-w-[560px] text-right font-mono text-xs">
                <thead className="text-mute">
                  <tr>
                    <th className="py-2 text-left font-normal">viewers</th>
                    <th className="font-normal">answers acked</th>
                    <th className="font-normal">ack p95</th>
                    <th className="font-normal">leaderboard p95</th>
                    <th className="font-normal">server CPU max</th>
                    <th className="font-normal">k6 CPU max</th>
                    <th className="font-normal">server RSS</th>
                  </tr>
                </thead>
                <tbody>
                  {m.loadRuns.map((r) => (
                    <tr key={r.viewers} className="border-t border-line">
                      <td className="py-2 text-left">{r.viewers.toLocaleString('en-US')}</td>
                      <td>
                        {r.acked.toLocaleString('en-US')}/{r.answers.toLocaleString('en-US')}
                      </td>
                      <td>{r.ackP95} ms</td>
                      <td>{r.lbP95} ms</td>
                      <td>{r.serverCpuMax}%</td>
                      <td>{r.k6CpuMax}%</td>
                      <td>{r.serverRssMb} MB</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="mt-3 text-xs text-mute">CPU is % of one core, sampled each second; the machine has 4 cores.</p>
            </div>
          )}
          {m.lighthouse && (
            <>
              <div className="grid gap-4 sm:grid-cols-2">
                {m.lighthouse.mobile && <LhTable title="Lighthouse · landing, mobile" r={m.lighthouse.mobile} />}
                {m.lighthouse.slow && <LhTable title="Lighthouse · landing, slow 3G-class network" r={m.lighthouse.slow} />}
                {m.lighthouse.playMobile && <LhTable title="Lighthouse · /play, mobile" r={m.lighthouse.playMobile} />}
                {m.lighthouse.playSlow && <LhTable title="Lighthouse · /play, slow 3G-class network" r={m.lighthouse.playSlow} />}
              </div>
              {m.lighthouse.notes && <p className="text-xs leading-relaxed text-mute">{m.lighthouse.notes}</p>}
            </>
          )}
          {(m.e2e || m.unit) && (
            <div className="rounded-2xl border border-line bg-ink-2 p-5">
              <p className="font-display text-sm font-bold">Tests</p>
              {m.e2e && <Row k="Playwright E2E (real browser, real server)" v={`${m.e2e.passed}/${m.e2e.tests} passing`} />}
              {m.e2e?.coverageLines !== undefined && (
                <Row k={`E2E code coverage, ${m.e2e.coverageScope ?? 'web'}`} v={`${m.e2e.coverageLines}% lines · ${m.e2e.coverageFunctions}% functions`} />
              )}
              {m.e2e?.serverCoverageLines !== undefined && (
                <Row k="E2E code coverage, server (server/src)" v={`${m.e2e.serverCoverageLines}% lines · ${m.e2e.serverCoverageFunctions}% functions`} />
              )}
              {m.unit && <Row k="Server unit tests" v={`${m.unit.passed}/${m.unit.tests} passing`} />}
            </div>
          )}
        </div>
      )}

      <H2>How it was made</H2>
      {m.build ? (
        <div className="mt-6 rounded-2xl border border-line bg-ink-2 p-5">
          <Row k="Agent" v={m.build.agent} />
          <Row k="First commit → last commit" v={`${m.build.startedAt} → ${m.build.finishedAt}`} />
          <Row k="Wall-clock time" v={`${m.build.wallClockHours} h`} />
          <Row k="Calendar days" v={m.build.days} />
          <Row k="Commits" v={m.build.commits} />
        </div>
      ) : null}
      <p className="mt-6 text-sm leading-relaxed text-paper/80">
        The workflow: write the product brief and constraints, let the agent propose the architecture, then build in vertical slices
        (server, then each page), each slice checked in a real browser before moving on. Measurements come last and come from scripts,
        so every number on this site can be re-run.
      </p>
      <h3 className="mt-10 font-display text-lg font-bold">The brief the agent got (translated from Russian)</h3>
      <pre className="mt-4 overflow-x-auto whitespace-pre-wrap rounded-2xl border border-line bg-ink-2 p-5 font-mono text-xs leading-relaxed text-paper/85">
{`One project in 10–12 days: a realtime fan challenge with a leaderboard,
an account and a rewards shop.

- Live challenge: the host starts a round (quiz or "press first"),
  thousands of viewers answer at once, the leaderboard updates live.
- Account and progression: points, streaks, achievements.
- Mini rewards shop with fast checkout (Stripe, test mode only).
- A "how it's built" page: architecture, time, agents, specs, prompts.

Numbers to show, measured not promised:
- Load test: N thousand simulated viewers, an answer burst inside
  2 seconds, p95 latency of the leaderboard update.
- Lighthouse on mobile and on a slow network.
- Playwright E2E coverage and how many days the build took.

Rules: unofficial, no third-party logos or branding. No invented
numbers. Stripe in test mode only.`}
      </pre>
      <h3 className="mt-10 font-display text-lg font-bold">Spec excerpt: the live protocol</h3>
      <pre className="mt-4 overflow-x-auto rounded-2xl border border-line bg-ink-2 p-5 font-mono text-xs leading-relaxed text-paper/85">
{`client → server   { t: "answer", r: roundId, c: choice }

server → client   hello   room snapshot + your rank + clock (serverNow)
                  round   { r, kind: "quiz" | "buzz", q, choices, endsAt }
                  go      buzz rounds: GO moment, server time
                  ack     { r, ok, correct, points, score, rank, streak, ms, v }
                  lb      { v, top[10], players, viewers, answers }  ≤ 10 Hz
                  reveal  { r, answer, counts[], fastest[5] }
                  ach     achievement unlocked

"v" is the leaderboard version. An answer acked at version v is
visible to everyone in the first lb frame with version ≥ v. The load
test measures exactly that gap.`}
      </pre>
    </article>
  );
}
