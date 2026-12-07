import Stripe from 'stripe';
import type { Account, Store } from './db.js';
import { newId } from './db.js';
import { grant, type Achievement } from './progression.js';

export interface Item {
  sku: string;
  name: string;
  desc: string;
  /** Price in coins for rewards, in US cents for test-mode packs. */
  price: number;
  kind: 'coins' | 'stripe';
  /** Cosmetic badge granted, if any. */
  badge?: string;
  /** Coins granted by a pack. */
  grantsCoins?: number;
}

export const CATALOG: Item[] = [
  { sku: 'badge-bolt', name: 'Bolt badge', desc: 'A ⚡ next to your name on every leaderboard', price: 200, kind: 'coins', badge: '⚡' },
  { sku: 'badge-crown', name: 'Crown badge', desc: 'A 👑 next to your name. Flex responsibly', price: 1200, kind: 'coins', badge: '👑' },
  { sku: 'badge-flame', name: 'Flame badge', desc: 'A 🔥 for streak lovers', price: 600, kind: 'coins', badge: '🔥' },
  { sku: 'badge-gem', name: 'Gem badge', desc: 'A 💎 for collectors', price: 2500, kind: 'coins', badge: '💎' },
  { sku: 'pack-small', name: 'Coin pile', desc: '1,500 coins. Stripe test mode, no real charge', price: 199, kind: 'stripe', grantsCoins: 1500 },
  {
    sku: 'pack-supporter',
    name: 'Supporter pack',
    desc: '5,000 coins + 🌟 badge. Stripe test mode, no real charge',
    price: 499,
    kind: 'stripe',
    grantsCoins: 5000,
    badge: '🌟',
  },
];

export const findItem = (sku: string) => CATALOG.find((i) => i.sku === sku) ?? null;

export class Shop {
  readonly stripe: Stripe | null;
  private webhookSecret: string | null;

  constructor(private store: Store) {
    const key = process.env.STRIPE_SECRET_KEY;
    if (key && !key.startsWith('sk_test_')) {
      throw new Error('Refusing to start: STRIPE_SECRET_KEY must be a test-mode key (sk_test_...).');
    }
    this.webhookSecret = process.env.STRIPE_WEBHOOK_SECRET ?? null;
    if (!key) {
      this.stripe = null;
      return;
    }
    const base = process.env.STRIPE_API_BASE; // e.g. http://localhost:12111 for stripe-mock in tests
    const url = base ? new URL(base) : null;
    this.stripe = new Stripe(key, {
      ...(url && {
        host: url.hostname,
        port: Number(url.port),
        protocol: url.protocol.replace(':', '') as 'http' | 'https',
      }),
    });
  }

  /** Spend coins on a reward. Instant, no payment provider involved. */
  redeem(account: Account, sku: string): { ok: true; account: Account; unlocked: Achievement[] } | { ok: false; error: string } {
    const item = findItem(sku);
    if (!item || item.kind !== 'coins') return { ok: false, error: 'unknown_item' };
    if (account.inventory.includes(sku)) return { ok: false, error: 'already_owned' };
    if (account.coins < item.price) return { ok: false, error: 'not_enough_coins' };
    account.coins -= item.price;
    account.inventory.push(sku);
    if (item.badge && !account.equipped) account.equipped = item.badge;
    const unlocked = [grant(account, 'collector')].filter(Boolean) as Achievement[];
    this.store.createOrder({ id: `ord_${newId()}`, accountId: account.id, sku, kind: 'coins', amount: item.price, status: 'paid' });
    this.store.touch(account);
    return { ok: true, account, unlocked };
  }

  async createCheckout(account: Account, sku: string, origin: string): Promise<{ url: string; orderId: string }> {
    const item = findItem(sku);
    if (!item || item.kind !== 'stripe') throw new HttpError(400, 'unknown_item');
    if (!this.stripe) throw new HttpError(503, 'stripe_not_configured');
    const orderId = `ord_${newId()}`;
    const session = await this.stripe.checkout.sessions.create({
      mode: 'payment',
      line_items: [
        {
          quantity: 1,
          price_data: {
            currency: 'usd',
            unit_amount: item.price,
            product_data: { name: item.name, description: item.desc },
          },
        },
      ],
      client_reference_id: account.id,
      metadata: { orderId, sku, accountId: account.id },
      success_url: `${origin}/shop?paid=${orderId}`,
      cancel_url: `${origin}/shop?canceled=1`,
    });
    this.store.createOrder({
      id: orderId,
      accountId: account.id,
      sku,
      kind: 'stripe',
      amount: item.price,
      status: 'pending',
      extId: session.id,
    });
    return { url: session.url!, orderId };
  }

  /** Verifies the Stripe signature and fulfils checkout.session.completed once. */
  handleWebhook(raw: Buffer, signature: string | undefined): { fulfilled: boolean } {
    if (!this.stripe || !this.webhookSecret) throw new HttpError(503, 'stripe_not_configured');
    let event: Stripe.Event;
    try {
      event = this.stripe.webhooks.constructEvent(raw, signature ?? '', this.webhookSecret);
    } catch {
      throw new HttpError(400, 'bad_signature');
    }
    if (event.type !== 'checkout.session.completed') return { fulfilled: false };
    const session = event.data.object as Stripe.Checkout.Session;
    if (session.payment_status !== 'paid') return { fulfilled: false };
    const orderId = session.metadata?.orderId;
    return { fulfilled: orderId ? this.fulfil(orderId) : false };
  }

  /** Success page fallback: if the webhook is late, ask Stripe directly. */
  async confirm(orderId: string): Promise<boolean> {
    const order = this.store.getOrder(orderId);
    if (!order) throw new HttpError(404, 'unknown_order');
    if (order.status === 'paid') return true;
    const sessionId = order.extId;
    if (!this.stripe || !sessionId) return false;
    const session = await this.stripe.checkout.sessions.retrieve(sessionId);
    if (session.payment_status !== 'paid') return false;
    this.fulfil(orderId);
    return this.store.getOrder(orderId)?.status === 'paid';
  }

  private fulfil(orderId: string): boolean {
    const order = this.store.getOrder(orderId);
    if (!order || !this.store.markPaid(orderId)) return false;
    const account = this.store.byId(order.accountId);
    const item = findItem(order.sku);
    if (!account || !item) return false;
    account.coins += item.grantsCoins ?? 0;
    if (item.badge && !account.inventory.includes(item.sku)) {
      account.inventory.push(item.sku);
      account.equipped = item.badge;
    }
    grant(account, 'supporter');
    this.store.touch(account);
    return true;
  }
}

export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
