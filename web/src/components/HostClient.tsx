'use client';

import { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { api, ApiError } from '@/lib/api';
import { useLive } from '@/lib/useLive';
import { Leaderboard } from './Leaderboard';

interface HostSession {
  code: string;
  hostKey: string;
}

const KEY = 'crowdplay.host';

export function HostClient() {
  const [session, setSession] = useState<HostSession | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [manualCode, setManualCode] = useState('LIVE');
  const [manualKey, setManualKey] = useState('');

  useEffect(() => {
    const raw = localStorage.getItem(KEY);
    if (raw) setSession(JSON.parse(raw));
    setLoaded(true);
  }, []);

  const save = (s: HostSession | null) => {
    setSession(s);
    if (s) localStorage.setItem(KEY, JSON.stringify(s));
    else localStorage.removeItem(KEY);
  };

  const create = async () => {
    setBusy(true);
    try {
      save(await api<HostSession>('/api/rooms', { method: 'POST' }));
    } finally {
      setBusy(false);
    }
  };

  if (!loaded) return null;
  if (!session) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
        <p className="font-mono text-xs tracking-[0.3em] text-mute">HOST CONSOLE</p>
        <h1 className="mt-3 font-display text-4xl font-black sm:text-5xl">
          Run your own <span className="font-serif font-normal italic cp-iris">live</span> round
        </h1>
        <p className="mt-4 max-w-xl text-mute">
          Create a private room, put the link or QR code on screen, and start rounds. Everyone who joins answers at the same time and
          the leaderboard updates live.
        </p>
        <button
          onClick={create}
          disabled={busy}
          data-testid="create-room"
          className="mt-8 rounded-full bg-volt px-7 py-4 font-display text-sm font-bold text-ink transition hover:scale-[1.03] disabled:opacity-50"
        >
          {busy ? 'Creating…' : 'Create a room'}
        </button>
        <details className="mt-12 rounded-2xl border border-line p-5 text-sm">
          <summary className="cursor-pointer text-mute">I have a host key for an existing room</summary>
          <div className="mt-4 flex flex-wrap gap-2">
            <input
              value={manualCode}
              onChange={(e) => setManualCode(e.target.value.toUpperCase())}
              className="w-28 rounded-lg border border-line bg-ink-2 px-3 py-2 font-mono"
              aria-label="Room code"
            />
            <input
              value={manualKey}
              onChange={(e) => setManualKey(e.target.value)}
              placeholder="host key"
              className="min-w-0 flex-1 rounded-lg border border-line bg-ink-2 px-3 py-2 font-mono"
              aria-label="Host key"
            />
            <button onClick={() => save({ code: manualCode, hostKey: manualKey })} className="rounded-lg bg-ink-3 px-4 py-2">
              Open console
            </button>
          </div>
        </details>
      </div>
    );
  }
  return <Console session={session} onLeave={() => save(null)} />;
}

