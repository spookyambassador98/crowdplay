'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { AndroidStrip } from './AndroidApp';
import { useAccount } from '@/lib/useAccount';
import { useLive, type LiveState, type Reveal } from '@/lib/useLive';
import { Leaderboard } from './Leaderboard';
import { Toasts } from './Toasts';
import { SurvivalStage } from './SurvivalStage';
import { CrowdStage } from './CrowdStage';
import { HoldStage } from './HoldStage';
import { GamePicker } from './GamePicker';

const LETTERS = ['A', 'B', 'C', 'D'];
const CHOICE_COLORS = ['bg-volt text-ink', 'bg-sky text-ink', 'bg-hot text-ink', 'bg-sun text-ink'];

export function PlayClient() {
  const params = useSearchParams();
  const room = (params.get('room') ?? 'LIVE').toUpperCase();
  return (
    <div className="mx-auto max-w-6xl px-4 pt-6 sm:px-6 lg:pt-10">
      <GamePicker room={room} />
      <AndroidStrip />
      {/* Keyed by room: switching games starts a fresh connection and a clean state. */}
      <LiveRoom key={room} room={room} />
    </div>
  );
}

function LiveRoom({ room }: { room: string }) {
  const { account } = useAccount();
  const { state, answer, tap, vote, hold, dismiss } = useLive({ room, enabled: !!account });

  return (
    <div className="grid gap-6 pb-6 lg:grid-cols-[1fr_340px] lg:pb-10">
      <section className="min-w-0">
        <StatusBar state={state} name={account?.name} />
        <Stage state={state} onAnswer={answer} onTap={tap} onVote={vote} onHold={hold} />
        <YouBar state={state} />
      </section>
      <aside className="lg:pt-12">
        <Leaderboard lb={state.lb} youId={state.you?.id} />
        {state.bots > 0 && (
          <p className="mt-3 font-mono text-[11px] leading-relaxed text-mute">
            This public room runs on autopilot with {state.bots} simulated players marked “(sim)”, so there is always a game on.
            Real players join the same leaderboard. <Link href="/host" className="underline">Host your own room</Link> for a clean one.
          </p>
        )}
      </aside>
      <Toasts toasts={state.toasts} dismiss={dismiss} />
    </div>
  );
}

function StatusBar({ state, name }: { state: LiveState; name?: string }) {
  return (
    <div className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-2 font-mono text-[11px] tracking-wider text-mute">
      <span className="flex items-center gap-1.5">
        <span className={`h-2 w-2 rounded-full ${state.status === 'open' ? 'cp-pulse bg-hot' : 'bg-mute'}`} />
        {state.status === 'open' ? 'LIVE' : state.status === 'connecting' ? 'CONNECTING' : 'RECONNECTING'}
      </span>
      <span>
        ROOM <b className="text-paper" data-testid="room-code">{state.room}</b>
      </span>
      <span>
        <b className="text-paper" data-testid="viewers">
          {state.lb?.viewers.toLocaleString('en-US') ?? '—'}
        </b>{' '}
        WATCHING
      </span>
      <span>
        SHOW {state.show} · {state.sv ? 'LAST ONE STANDING' : state.cr ? 'CROWD VS HOST' : state.hd ? 'THE MILLION BUTTON' : `ROUND ${Math.max(state.roundsInShow, 0)}/${state.roundsPerShow}`}
      </span>
      {name && (
        <Link href="/account" className="ml-auto text-paper/80 hover:text-paper">
          playing as <b data-testid="player-name">{name}</b>
        </Link>
      )}
    </div>
  );
}

function Stage({
  state,
  onAnswer,
  onTap,
  onVote,
  onHold,
}: {
  state: LiveState;
  onAnswer: (r: number, c: number) => void;
  onTap: (s: number, c: number) => void;
  onVote: (d: -1 | 0 | 1) => void;
  onHold: (down: boolean) => void;
}) {
  const event = !!(state.sv || state.cr || state.hd);
  const { phase, round } = state;
  return (
    <div
      className="relative min-h-[560px] overflow-hidden rounded-3xl sm:min-h-[460px] border border-line bg-gradient-to-b from-ink-2 to-ink p-5 sm:p-8"
      data-testid="stage"
      data-phase={phase}
    >
      {state.sv && <SurvivalStage state={state} onTap={onTap} />}
      {state.cr && <CrowdStage state={state} onVote={onVote} />}
      {state.hd && <HoldStage state={state} onHold={onHold} />}
      {!event && phase === 'connecting' && <Centered title="Joining the room…" sub="Opening a live connection." />}
      {!event && phase === 'idle' && <Idle reveal={state.reveal} roundsInShow={state.roundsInShow} />}
      {phase === 'question' && round?.kind === 'quiz' && <Quiz state={state} onAnswer={onAnswer} />}
      {(phase === 'armed' || (phase === 'question' && round?.kind === 'buzz')) && <Buzz state={state} onAnswer={onAnswer} />}
      {phase === 'reveal' && state.reveal && <RevealView state={state} reveal={state.reveal} />}
    </div>
  );
}

