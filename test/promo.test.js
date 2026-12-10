import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { GET as buy } from '../api/buy.js';
import { POST as checkout, normalizeCode, findPromo } from '../api/checkout.js';
import { loadStore } from '../lib/store.js';

const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36';
const PROMO = 'promo_1Ul3NtFbLd9Fo05XC3mUpU3Z';
beforeEach(() => { process.env.STRIPE_SECRET_KEY = 'sk_test_local_only'; });
const mock = cap => async (url, init) => { cap.push(new URLSearchParams(init.body)); return new Response(JSON.stringify({ id: 'cs_test_x', url: 'https://checkout.stripe.com/c/pay/cs_test_x' }), { status: 200 }); };
const post = (body, q = '') => new Request('https://x/api/checkout' + q, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

test('FRIENDS+FOUNDERS: every spelling normalizes to the same code', () => {
  const { config } = loadStore();
  for (const s of ['FRIENDS+FOUNDERS', 'friends+founders', 'FRIENDS FOUNDERS', ' Friends-Founders ', 'friendsfounders']) {
    assert.equal(normalizeCode(s), 'FRIENDSFOUNDERS', s);
    assert.equal(findPromo(config, s)?.promotion_code, PROMO, s);
  }
  assert.equal(findPromo(config, 'NOPE'), null);
  assert.equal(findPromo(config, ''), null);
});

test('cart checkout with FRIENDS+FOUNDERS applies the promotion code as a discount (no Stripe code box)', async () => {
  const cap = [];
  const r = await checkout(post({ items: [{ sku: 'FP-2OZ', quantity: 1 }, { sku: 'FPO-TEE-18100', quantity: 1 }], promo_code: 'FRIENDS+FOUNDERS' }), { fetchImpl: mock(cap) });
  assert.equal(r.status, 200);
  assert.equal(cap[0].get('discounts[0][promotion_code]'), PROMO);
  assert.equal(cap[0].get('metadata[promo_code]'), 'FRIENDS+FOUNDERS');
  assert.equal(cap[0].get('allow_promotion_codes'), null);
});

test('no code: Stripe shows its promotion code box; bad code: 400 and no session', async () => {
  const cap = [];
  await checkout(post({ items: [{ sku: 'FP-2OZ', quantity: 1 }] }), { fetchImpl: mock(cap) });
  assert.equal(cap[0].get('allow_promotion_codes'), 'true');
  assert.equal(cap[0].get('discounts[0][promotion_code]'), null);
  const cap2 = [];
  const r = await checkout(post({ items: [{ sku: 'FP-2OZ', quantity: 1 }], promo_code: 'FREESTUFF' }), { fetchImpl: mock(cap2) });
  assert.equal(r.status, 400);
  assert.equal(cap2.length, 0);
});

test('free sample alone: code is not applied (nothing to discount), $5 shipping stays', async () => {
  const cap = [];
  await checkout(post({ items: [{ sku: 'FP-SAMPLE', quantity: 1 }], promo_code: 'FRIENDS+FOUNDERS' }), { fetchImpl: mock(cap) });
  assert.equal(cap[0].get('discounts[0][promotion_code]'), null);
  assert.equal(cap[0].get('shipping_options[0][shipping_rate_data][fixed_amount][amount]'), '500');
});

test('buy link ?code=FRIENDS+FOUNDERS (plus decodes to space) pre-applies; unknown code is ignored', async () => {
  const a = [];
  await buy(new Request('https://x/api/buy?sku=FP-2OZ&code=FRIENDS+FOUNDERS', { headers: { 'user-agent': UA } }), { fetchImpl: mock(a) });
  assert.equal(a[0].get('discounts[0][promotion_code]'), PROMO);
  const b = [];
  await buy(new Request('https://x/api/buy?sku=FP-2OZ&code=junk', { headers: { 'user-agent': UA } }), { fetchImpl: mock(b) });
  assert.equal(b[0].get('discounts[0][promotion_code]'), null);
  assert.equal(b[0].get('allow_promotion_codes'), 'true');
});

test('brands without codes (Brobots) do not get the Stripe code box', async () => {
  const { catalog } = loadStore('brobots');
  const v = catalog.products.flatMap(p => p.variants).find(x => x.active !== false);
  if (!v) return;
  const cap = [];
  await checkout(post({ items: [{ sku: v.sku, quantity: 1 }] }, '?brand=brobots'), { fetchImpl: mock(cap) });
  if (cap.length) assert.equal(cap[0].get('allow_promotion_codes'), null);
});

// ---------- webhook payloads from our 2018-07-27 endpoint carry the ship-to in session.shipping ----------
import { buildOrderFromSession } from '../lib/orders.js';
test('order ship-to is read from session.shipping (old API version), not the billing address', async () => {
  const li = async () => new Response(JSON.stringify({ data: [{ description: 'Fruity Puppy Original - 2 oz', quantity: 1, amount_total: 2999, amount_discount: 3000, price: { metadata: { sku: 'FP-2OZ' } } }] }), { status: 200 });
  const order = await buildOrderFromSession({
    id: 'cs_test_ship2018', mode: 'payment', payment_status: 'paid', amount_total: 2999, amount_subtotal: 5999, currency: 'usd',
    total_details: { amount_discount: 3000, amount_shipping: 0, amount_tax: 0 }, metadata: { brand: '', promo_code: 'FRIENDS+FOUNDERS' },
    customer_details: { email: 'a@example.com', name: 'Bill Payer', address: { line1: '1 Billing St', city: 'Hilo', state: 'HI', postal_code: '96720', country: 'US' } },
    shipping: { name: 'Ship Receiver', address: { line1: '2 Shipping Rd', city: 'Scottsdale', state: 'AZ', postal_code: '85251', country: 'US' } },
  }, { stripeKey: 'sk_test_local_only', fetchImpl: li });
  assert.equal(order.shipping.name, 'Ship Receiver');
  assert.equal(order.shipping.address.line1, '2 Shipping Rd');
  assert.equal(order.amount_discount_cents, 3000);
  assert.equal(order.promo_code, 'FRIENDS+FOUNDERS');
});
