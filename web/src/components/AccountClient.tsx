'use client';

import { useState } from 'react';
import { api, ApiError, type Account } from '@/lib/api';
import { useAccount } from '@/lib/useAccount';

const SKU_BADGES: Record<string, string> = {
  'badge-bolt': '⚡',
  'badge-crown': '👑',
  'badge-flame': '🔥',
  'badge-gem': '💎',
  'pack-supporter': '🌟',
};

export function AccountClient() {
  const { data, account, setAccount, error } = useAccount();
  const [name, setName] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  if (error) return <p className="mx-auto max-w-5xl px-6 py-10 text-hot">Could not load your account: {error}</p>;
  if (!data || !account) return <p className="mx-auto max-w-5xl px-6 py-10 text-mute">Loading your account…</p>;

  const saveName = async () => {
    try {
      const r = await api<{ account: Account }>('/api/me', { method: 'PATCH', json: { name } });
      setAccount(r.account);
      setName(null);
      setMsg('Saved');
    } catch (e) {
      setMsg(e instanceof ApiError ? e.message.replace(/_/g, ' ') : 'failed');
    }
  };

  const equip = async (badge: string | null) => {
    const r = await api<{ account: Account }>('/api/me', { method: 'PATCH', json: { equipped: badge } });
    setAccount(r.account);
  };

  const pct = Math.round((account.level.into / account.level.need) * 100);
  const badges = account.inventory.filter((s) => SKU_BADGES[s]);
  const accuracy = account.answered ? Math.round((account.correct / account.answered) * 100) : 0;

  return (
    <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
      <p className="font-mono text-xs tracking-[0.3em] text-mute">YOUR ACCOUNT · GUEST</p>
      <div className="mt-3 flex flex-wrap items-end gap-4">
        {name === null ? (
          <h1 className="font-display text-4xl font-black sm:text-5xl" data-testid="account-name">
            {account.equipped && <span className="mr-2">{account.equipped}</span>}
            {account.name}
          </h1>
        ) : (
          <div className="flex flex-wrap gap-2">
            <input
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={20}
              className="rounded-xl border border-line bg-ink-2 px-4 py-3 font-display text-xl"
              aria-label="Display name"
              data-testid="name-input"
            />
            <button onClick={saveName} className="rounded-xl bg-volt px-5 font-semibold text-ink" data-testid="name-save">
              Save
            </button>
          </div>
        )}
        {name === null && (
          <button onClick={() => setName(account.name)} className="mb-2 text-sm text-mute underline" data-testid="name-edit">
            Change name
          </button>
        )}
        {msg && <span className="mb-2 text-sm text-mute">{msg}</span>}
      </div>
      <p className="mt-2 max-w-xl text-sm text-mute">
        This is a guest account kept in this browser. Points, streaks, achievements and rewards are saved on the server.
      </p>

      <div className="mt-8 grid gap-3 sm:grid-cols-4">
        <Card label="LEVEL" value={String(account.level.level)} testId="level">
          <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-ink-3">
            <div className="h-full rounded-full bg-volt" style={{ width: `${pct}%` }} />
          </div>
          <p className="mt-1.5 font-mono text-[10px] text-mute">
            {account.level.into} / {account.level.need} XP
          </p>
        </Card>
        <Card label="COINS" value={account.coins.toLocaleString('en-US')} testId="coins" />
        <Card label="DAY STREAK" value={`${account.dayStreak} 🔥`} testId="day-streak">
          <p className="mt-2 font-mono text-[10px] text-mute">best {account.bestDayStreak}</p>
        </Card>
        <Card label="ACCURACY" value={`${accuracy}%`} testId="accuracy">
          <p className="mt-2 font-mono text-[10px] text-mute">
            {account.correct}/{account.answered} · best run {account.bestAnswerStreak}
          </p>
        </Card>
      </div>

      <h2 className="mt-12 font-display text-xs font-bold tracking-[0.2em] text-mute">ACHIEVEMENTS</h2>
      <ul className="mt-4 grid gap-3 sm:grid-cols-3" data-testid="achievements">
        {data.achievements.map((a) => {
          const got = account.achievements.includes(a.id);
          return (
            <li
              key={a.id}
              data-unlocked={got ? '1' : '0'}
              data-id={a.id}
              className={`rounded-2xl border p-4 ${got ? 'border-volt/50 bg-volt/5' : 'border-line opacity-50'}`}
            >
              <p className="font-semibold">
                {got ? '★ ' : '☆ '}
                {a.title}
              </p>
              <p className="mt-1 text-xs text-mute">{a.desc}</p>
            </li>
          );
        })}
      </ul>

      <h2 className="mt-12 font-display text-xs font-bold tracking-[0.2em] text-mute">BADGES</h2>
      {badges.length === 0 ? (
        <p className="mt-3 text-sm text-mute">No badges yet. Earn coins in live rounds and redeem one in the shop.</p>
      ) : (
        <div className="mt-4 flex flex-wrap gap-2">
          {badges.map((s) => (
            <button
              key={s}
              onClick={() => equip(account.equipped === SKU_BADGES[s] ? null : SKU_BADGES[s])}
              className={`rounded-full border px-4 py-2 text-lg ${account.equipped === SKU_BADGES[s] ? 'border-volt bg-volt/10' : 'border-line'}`}
              aria-pressed={account.equipped === SKU_BADGES[s]}
            >
              {SKU_BADGES[s]}
            </button>
          ))}
        </div>
      )}

      <h2 className="mt-12 font-display text-xs font-bold tracking-[0.2em] text-mute">ORDERS</h2>
      {data.orders.length === 0 ? (
        <p className="mt-3 text-sm text-mute">No orders yet.</p>
      ) : (
        <ul className="mt-4 divide-y divide-line rounded-2xl border border-line text-sm" data-testid="orders">
          {data.orders.map((o) => (
            <li key={o.id} className="flex items-center justify-between px-4 py-3">
              <span>{o.sku}</span>
              <span className="font-mono text-xs text-mute">
                {o.kind === 'coins' ? `${o.amount} coins` : `$${(o.amount / 100).toFixed(2)} test`} · {o.status}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Card({ label, value, testId, children }: { label: string; value: string; testId: string; children?: React.ReactNode }) {
  return (
    <div className="rounded-2xl border border-line bg-ink-2 p-4">
      <p className="font-mono text-[10px] tracking-widest text-mute">{label}</p>
      <p className="mt-1 font-display text-2xl font-bold tabular-nums" data-testid={testId}>
        {value}
      </p>
      {children}
    </div>
  );
}
