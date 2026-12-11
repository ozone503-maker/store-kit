import { loadStore } from '../lib/store.js';
import { json } from '../lib/http.js';
import { rateLimit } from '../lib/rate.js';
import { printifyShippingCents } from '../lib/printify-shipping.js';

const DEFAULT_MAX_QTY = 20;
const MAX_LINES = 50;
export const MIXED_CART_ERROR = 'The Fridge Club checks out on its own. Check out your other items first, then join the club.';
const intervalKey = p => `${p.subscription.interval || 'month'}:${p.subscription.interval_count || 1}`;
export const isSubscriptionCart = lines => lines.some(l => l.product.subscription);

// Redirects are built on the server from the brand's allowed_origins only.
// The client may hint which allowed origin and whether the store is mounted at /store.
export function redirectUrls(config, brand, hint) {
  const allowed = config.allowed_origins || [];
  // Brands mounted on their own site live under /store. A direct shop on this
  // deployment sets mount_path to "" so a rejected hint returns to the Vercel
  // origin root. /store on that origin 404s, and so does the brand's own site
  // when it only links here instead of mounting the store.
  let origin = allowed[0];
  let base = config.mount_path === '' ? '' : '/store';
  try {
    const u = new URL(hint);
    if (allowed.includes(u.origin)) {
      origin = u.origin;
      base = (u.pathname === '/store' || u.pathname.startsWith('/store/')) ? '/store' : '';
    }
  } catch {}
  const q = brand ? `?brand=${encodeURIComponent(brand)}` : '';
  const sep = q ? '&' : '?';
  return {
    success_url: `${origin}${base}/confirmation${q}${sep}session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${origin}${base}/cart${q}`,
  };
}

