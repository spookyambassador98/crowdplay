/**
 * Keeps a free-tier host (Render sleeps after 15 idle minutes) awake during
 * chosen UTC hours by requesting its own public /health URL, which goes
 * through the host's router and counts as inbound traffic.
 *
 *   KEEPALIVE_URL       public base URL (Render sets RENDER_EXTERNAL_URL itself)
 *   KEEPALIVE_HOURS_UTC "start-end", end exclusive, may wrap midnight; default
 *                       "12-2" = 12:00–01:59 UTC (07:00–20:59 US Eastern in winter)
 *   KEEPALIVE_DAYS_UTC  days a window starts on, 0=Sun…6=Sat; default "1-5". A
 *                       window that wraps past midnight belongs to its start day.
 */

function parseRange(spec: string, max: number): [number, number] | null {
  const m = /^(\d{1,2})-(\d{1,2})$/.exec(spec.trim());
  if (!m) return null;
  const a = Number(m[1]);
  const b = Number(m[2]);
  if (a > max || b > max + 1) return null;
  return [a, b];
}

/** True when `value` falls in [start, end), wrapping when start > end. Equal bounds mean always. */
export function inRange(value: number, [start, end]: [number, number]): boolean {
  if (start === end) return true;
  return start < end ? value >= start && value < end : value >= start || value < end;
}

/** Days are inclusive ("1-5" = Mon–Fri), hours are end-exclusive ("12-2" = 12:00–01:59). */
export function shouldPing(now: Date, hours = '12-2', days = '1-5'): boolean {
  const h = parseRange(hours, 23);
  const d = parseRange(days, 6);
  if (!h || !d) return false;
  // The window belongs to the day it starts on: 01:00 UTC Saturday is still Friday's window.
  const started = h[0] > h[1] && now.getUTCHours() < h[1] ? (now.getUTCDay() + 6) % 7 : now.getUTCDay();
  return inRange(now.getUTCHours(), h) && inRange(started, [d[0], d[1] + 1]);
}

export function startKeepalive(env: NodeJS.ProcessEnv = process.env): (() => void) | null {
  const base = (env.KEEPALIVE_URL ?? env.RENDER_EXTERNAL_URL ?? '').replace(/\/$/, '');
  if (!base) return null;
  const hours = env.KEEPALIVE_HOURS_UTC ?? '12-2';
  const days = env.KEEPALIVE_DAYS_UTC ?? '1-5';
  const tick = async () => {
    if (!shouldPing(new Date(), hours, days)) return;
    try {
      await fetch(`${base}/health`, { signal: AbortSignal.timeout(10_000) });
    } catch {
      // A missed ping is harmless; the next one is ten minutes away.
    }
  };
  const t = setInterval(tick, 10 * 60_000);
  t.unref();
  console.log(`keepalive: ${base}/health every 10 min, hours ${hours} UTC, days ${days}`);
  return () => clearInterval(t);
}
