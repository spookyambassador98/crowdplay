'use client';

import { useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { api, ApiError, type Account, type Achievement, type Item } from '@/lib/api';
import { useAccount } from '@/lib/useAccount';
import { Toasts } from './Toasts';

export function ShopClient() {
  const params = useSearchParams();
  const { account, setAccount, refresh } = useAccount();
  const [items, setItems] = useState<Item[]>([]);
  const [stripeEnabled, setStripeEnabled] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);
  const [toasts, setToasts] = useState<(Achievement & { key: number })[]>([]);

  useEffect(() => {
    api<{ items: Item[]; stripeEnabled: boolean }>('/api/shop').then((r) => {
      setItems(r.items);
      setStripeEnabled(r.stripeEnabled);
    });
  }, []);

  // Back from Stripe Checkout: confirm the order (the webhook may still be on its way).
  const paid = params.get('paid');
  useEffect(() => {
    if (!paid || !account) return;
    let tries = 0;
    let stop = false;
    const poll = async () => {
      const r = await api<{ paid: boolean; account: Account }>(`/api/orders/${paid}/confirm`).catch(() => null);
      if (stop) return;
      if (r?.paid) {
        setAccount(r.account);
        setNotice({ tone: 'ok', text: 'Payment confirmed in Stripe test mode. Coins added.' });
      } else if (tries++ < 10) setTimeout(poll, 1500);
      else setNotice({ tone: 'err', text: 'Still waiting for Stripe to confirm the payment.' });
    };
    poll();
    return () => {
      stop = true;
    };
  }, [paid, account?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (params.get('canceled')) setNotice({ tone: 'err', text: 'Checkout canceled. Nothing was charged.' });
  }, [params]);

  const redeem = async (item: Item) => {
    if (!account) return;
    setBusy(item.sku);
    setNotice(null);
    // Optimistic: take the coins now, roll back if the server says no.
    const before = account;
    setAccount({ ...account, coins: account.coins - item.price, inventory: [...account.inventory, item.sku] });
    try {
      const r = await api<{ account: Account; unlocked: Achievement[] }>('/api/shop/redeem', { method: 'POST', json: { sku: item.sku } });
      setAccount(r.account);
      setToasts((t) => [...t, ...r.unlocked.map((a) => ({ ...a, key: Date.now() + Math.random() }))]);
      setNotice({ tone: 'ok', text: `${item.name} is yours.` });
    } catch (e) {
      setAccount(before);
      setNotice({ tone: 'err', text: e instanceof ApiError ? e.message.replace(/_/g, ' ') : 'Something went wrong' });
    } finally {
      setBusy(null);
    }
  };

  const checkout = async (item: Item) => {
    setBusy(item.sku);
    setNotice(null);
    try {
      const r = await api<{ url: string }>('/api/checkout', { method: 'POST', json: { sku: item.sku } });
      window.location.assign(r.url);
    } catch (e) {
      setNotice({ tone: 'err', text: e instanceof ApiError ? e.message.replace(/_/g, ' ') : 'Checkout failed' });
      setBusy(null);
    }
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="font-mono text-xs tracking-[0.3em] text-mute">REWARDS SHOP</p>
          <h1 className="mt-3 font-display text-4xl font-black sm:text-5xl">
            Spend what you <span className="font-serif font-normal italic cp-iris">earned</span>
          </h1>
        </div>
        <div className="rounded-2xl border border-line bg-ink-2 px-5 py-3 text-right">
          <p className="font-mono text-[10px] tracking-widest text-mute">YOUR COINS</p>
          <p className="font-display text-2xl font-bold tabular-nums" data-testid="shop-coins">
            {account ? account.coins.toLocaleString('en-US') : '—'}
          </p>
        </div>
      </div>
      <p className="mt-4 max-w-2xl text-sm text-mute">
        Coins come from live rounds (a tenth of your points) and start at 250 for new players. Rewards are one tap. Coin packs go through
        Stripe Checkout in test mode: use card 4242 4242 4242 4242, any future date, any CVC.
      </p>

      {notice && (
        <p
          className={`mt-6 rounded-xl border px-4 py-3 text-sm ${notice.tone === 'ok' ? 'border-volt/50 text-volt' : 'border-hot/50 text-hot'}`}
          data-testid="shop-notice"
          role="status"
        >
          {notice.text}
        </p>
      )}

      <ul className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {items.map((item) => {
          const owned = !!account?.inventory.includes(item.sku) && item.kind === 'coins';
          const short = item.kind === 'coins' && !!account && account.coins < item.price && !owned;
          return (
            <li key={item.sku} className="flex flex-col rounded-3xl border border-line bg-ink-2 p-5" data-testid={`item-${item.sku}`}>
              <div className="flex items-start justify-between">
                <span className="grid h-14 w-14 place-items-center rounded-2xl bg-ink-3 text-3xl">
                  {item.badge ?? (item.kind === 'stripe' ? '🪙' : '🎁')}
                </span>
                {item.kind === 'stripe' && (
                  <span className="rounded-full border border-sky/40 px-2.5 py-1 font-mono text-[10px] text-sky">STRIPE TEST</span>
                )}
              </div>
              <p className="mt-4 font-display text-lg font-bold">{item.name}</p>
              <p className="mt-1 flex-1 text-sm text-mute">{item.desc}</p>
              {item.kind === 'coins' ? (
                <button
                  disabled={owned || short || busy === item.sku || !account}
                  onClick={() => redeem(item)}
                  data-testid={`redeem-${item.sku}`}
                  className="mt-5 rounded-full bg-volt py-3 font-display text-sm font-bold text-ink transition hover:scale-[1.02] disabled:bg-ink-3 disabled:text-mute"
                >
                  {owned ? 'Owned' : short ? `Need ${item.price.toLocaleString('en-US')} coins` : `Redeem · ${item.price.toLocaleString('en-US')} coins`}
                </button>
              ) : (
                <button
                  disabled={!stripeEnabled || busy === item.sku || !account}
                  onClick={() => checkout(item)}
                  data-testid={`buy-${item.sku}`}
                  className="mt-5 rounded-full bg-sky py-3 font-display text-sm font-bold text-ink transition hover:scale-[1.02] disabled:bg-ink-3 disabled:text-mute"
                >
                  {busy === item.sku ? 'Opening checkout…' : stripeEnabled ? `Buy · $${(item.price / 100).toFixed(2)} (test)` : 'Stripe test keys not set'}
                </button>
              )}
            </li>
          );
        })}
      </ul>
      <button onClick={refresh} className="sr-only">
        Refresh
      </button>
      <Toasts toasts={toasts} dismiss={(k) => setToasts((t) => t.filter((x) => x.key !== k))} />
    </div>
  );
}