function Centered({ title, sub }: { title: string; sub?: string }) {
  return (
    <div className="grid min-h-[500px] sm:min-h-[396px] place-items-center text-center">
      <div>
        <p className="font-display text-2xl font-bold sm:text-3xl">{title}</p>
        {sub && <p className="mt-2 text-sm text-mute">{sub}</p>}
      </div>
    </div>
  );
}

function Idle({ reveal, roundsInShow }: { reveal: Reveal | null; roundsInShow: number }) {
  return (
    <div className="grid min-h-[500px] sm:min-h-[396px] place-items-center text-center">
      <div className="cp-rise">
        <p className="font-mono text-xs tracking-[0.3em] text-mute">{roundsInShow === 0 ? 'NEW SHOW' : 'NEXT ROUND'}</p>
        <p className="mt-3 font-display text-3xl font-black sm:text-5xl">
          Get <span className="font-serif font-normal italic cp-iris">ready</span>
        </p>
        <p className="mt-3 text-sm text-mute">The host starts the next round in a few seconds. Keep this tab open.</p>
        {reveal && reveal.fastest[0] && (
          <p className="mt-6 font-mono text-xs text-mute">
            last round’s fastest: <span className="text-paper">{reveal.fastest[0].n}</span> in {reveal.fastest[0].ms} ms
          </p>
        )}
      </div>
    </div>
  );
}

function TimerBar({ endsAt, offset, windowMs, id }: { endsAt: number; offset: number; windowMs: number; id: number }) {
  const [remaining] = useState(() => Math.max(0, endsAt - (Date.now() + offset)));
  return (
    <div className="h-1.5 overflow-hidden rounded-full bg-ink-3" aria-hidden>
      <div
        key={id}
        className="h-full origin-left rounded-full bg-gradient-to-r from-hot via-sun to-volt"
        style={{
          animation: `cp-timer ${remaining}ms linear forwards`,
          transform: `scaleX(${remaining / windowMs})`,
        }}
      />
    </div>
  );
}

function Quiz({ state, onAnswer }: { state: LiveState; onAnswer: (r: number, c: number) => void }) {
  const round = state.round!;
  const picked = state.pending?.r === round.r ? state.pending.choice : null;
  const ack = state.ack?.r === round.r ? state.ack : null;
  return (
    <div className="cp-rise flex min-h-[500px] sm:min-h-[396px] flex-col">
      <TimerBar key={round.r} id={round.r} endsAt={round.endsAt!} offset={state.offset} windowMs={round.windowMs} />
      <div className="mt-4 flex items-center justify-between font-mono text-[11px] tracking-wider text-mute">
        <span>QUESTION · FASTER = MORE POINTS</span>
        <span data-testid="answers-in">{state.lb?.answers.toLocaleString('en-US') ?? 0} answers in</span>
      </div>
      <h1 className="mt-4 text-balance font-display text-2xl font-bold leading-tight sm:text-4xl" data-testid="question">
        {round.q}
      </h1>
      <div className="mt-auto grid gap-3 pt-8 sm:grid-cols-2">
        {round.choices!.map((c, i) => {
          const isPicked = picked === i;
          const dim = picked !== null && !isPicked;
          return (
            <button
              key={i}
              disabled={picked !== null}
              onClick={() => onAnswer(round.r, i)}
              data-testid={`choice-${i}`}
              className={`group flex items-center gap-3 rounded-2xl px-4 py-4 text-left text-base font-semibold transition active:scale-[0.98] sm:py-5 ${
                CHOICE_COLORS[i]
              } ${dim ? 'opacity-25' : ''} ${isPicked ? 'ring-4 ring-paper/80' : 'hover:-translate-y-0.5'}`}
            >
              <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-ink/15 font-display text-sm font-black">{LETTERS[i]}</span>
              {c}
            </button>
          );
        })}
      </div>
      {ack && (
        <p className="cp-pop mt-4 text-center font-display text-lg font-bold" data-testid="ack">
          {ack.ok ? (
            ack.correct ? (
              <span className="text-volt">
                Correct · +{ack.points} · {ack.ms} ms
              </span>
            ) : (
              <span className="text-hot">Not this time</span>
            )
          ) : (
            <span className="text-mute">Answer not counted ({ack.reason})</span>
          )}
        </p>
      )}
    </div>
  );
}

