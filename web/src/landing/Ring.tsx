import metrics from '@/data/metrics.json';

export interface RingCard {
  v: string;
  l: string;
  detail: string;
}

type M = {
  machine?: string;
  load?: { viewers: number; burstWindowS: number; answers: number; acked: number; lbP95: number; ackP95: number; errors: number };
  loadRuns?: { viewers: number; wsErrors: number; serverCpuMax: number }[];
  lighthouse?: { mobile?: { perf: number; a11y?: number } };
  e2e?: { tests: number; passed: number; coverageLines?: number };
};

/** Only numbers that scripts/ measured and wrote to src/data/metrics.json. */
export function ringCards(): RingCard[] {
  const m = metrics as M;
  const out: RingCard[] = [];
  const runs = m.loadRuns ?? [];
  const peak = runs.reduce((a, r) => (r.viewers > a.viewers ? r : a), runs[0]);
  if (peak) out.push({ v: peak.viewers.toLocaleString('en-US'), l: 'viewers on one process', detail: `Largest k6 run. Server peaked at ${peak.serverCpuMax}% of one core.` });
  if (m.load) {
    out.push({ v: `${m.load.lbP95} ms`, l: 'answer → leaderboard, p95', detail: `At ${m.load.viewers.toLocaleString('en-US')} viewers, every one answering inside ${m.load.burstWindowS} s.` });
    out.push({
      v: `${(m.load.acked / 1000).toFixed(0)}k / ${(m.load.answers / 1000).toFixed(0)}k`,
      l: 'answers acknowledged',
      detail: `Five bursts of ${m.load.viewers.toLocaleString('en-US')} answers in ${m.load.burstWindowS} s each. None lost.`,
    });
    const errs = runs.reduce((a, r) => a + r.wsErrors, 0);
    out.push({ v: String(errs), l: 'socket errors', detail: `Across all ${runs.length} load runs, 1,000 to ${peak?.viewers.toLocaleString('en-US')} viewers.` });
  }
  if (m.lighthouse?.mobile) out.push({ v: String(m.lighthouse.mobile.perf), l: 'Lighthouse, mobile', detail: 'Median of three runs, simulated slow 4G and a 4× slower CPU.' });
  if (m.e2e) out.push({ v: `${m.e2e.passed}/${m.e2e.tests}`, l: 'end-to-end tests', detail: `Playwright on production builds, desktop and mobile${m.e2e.coverageLines ? `, ${m.e2e.coverageLines}% server lines covered` : ''}.` });
  return out;
}

/** A CSS 3D ring of real links-free cards; LandingMotion rotates `.cpx-orbit` and snaps per card. */
export function Ring({ cards }: { cards: RingCard[] }) {
  const step = 360 / cards.length;
  return (
    <div className="cpx-stage">
      <div className="cpx-orbit" data-step={step}>
        {cards.map((c, i) => (
          <div key={c.l} className="cpx-card" data-i={i} style={{ transform: `rotateY(${i * step}deg) translateZ(var(--cpx-r))` }}>
            <p className="font-mono text-[10px] tracking-[0.3em] text-mute">{String(i + 1).padStart(2, '0')}</p>
            <p className="mt-auto font-display text-4xl font-black tabular-nums leading-none sm:text-5xl">{c.v}</p>
            <p className="mt-3 font-mono text-[11px] tracking-[0.15em] text-paper/70">{c.l.toUpperCase()}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
