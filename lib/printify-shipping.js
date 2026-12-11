import { PrintifyClient } from './printify.js';

// Merch is drop shipped by Printify, and Printify bills the shop for the shipping, so checkout charges the customer
// Printify's shipping (Jessie, Dec 10 2026). Botanicals, skin cream and anything not fulfilled by Printify are
// untouched: their shipping behavior stays whatever checkout already did.
//
// Preferred: ask Printify for the live rate for the cart (POST /shops/{id}/orders/shipping.json). Printify's US
// rates do not depend on the state (checked for AZ, HI, AK, NY), so the quote needs only country US and can be made
// before Stripe collects the address; checkout only ships to the US.
// Fallback (Printify down, token missing): the US shipping profile saved on each product as `printify_shipping`
// (first item + additional items), the same numbers Printify publishes per print provider.
// The token is read on the server only and never reaches the browser or the Stripe session.

export const SHIP_COUNTRY = 'US';
// Printify adds a flat 40 cents once per order on top of the profile rates (seen live: sticker profile 459 -> 499,
// mug 729 -> 769, sticker + mug 1228 = 459 + 729 + 40). Items from different products ship as separate parcels.
export const ORDER_HANDLING_CENTS = 40;

export const isPrintifyLine = l => l.product?.fulfiller === 'printify';
const hasIds = l => !!(l.variant.printify_product_id && l.variant.printify_variant_id);

// Profile estimate for lines, in cents: per product, first item + (quantity - 1) additional items, plus the handling fee.
export function estimateFromProfiles(lines) {
  const per = new Map();
  for (const l of lines) {
    const s = l.product.printify_shipping;
    if (!s) return null;
    const cur = per.get(l.product.id) || { s, qty: 0 };
    cur.qty += l.quantity; per.set(l.product.id, cur);
  }
  if (!per.size) return 0;
  let total = ORDER_HANDLING_CENTS;
  for (const { s, qty } of per.values()) total += s.first_cents + (qty - 1) * s.additional_cents;
  return total;
}

// Returns { cents, source: 'printify' | 'profile' | 'none' } or { error }.
// `lines` are the validated cart lines ({ product, variant, quantity }). Non-Printify lines are ignored here.
export async function printifyShippingCents(lines, { fetchImpl = fetch, env = process.env } = {}) {
  const merch = lines.filter(isPrintifyLine);
  if (!merch.length) return { cents: 0, source: 'none' };
  const priceable = merch.filter(l => hasIds(l) || l.product.printify_shipping);
  if (!priceable.length) return { cents: 0, source: 'none' }; // no Printify data for these items: leave shipping as it was

  const live = priceable.every(hasIds);
  if (live && env.PRINTIFY_TOKEN && env.PRINTIFY_SHOP_ID) {
    try {
      const client = new PrintifyClient({ token: env.PRINTIFY_TOKEN, shopId: env.PRINTIFY_SHOP_ID, fetchImpl, timeoutMs: 8000 });
      const rates = await client.shippingRates(
        priceable.map(l => ({ product_id: l.variant.printify_product_id, variant_id: l.variant.printify_variant_id, quantity: l.quantity })),
        { country: SHIP_COUNTRY },
      );
      const cents = rates?.standard;
      if (Number.isInteger(cents) && cents >= 0) return { cents, source: 'printify' };
    } catch (e) {
      console.error('Printify shipping quote failed, using saved profiles', String(e?.message || e).slice(0, 200));
    }
  }
  const cents = estimateFromProfiles(priceable);
  if (cents === null) return { error: 'Shipping for these items is unavailable right now. Please try again in a minute.' };
  return { cents, source: 'profile' };
}
