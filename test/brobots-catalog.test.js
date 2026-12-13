import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, readdirSync } from 'node:fs';

// Brobots drop (Dec 2026): every Robot Culture piece stays coming soon with checkout off until Jessie says go,
// SKUs are BRO-, prices follow the merch rule, and the brand has no Stripe key of its own.
const read = p => JSON.parse(readFileSync(new URL('../' + p, import.meta.url), 'utf8'));
const cat = read('store/brands/brobots/catalog.json');
const cfg = read('store/brands/brobots/config.json');
const drop = cat.products.filter(p => p.collection === 'Robot Culture');
const rule = c => { const x = c * 1.25 / 100; let n = Math.floor(x) + 0.99; if (n + 1e-9 < x) n += 1; return Math.round(n * 100); };

test('Robot Culture drop has at least 19 pieces and the MY BOTS HAVE BOTS tee leads the catalog', () => {
  assert.ok(drop.length >= 19);
  assert.equal(cat.products[0].id, 'bro-my-bots-have-bots-tee');
});

test('every Brobots product is coming soon with no purchasable variant', () => {
  for (const p of cat.products) {
    assert.equal(p.coming_soon, true, p.id + ' must be coming_soon');
    for (const v of p.variants) assert.equal(v.active, false, v.sku + ' must be inactive');
  }
});

test('drop SKUs are BRO- and unique across every brand', () => {
  const seen = new Map();
  for (const dir of ['', ...readdirSync(new URL('../store/brands', import.meta.url)).map(b => 'brands/' + b + '/')]) {
    const c = read('store/' + dir + 'catalog.json');
    for (const p of c.products) for (const v of p.variants) {
      assert.ok(!seen.has(v.sku), 'duplicate SKU ' + v.sku);
      seen.set(v.sku, p.id);
    }
  }
  for (const p of drop) for (const v of p.variants) assert.match(v.sku, /^BRO-[A-Z0-9-]+$/);
});

test('drop prices are max variant cost x 1.25 rounded up to .99, one price per piece', () => {
  for (const p of drop) {
    const want = rule(p.printify.base_cost_max_cents);
    assert.equal(want % 100, 99, p.id);
    for (const v of p.variants) assert.equal(v.price_cents, want, v.sku);
  }
});

test('drop pieces are Printify drafts with ids, saved shipping, art and an image on disk', () => {
  for (const p of drop) {
    assert.equal(p.fulfiller, 'printify');
    assert.match(p.printify.status, /unpublished/);
    assert.ok(p.printify_shipping && p.printify_shipping.first_cents > 0, p.id);
    for (const v of p.variants) assert.ok(v.printify_product_id && v.printify_variant_id, v.sku);
    assert.ok(existsSync(new URL('../' + p.art.file, import.meta.url)), p.art.file);
    for (const img of p.images) assert.ok(existsSync(new URL('../public/' + img, import.meta.url)), img);
  }
});

test('Brobots uses the shared Stripe key: no brand-level Stripe override', () => {
  assert.ok(!/stripe_(secret|key|account)|STRIPE_/i.test(JSON.stringify(cfg)));
  assert.ok(!/BRO_?BOTS|BROBOTS/i.test(Object.keys(process.env).filter(k => /STRIPE/.test(k)).join(',')));
});

test('no third-party franchise names in the drop copy', () => {
  const bad = /star wars|terminator|skynet|transformers|wall-?e|r2-?d2|c-?3po|robocop|matrix|cowboys|nfl|nasa/i;
  for (const p of drop) assert.ok(!bad.test(p.title + ' ' + p.description + ' ' + p.design_copy_pending.join(' ')), p.id);
});