function Buzz({ state, onAnswer }: { state: LiveState; onAnswer: (r: number, c: number) => void }) {
  const round = state.round!;
  const go = state.phase === 'question';
  const ack = state.ack?.r === round.r ? state.ack : null;
  const pressed = state.pending?.r === round.r;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Space' && !pressed) {
        e.preventDefault();
        onAnswer(round.r, 0);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onAnswer, round.r, pressed]);

  let label = go ? 'TAP!' : 'WAIT…';
  if (ack?.ok) label = `${ack.ms} ms`;
  else if (ack?.reason === 'false_start') label = 'TOO EARLY';

  return (
    <div className="flex min-h-[500px] sm:min-h-[396px] flex-col items-center justify-center text-center">
      <p className="font-mono text-xs tracking-[0.3em] text-mute">PRESS FIRST · DON’T JUMP THE GUN</p>
      <button
        onPointerDown={() => !pressed && onAnswer(round.r, 0)}
        data-testid="buzz"
        data-go={go ? '1' : '0'}
        className={`mt-6 grid h-56 w-56 place-items-center rounded-full font-display text-3xl font-black transition sm:h-64 sm:w-64 ${
          ack?.reason === 'false_start'
            ? 'bg-ink-3 text-hot'
            : ack?.ok
              ? 'cp-pop bg-volt text-ink'
              : go
                ? 'scale-105 bg-volt text-ink shadow-[0_0_120px_-10px] shadow-volt'
                : 'bg-hot text-ink shadow-[0_0_80px_-20px] shadow-hot'
        }`}
      >
        {label}
      </button>
      <p className="mt-6 min-h-6 text-sm text-mute" data-testid="ack">
        {ack?.ok && `+${ack.points} points · rank #${ack.rank}`}
        {ack?.reason === 'false_start' && 'False start. You are out of this round.'}
        {!ack && !go && 'Wait for green. Tap or press Space.'}
      </p>
    </div>
  );
}

function RevealView({ state, reveal }: { state: LiveState; reveal: Reveal }) {
  const round = state.round;
  const ack = state.ack?.r === reveal.r ? state.ack : null;
  const total = Math.max(1, reveal.counts.reduce((a, b) => a + b, 0));
  return (
    <div className="cp-rise flex min-h-[500px] sm:min-h-[396px] flex-col">
      <p className="font-mono text-xs tracking-[0.3em] text-mute">RESULTS · {reveal.answered.toLocaleString('en-US')} ANSWERED</p>
      {reveal.kind === 'quiz' && round?.choices ? (
        <>
          <h2 className="mt-3 font-display text-xl font-bold sm:text-2xl">{round.q}</h2>
          <div className="mt-6 space-y-2.5">
            {round.choices.map((c, i) => {
              const pct = Math.round((reveal.counts[i] / total) * 100);
              const right = i === reveal.answer;
              return (
                <div key={i} className={`relative overflow-hidden rounded-xl border ${right ? 'border-volt' : 'border-line'} px-4 py-3`}>
                  <div
                    className={`absolute inset-y-0 left-0 ${right ? 'bg-volt/25' : 'bg-ink-3'} transition-[width] duration-700`}
                    style={{ width: `${pct}%` }}
                  />
                  <div className="relative flex items-center justify-between text-sm">
                    <span className={right ? 'font-semibold text-volt' : ''} data-testid={right ? 'correct-choice' : undefined}>
                      {LETTERS[i]} · {c} {right && '✓'}
                    </span>
                    <span className="font-mono text-xs">{pct}%</span>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      ) : (
        <p className="mt-3 font-display text-xl font-bold">
          {reveal.falseStarts > 0 ? `${reveal.falseStarts} false starts. ` : ''}Fastest fingers:
        </p>
      )}
      {reveal.fastest.length > 0 && (
        <ol className="mt-6 grid gap-1 font-mono text-xs text-mute sm:grid-cols-2">
          {reveal.fastest.map((f, i) => (
            <li key={i}>
              {i + 1}. <span className="text-paper">{f.n}</span> · {f.ms} ms
            </li>
          ))}
        </ol>
      )}
      {ack && (
        <p className="mt-auto pt-6 text-center text-sm">
          {ack.ok && ack.correct ? <span className="text-volt">You scored +{ack.points}</span> : <span className="text-mute">No points this round</span>}
        </p>
      )}
    </div>
  );
}

function YouBar({ state }: { state: LiveState }) {
  // Always rendered (with placeholders) so it never pushes the layout when the socket connects.
  const you = state.you ?? { score: 0, rank: 0, streak: 0 };
  return (
    <div className="mt-4 grid grid-cols-3 gap-3" data-testid="you-bar">
      <Stat label="YOUR RANK" value={you.score > 0 ? `#${you.rank.toLocaleString('en-US')}` : '—'} testId="you-rank" />
      <Stat label="SCORE" value={you.score.toLocaleString('en-US')} testId="you-score" />
      <Stat label="STREAK" value={you.streak > 0 ? `${you.streak} 🔥` : '0'} testId="you-streak" />
    </div>
  );
}

function Stat({ label, value, testId }: { label: string; value: string; testId: string }) {
  return (
    <div className="rounded-2xl border border-line bg-ink-2 px-4 py-3">
      <p className="font-mono text-[10px] tracking-widest text-mute">{label}</p>
      <p className="mt-1 font-display text-xl font-bold tabular-nums" data-testid={testId}>
        {value}
      </p>
    </div>
  );
}
