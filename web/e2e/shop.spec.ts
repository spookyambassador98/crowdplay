import Stripe from 'stripe';
import { test, expect, API, token } from './fixtures';

test('redeem a badge with coins, see it on the account', async ({ page }) => {
  await page.goto('/shop');
  await expect(page.getByTestId('shop-coins')).toHaveText('250');
  await expect(page.getByTestId('redeem-badge-gem')).toBeDisabled();
  await page.getByTestId('redeem-badge-bolt').click();
  await expect(page.getByTestId('shop-notice')).toContainText('Bolt badge is yours');
  await expect(page.getByTestId('shop-coins')).toHaveText('50');
  await expect(page.getByTestId('redeem-badge-bolt')).toHaveText('Owned');
  await expect(page.getByTestId('toast')).toContainText('Collector');
  await page.goto('/account');
  await expect(page.getByTestId('account-name')).toContainText('⚡');
  await expect(page.getByTestId('orders')).toContainText('badge-bolt');
});

test('Stripe test checkout: redirect, signed webhook, coins credited once', async ({ page, request }) => {
  await page.goto('/shop');
  await expect(page.getByTestId('shop-coins')).toHaveText('250');
  // stripe-mock returns a fixed checkout.stripe.com URL; stand in for the hosted page.
  await page.route('https://checkout.stripe.com/**', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<h1>Stripe Checkout (test stand-in)</h1>' }),
  );
  // Read the order id from the API response before the page navigates to Stripe.
  let orderId = '';
  await page.route('**/api/checkout', async (route) => {
    const res = await route.fetch();
    orderId = (await res.json()).orderId;
    await route.fulfill({ response: res });
  });
  await page.getByTestId('buy-pack-small').click();
  await expect(page.getByRole('heading', { name: /Stripe Checkout/ })).toBeVisible();
  expect(orderId).toMatch(/^ord_/);

  // Stripe calls the webhook when the test payment succeeds. Sign it like Stripe does.
  const payload = JSON.stringify({
    id: 'evt_e2e',
    object: 'event',
    type: 'checkout.session.completed',
    data: { object: { id: 'cs_e2e', object: 'checkout.session', payment_status: 'paid', metadata: { orderId } } },
  });
  const sig = Stripe.webhooks.generateTestHeaderString({ payload, secret: 'whsec_e2e' });
  const post = () => request.post(`${API}/api/stripe/webhook`, { data: payload, headers: { 'stripe-signature': sig, 'content-type': 'application/json' } });
  expect((await (await post()).json()).fulfilled).toBe(true);
  expect((await (await post()).json()).fulfilled).toBe(false); // retried delivery is a no-op

  const bad = await request.post(`${API}/api/stripe/webhook`, { data: payload, headers: { 'stripe-signature': 't=1,v1=forged' } });
  expect(bad.status()).toBe(400);

  await page.goto(`/shop?paid=${orderId}`);
  await expect(page.getByTestId('shop-notice')).toContainText('Payment confirmed');
  await expect(page.getByTestId('shop-coins')).toHaveText('1,750');

  const me = await request.get(`${API}/api/me`, { headers: { authorization: `Bearer ${await token(page)}` } });
  const body = await me.json();
  expect(body.account.achievements).toContain('supporter');
  expect(body.orders[0]).toMatchObject({ sku: 'pack-small', status: 'paid' });
});

test('canceled checkout says nothing was charged', async ({ page }) => {
  await page.goto('/shop?canceled=1');
  await expect(page.getByTestId('shop-notice')).toContainText('Nothing was charged');
});