function Console({ session, onLeave }: { session: HostSession; onLeave: () => void }) {
  const { state } = useLive({ room: session.code, hostKey: session.hostKey });
  const [error, setError] = useState<string | null>(null);
  const [questions, setQuestions] = useState<{ id: string; q: string }[]>([]);
  const [qid, setQid] = useState('');
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [joinUrl, setJoinUrl] = useState('');

  useEffect(() => {
    const url = `${location.origin}/play?room=${session.code}`;
    setJoinUrl(url);
    if (canvasRef.current) QRCode.toCanvas(canvasRef.current, url, { width: 168, margin: 1, color: { dark: '#07070a', light: '#f4f1ea' } });
    api<{ questions: { id: string; q: string }[] }>('/api/questions').then((r) => setQuestions(r.questions));
  }, [session.code]);

  const act = async (path: string, json: unknown = {}) => {
    setError(null);
    try {
      await api(`/api/rooms/${session.code}/${path}`, { method: 'POST', json, headers: { 'x-host-key': session.hostKey } });
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'failed');
    }
  };

  const live = state.phase === 'question' || state.phase === 'armed' || state.phase === 'reveal' || !!state.sv || !!state.cr || !!state.hd;
  const [sims, setSims] = useState(500);
  const counts = state.hostStats?.counts ?? [];
  const total = Math.max(1, counts.reduce((a, b) => a + b, 0));

  return (
    <div className="mx-auto grid max-w-6xl gap-6 px-4 py-8 sm:px-6 lg:grid-cols-[1fr_340px]">
      <section>
        <div className="flex flex-wrap items-center gap-3">
          <p className="font-mono text-xs tracking-[0.3em] text-mute">HOST CONSOLE</p>
          <span className="rounded-full bg-ink-3 px-3 py-1 font-mono text-xs" data-testid="host-room">
            ROOM {session.code}
          </span>
          <span className="font-mono text-xs text-mute">
            <b className="text-paper" data-testid="host-viewers">
              {state.lb?.viewers ?? 0}
            </b>{' '}
            watching · phase <b className="text-paper" data-testid="host-phase">{state.phase}</b>
          </span>
          <button onClick={onLeave} className="ml-auto text-xs text-mute underline">
            Leave console
          </button>
        </div>

        <div className="mt-6 grid gap-4 sm:grid-cols-2">
          <div className="rounded-3xl border border-line bg-ink-2 p-5">
            <p className="font-display text-sm font-bold">Quiz round</p>
            <p className="mt-1 text-xs text-mute">10 seconds, 4 options, faster correct answers score more.</p>
            <select
              value={qid}
              onChange={(e) => setQid(e.target.value)}
              className="mt-4 w-full rounded-lg border border-line bg-ink px-3 py-2 text-sm"
              aria-label="Question"
            >
              <option value="">Random question</option>
              {questions.map((q) => (
                <option key={q.id} value={q.id}>
                  {q.q}
                </option>
              ))}
            </select>
            <button
              disabled={live}
              onClick={() => act('round', { kind: 'quiz', questionId: qid || undefined })}
              data-testid="start-quiz"
              className="mt-3 w-full rounded-full bg-volt py-3 font-display text-sm font-bold text-ink disabled:opacity-40"
            >
              Start quiz
            </button>
          </div>
          <div className="rounded-3xl border border-line bg-ink-2 p-5">
            <p className="font-display text-sm font-bold">“Press first” round</p>
            <p className="mt-1 text-xs text-mute">Random 1.5–4 s wait, then GO. Early taps are out. Reaction time decides points.</p>
            <button
              disabled={live}
              onClick={() => act('round', { kind: 'buzz' })}
              data-testid="start-buzz"
              className="mt-[68px] w-full rounded-full bg-hot py-3 font-display text-sm font-bold text-ink disabled:opacity-40"
            >
              Start press-first
            </button>
          </div>
        </div>
        <div className="mt-4 rounded-3xl border border-volt/40 bg-ink-2 p-5">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <p className="font-display text-sm font-bold">Last One Standing</p>
            {state.sv && (
              <p className="font-mono text-xs text-mute" data-testid="host-sv">
                stage {state.sv.stage?.s ?? 0} · <b className="text-paper">{state.sv.alive.toLocaleString('en-US')}</b> of{' '}
                {state.sv.entrants.toLocaleString('en-US')} standing
                {state.sv.phase === 'go' && ` · ${(state.lb?.sv?.tapped ?? 0).toLocaleString('en-US')} tapped`}
                {state.sv.winner && ` · winner ${state.sv.winner.n}`}
              </p>
            )}
          </div>
          <p className="mt-1 text-xs text-mute">
            Elimination show. Each stage is a reflex test (tap on green, or tap the exact match). Early, wrong or late is out, and only the fastest half
            go on, until one is left. Add simulated entrants, marked “(sim)”, to feel the scale with a small audience.
          </p>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-2 font-mono text-xs text-mute">
              sims
              <select value={sims} onChange={(e) => setSims(Number(e.target.value))} className="rounded-lg border border-line bg-ink px-2 py-1.5 text-sm text-paper" aria-label="Simulated entrants">
                {[0, 100, 500, 1000, 5000, 10000].map((n) => (
                  <option key={n} value={n}>
                    {n.toLocaleString('en-US')}
                  </option>
                ))}
              </select>
            </label>
            <button
              disabled={live}
              onClick={() => act('survival', { sims })}
              data-testid="start-survival"
              className="flex-1 rounded-full bg-paper py-3 font-display text-sm font-bold text-ink disabled:opacity-40"
            >
              Start Last One Standing
            </button>
          </div>
        </div>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div className="rounded-3xl border border-sky/40 bg-ink-2 p-5">
            <p className="font-display text-sm font-bold">Crowd vs Host</p>
            <p className="mt-1 text-xs text-mute">Everyone votes left / stay / right to steer one runner down 24 rows. You drop walls in front of them. Three hits and you win.</p>
            <button
              disabled={live}
              onClick={() => act('crowd', { sims, autoHost: false })}
              data-testid="start-crowd"
              className="mt-3 w-full rounded-full bg-sky py-3 font-display text-sm font-bold text-ink disabled:opacity-40"
            >
              Start Crowd vs Host
            </button>
            {state.cr && state.cr.phase !== 'end' && (
              <div className="mt-3">
                <p className="font-mono text-[11px] text-mute">
                  step {state.cr.view.step}/{state.cr.steps} · lives {state.cr.view.lives} · drop a wall two rows ahead:
                </p>
                <div className="mt-2 grid grid-cols-5 gap-1.5">
                  {[0, 1, 2, 3, 4].map((l) => (
                    <button key={l} onClick={() => act('trap', { lane: l })} data-testid={`trap-${l}`} className="rounded-lg bg-hot/80 py-2 font-mono text-xs font-bold text-ink">
                      {l + 1}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {state.cr?.winner && <p className="mt-3 font-mono text-xs">{state.cr.winner === 'crowd' ? 'The crowd made it.' : 'You won: out of lives.'}</p>}
          </div>
          <div className="rounded-3xl border border-sun/40 bg-ink-2 p-5">
            <p className="font-display text-sm font-bold">The Million Button</p>
            <p className="mt-1 text-xs text-mute">Press and hold; let go and you are out. Last finger wins. Throw distractions to shake them loose.</p>
            <button
              disabled={live}
              onClick={() => act('hold', { sims, autoHost: false })}
              data-testid="start-hold"
              className="mt-3 w-full rounded-full bg-sun py-3 font-display text-sm font-bold text-ink disabled:opacity-40"
            >
              Start the Million Button
            </button>
            {state.hd && state.hd.phase === 'live' && (
              <div className="mt-3">
                <p className="font-mono text-[11px] text-mute">{(state.lb?.hd?.holding ?? 0).toLocaleString('en-US')} still holding · distract them:</p>
                <div className="mt-2 grid grid-cols-2 gap-1.5">
                  {[
                    ['bait', 'Bait button'],
                    ['fake_end', 'Fake “time’s up”'],
                    ['quake', 'Earthquake'],
                    ['countdown', 'Fake countdown'],
                  ].map(([k, label]) => (
                    <button key={k} onClick={() => act('distract', { kind: k })} data-testid={`distract-${k}`} className="rounded-lg border border-line py-2 text-xs">
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {state.hd?.phase === 'end' && <p className="mt-3 font-mono text-xs">Winner: {state.hd.winners[0]?.n ?? 'nobody'}</p>}
          </div>
        </div>
        {error && <p className="mt-3 text-sm text-hot">Error: {error}</p>}

        <div className="mt-6 rounded-3xl border border-line bg-ink-2 p-5">
          <div className="flex items-baseline justify-between">
            <p className="font-display text-sm font-bold">Live answers</p>
            <p className="font-mono text-xs text-mute" data-testid="host-answered">
              {state.hostStats?.answered ?? 0} answered
              {state.hostStats?.falseStarts ? ` · ${state.hostStats.falseStarts} false starts` : ''}
            </p>
          </div>
          {state.round?.q && <p className="mt-3 text-sm">{state.round.q}</p>}
          <div className="mt-4 space-y-2">
            {(state.round?.choices ?? []).map((c, i) => (
              <div key={i} className="relative overflow-hidden rounded-lg border border-line px-3 py-2 text-xs">
                <div className="absolute inset-y-0 left-0 bg-volt/20 transition-[width] duration-200" style={{ width: `${((counts[i] ?? 0) / total) * 100}%` }} />
                <span className="relative">
                  {c} · {counts[i] ?? 0}
                </span>
              </div>
            ))}
            {!state.round && <p className="text-xs text-mute">Start a round to see answers stream in.</p>}
          </div>
          <div className="mt-4 flex gap-3">
            <button onClick={() => act('reset')} className="rounded-full border border-line px-4 py-2 text-xs" data-testid="reset-show">
              Reset show
            </button>
          </div>
        </div>
      </section>
      <aside className="space-y-6">
        <div className="rounded-3xl border border-line bg-ink-2 p-5 text-center">
          <canvas ref={canvasRef} className="mx-auto rounded-lg" width={168} height={168} />
          <p className="mt-3 break-all font-mono text-[11px] text-mute" data-testid="join-url">
            {joinUrl}
          </p>
        </div>
        <Leaderboard lb={state.lb} />
      </aside>
    </div>
  );
}