// Promo codes live in the brand config (checkout.codes), keyed by the normalized code: upper case,
// letters and digits only. So FRIENDS+FOUNDERS, friends founders ('+' becomes a space in URLs) and
// FRIENDS-FOUNDERS (Stripe codes cannot contain '+') all match FRIENDSFOUNDERS.
export const normalizeCode = s => String(s ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
export function findPromo(config, input) {
  const key = normalizeCode(input);
  if (!key) return null;
  const entry = config.checkout?.codes?.[key];
  return entry?.promotion_code ? { key, ...entry } : null;
}
// Botanical = Fruity Puppy skin products (type "Skincare"): the 2 oz jar, The Fridge Club, Face Juice, sample...
export const isBotanical = product => product?.type === 'Skincare';
export function promoEligibleLines(lines, promo) {
  if (!promo) return 0;
  const botanicalOnly = promo.eligible === 'botanical';
  return lines.reduce((n, l) => n + ((!botanicalOnly || isBotanical(l.product)) ? (l.variant.price_cents || 0) * l.quantity : 0), 0);
}
const hasCodes = config => !!(config.checkout?.promo_codes && Object.keys(config.checkout?.codes || {}).length);

export function validateItems(body, catalog, maxQty) {
  const items = body && Array.isArray(body.items) ? body.items : null;
  if (!items || !items.length) return { error: 'Cart is empty' };
  if (items.length > MAX_LINES) return { error: 'Too many items' };
  const merged = new Map();
  for (const item of items) {
    const sku = typeof item?.sku === 'string' ? item.sku : '';
    const qty = item?.quantity === undefined ? 1 : item.quantity;
    if (!Number.isInteger(qty) || qty < 1) return { error: 'Invalid quantity' };
    let found = null;
    for (const p of catalog.products) {
      const v = p.variants.find(x => x.sku === sku);
      if (v) { found = { product: p, variant: v }; break; }
    }
    if (!found || found.variant.active === false) return { error: 'An item in your cart is no longer available' };
    const total = (merged.get(sku)?.quantity || 0) + qty;
    if (total > maxQty) return { error: `Maximum ${maxQty} per item` };
    merged.set(sku, { ...found, quantity: total });
  }
  const lines = [...merged.values()];
  // A subscription (The Fridge Club) is its own Stripe Checkout in subscription mode; one-time items
  // and different billing intervals cannot share it.
  const subs = lines.filter(l => l.product.subscription);
  if (subs.length && (subs.length !== lines.length || new Set(subs.map(l => intervalKey(l.product))).size > 1)) {
    return { error: MIXED_CART_ERROR };
  }
  return { lines };
}

export async function POST(request, { fetchImpl = fetch, printifyFetchImpl = fetchImpl } = {}) {
  const limited = rateLimit(request, { limit: 20 });
  if (limited) return limited;

  const stripeKey = process.env.STRIPE_SECRET_KEY;
  if (!stripeKey) return json({ error: 'Checkout is unavailable right now' }, 503);

  let body;
  try { body = await request.json(); } catch { return json({ error: 'Bad JSON' }, 400); }

  const brand = new URL(request.url).searchParams.get('brand') || undefined;
  let store;
  try { store = loadStore(brand); } catch { return json({ error: 'Unknown store' }, 400); }
  const { config, catalog } = store;

  const check = validateItems(body, catalog, config.cart?.max_qty_per_item || DEFAULT_MAX_QTY);
  if (check.error) return json({ error: check.error }, 400);

  let promo = null;
  if (typeof body.promo_code === 'string' && normalizeCode(body.promo_code)) {
    promo = findPromo(config, body.promo_code);
    if (!promo) return json({ error: "That promo code isn't valid" }, 400);
  }

  const result = await createStripeSession({ lines: check.lines, config, brand, hint: body.success_url, promo, stripeKey, fetchImpl, printifyFetchImpl });
  if (result.error) return json({ error: result.error }, result.status);
  return json({ url: result.url, id: result.id });
}

// Builds and creates the Stripe Checkout session. Shared by the cart (POST /api/checkout)
// and the direct-buy link (GET /buy/<sku>) so both charge, ship and label lines identically.
export async function createStripeSession({ lines, config, brand, hint, promo = null, stripeKey, fetchImpl = fetch, printifyFetchImpl = fetchImpl }) {
  const urls = redirectUrls(config, brand, hint);
  const params = new URLSearchParams();
  const subscription = isSubscriptionCart(lines);
  // Subscriptions charge the first period at signup; renewals arrive as invoice.paid (lib/orders.js).
  params.set('mode', subscription ? 'subscription' : 'payment');
  params.set('success_url', urls.success_url);
  params.set('cancel_url', urls.cancel_url);
  params.set('automatic_tax[enabled]', 'false');
  params.set('shipping_address_collection[allowed_countries][0]', 'US');
  params.set('phone_number_collection[enabled]', 'true'); // the 3PL and carriers need a phone number
  params.set('metadata[brand]', brand || '');
  // Fruity Puppy marketing opt-in (never for Brobots/Kudoken), defaults to NO.
  // Stripe's own promotions checkbox needs the Checkout terms accepted in the Stripe dashboard
  // (Settings > Checkout); until then, set CHECKOUT_PROMO_CONSENT unset and use a dropdown defaulting to "No thanks".
  if (!brand) {
    if (process.env.CHECKOUT_PROMO_CONSENT === 'stripe') {
      params.set('consent_collection[promotions]', 'auto');
    } else if (process.env.CHECKOUT_PROMO_CONSENT === 'dropdown') {
      params.set('custom_fields[0][key]', 'fp_emails');
      params.set('custom_fields[0][type]', 'dropdown');
      params.set('custom_fields[0][label][type]', 'custom');
      params.set('custom_fields[0][label][custom]', 'Fruity Puppy emails? Unsubscribe anytime.');
      params.set('custom_fields[0][optional]', 'true');
      params.set('custom_fields[0][dropdown][default_value]', 'no');
      params.set('custom_fields[0][dropdown][options][0][label]', 'No thanks');
      params.set('custom_fields[0][dropdown][options][0][value]', 'no');
      params.set('custom_fields[0][dropdown][options][1][label]', 'Yes, send me skin news');
      params.set('custom_fields[0][dropdown][options][1][value]', 'yes');
    }
  }

  let shippingCents = 0;
  lines.forEach(({ product, variant, quantity }, i) => {
    const prefix = `line_items[${i}]`;
    if (variant.stripe_price_id) {
      params.set(`${prefix}[price]`, variant.stripe_price_id);
    } else {
      params.set(`${prefix}[price_data][currency]`, config.currency || 'usd');
      if (product.stripe_product_id) {
        // Botanical products use one stable Stripe product (same name as before) so a coupon limited with
        // applies_to can find them. Inline product_data would mint a new product on every checkout.
        params.set(`${prefix}[price_data][product]`, product.stripe_product_id);
      } else {
        params.set(`${prefix}[price_data][product_data][name]`, `${product.title} - ${variant.title}`);
        params.set(`${prefix}[price_data][product_data][metadata][sku]`, variant.sku);
      }
      params.set(`${prefix}[price_data][unit_amount]`, String(variant.price_cents));
      if (product.checkout_note && !product.stripe_product_id) params.set(`${prefix}[price_data][product_data][description]`, product.checkout_note);
      if (product.subscription) {
        params.set(`${prefix}[price_data][recurring][interval]`, product.subscription.interval || 'month');
        params.set(`${prefix}[price_data][recurring][interval_count]`, String(product.subscription.interval_count || 1));
      }
    }
    params.set(`${prefix}[quantity]`, String(quantity));
    params.set(`${prefix}[metadata][sku]`, variant.sku);
    if (product.fixed_shipping_cents) shippingCents = Math.max(shippingCents, product.fixed_shipping_cents);
  });

  if (subscription) {
    // Copied onto the subscription and every renewal invoice so renewals can be booked as orders.
    params.set('subscription_data[metadata][brand]', brand || '');
    params.set('subscription_data[metadata][skus]', lines.map(l => `${l.variant.sku}:${l.quantity}`).join(','));
  }

  // A site-applied code (cart field or ?code= on a buy link) goes on as a Stripe discount. Otherwise, when the
  // brand has codes, Stripe's own "Add promotion code" box is shown. Stripe allows only one of the two.
  // Discounts never touch shipping. A $0 cart (free sample) skips the code: nothing to discount.
  // A code marked eligible:"botanical" (FRIENDS+FOUNDERS, Jessie Dec 10 2026: "no discount on merch, only
  // botanical products") points at a Stripe coupon limited with applies_to to the botanical Stripe products.
  // It is attached only when the cart has a paid botanical line; a merch-only cart gets no discount.
  const eligible = promoEligibleLines(lines, promo);
  if (promo && eligible > 0) {
    params.set('discounts[0][promotion_code]', promo.promotion_code);
    params.set('metadata[promo_code]', promo.label || promo.key);
  } else if (hasCodes(config) && config.checkout?.stripe_code_box !== false) {
    // Stripe's own "Add promotion code" box. Off for Fruity Puppy: it would accept the old unrestricted
    // FRIENDS-FOUNDERS code, which discounts merch too.
    params.set('allow_promotion_codes', 'true');
  }

  // Merch (fulfiller "printify") is drop shipped and Printify bills us for shipping, so the customer pays Printify's
  // rate for the merch in the cart (lib/printify-shipping.js). Added on top of any fixed shipping (the free sample's $5).
  // Botanicals and everything else are unchanged. Shipping is never discounted.
  if (!subscription) {
    const merch = await printifyShippingCents(lines, { fetchImpl: printifyFetchImpl });
    if (merch.error) return { error: merch.error, status: 503 };
    shippingCents += merch.cents;
  }

  if (shippingCents) {
    params.set('shipping_options[0][shipping_rate_data][type]', 'fixed_amount');
    params.set('shipping_options[0][shipping_rate_data][fixed_amount][amount]', String(shippingCents));
    params.set('shipping_options[0][shipping_rate_data][fixed_amount][currency]', 'usd');
    params.set('shipping_options[0][shipping_rate_data][display_name]', 'Shipping');
  }

  let res, session;
  try {
    res = await fetchImpl('https://api.stripe.com/v1/checkout/sessions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${stripeKey}`, 'Content-Type': 'application/x-www-form-urlencoded' },
      body: params.toString(),
    });
    session = await res.json();
  } catch {
    return { error: 'Checkout is unavailable right now', status: 502 };
  }
  if (!res.ok) {
    console.error('Stripe checkout error', session?.error?.type, session?.error?.code, session?.error?.param, String(session?.error?.message || '').slice(0, 300));
    return { error: 'Checkout could not be started', status: 502 };
  }
  return { url: session.url, id: session.id };
}
