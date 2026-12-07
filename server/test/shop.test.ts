import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Stripe from 'stripe';
import { Store } from '../src/db.ts';
import { Shop } from '../src/shop.ts';

const tmpStore = () => new Store(join(mkdtempSync(join(tmpdir(), 'cp-')), 'test.db'));

test('redeem spends coins once and grants the badge', () => {
  const store = tmpStore();
  const shop = new Shop(store);
  const { account } = store.createGuest('tester');
  account.coins = 1000;
  const r = shop.redeem(account, 'badge-bolt');
  assert.ok(r.ok);
  assert.equal(account.coins, 800);
  assert.equal(account.equipped, '⚡');
  assert.ok(account.achievements.includes('collector'));
  const again = shop.redeem(account, 'badge-bolt');
  assert.deepEqual(again, { ok: false, error: 'already_owned' });
  const poor = shop.redeem(account, 'badge-gem');
  assert.deepEqual(poor, { ok: false, error: 'not_enough_coins' });
  store.close();
});

test('refuses a live Stripe key', () => {
  process.env.STRIPE_SECRET_KEY = 'sk_live_nope';
  assert.throws(() => new Shop(tmpStore()), /test-mode key/);
  delete process.env.STRIPE_SECRET_KEY;
});

test('webhook fulfils a paid order exactly once and rejects bad signatures', () => {
  process.env.STRIPE_SECRET_KEY = 'sk_test_unit';
  process.env.STRIPE_WEBHOOK_SECRET = 'whsec_unit';
  const store = tmpStore();
  const shop = new Shop(store);
  const { account } = store.createGuest('buyer');
  store.createOrder({ id: 'ord_1', accountId: account.id, sku: 'pack-supporter', kind: 'stripe', amount: 499, status: 'pending' });
  const payload = JSON.stringify({
    id: 'evt_1',
    object: 'event',
    type: 'checkout.session.completed',
    data: { object: { id: 'cs_1', object: 'checkout.session', payment_status: 'paid', metadata: { orderId: 'ord_1' } } },
  });
  const header = Stripe.webhooks.generateTestHeaderString({ payload, secret: 'whsec_unit' });
  const coins = account.coins;
  assert.deepEqual(shop.handleWebhook(Buffer.from(payload), header), { fulfilled: true });
  assert.equal(account.coins, coins + 5000);
  assert.equal(account.equipped, '🌟');
  assert.ok(account.achievements.includes('supporter'));
  // Stripe retries webhooks: the second delivery must not grant coins again.
  assert.deepEqual(shop.handleWebhook(Buffer.from(payload), header), { fulfilled: false });
  assert.equal(account.coins, coins + 5000);
  assert.throws(() => shop.handleWebhook(Buffer.from(payload), 't=1,v1=bad'), /bad_signature/);
  store.close();
  delete process.env.STRIPE_SECRET_KEY;
  delete process.env.STRIPE_WEBHOOK_SECRET;
});

test('batched flush persists accounts across restarts', () => {
  const dir = mkdtempSync(join(tmpdir(), 'cp-'));
  const a = new Store(join(dir, 'p.db'));
  const { account, token } = a.createGuest('persist');
  account.coins = 4242;
  a.touch(account);
  a.close();
  const b = new Store(join(dir, 'p.db'));
  assert.equal(b.byToken(token)?.coins, 4242);
  b.close();
});
