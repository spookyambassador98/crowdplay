import Link from 'next/link';
import metrics from '@/data/metrics.json';

type M = {
  measured: boolean;
  measuredAt?: string;
  load?: { viewers: number; burstWindowS: number; answers: number; lbP95: number; ackP95: number; errors: number };
  lighthouse?: { mobile?: { perf: number }; slow?: { perf: number; lcpS: number } };
  e2e?: { tests: number; passed: number; coverageLines?: number };
};

/** Shows only numbers that scripts/ measured and wrote to src/data/metrics.json. Nothing renders before that. */
export function MeasuredNumbers() {
  const m = metrics as M;
  if (!m.measured) return null;
  const items: { v: string; l: string }[] = [];
  if (m.load) {
    items.push({ v: m.load.viewers.toLocaleString('en-US'), l: 'simulated viewers on one server process' });
    items.push({ v: `${m.load.answers.toLocaleString('en-US')} / ${m.load.burstWindowS}s`, l: 'answers in one burst' });
    items.push({ v: `${m.load.lbP95} ms`, l: 'p95 from answer sent to leaderboard update received' });
  }
  if (m.lighthouse?.mobile) items.push({ v: String(m.lighthouse.mobile.perf), l: 'Lighthouse performance, mobile' });
  if (m.e2e) items.push({ v: `${m.e2e.passed}/${m.e2e.tests}`, l: 'Playwright E2E tests passing' });
  return (
    <section className="mx-auto max-w-6xl px-4 pb-24 sm:px-6">
      <p className="font-mono text-[11px] tracking-[0.3em] text-mute">MEASURED, NOT PROMISED</p>
      <div className="mt-6 grid gap-px overflow-hidden rounded-3xl border border-line bg-line sm:grid-cols-3 lg:grid-cols-5" data-testid="measured">
        {items.map((it) => (
          <div key={it.l} className="bg-ink-2 p-6">
            <p className="font-display text-2xl font-bold tabular-nums sm:text-3xl">{it.v}</p>
            <p className="mt-2 text-xs leading-relaxed text-mute">{it.l}</p>
          </div>
        ))}
      </div>
      <p className="mt-3 font-mono text-[11px] text-mute">
        Method, machine and raw output on <Link href="/how#numbers" className="underline">How it’s built</Link>.
      </p>
    </section>
  );
}
