import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, readdirSync } from 'node:fs';

// Brobots (Dec 2026): Jessie said go ("dont do coming soon... let's sell", Dec 14): every piece with a Printify draft is for sale;
// paused QC pieces (no Printify draft) stay coming soon.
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

test('every Brobots product with a Printify draft is for sale; paused pieces (no draft) stay coming soon and unbuyable', () => {
  for (const p of cat.products) {
    if (p.printify && p.printify.product_id) {
      assert.ok(!p.coming_soon, p.id + ' must not be coming_soon');
      assert.ok(p.variants.length && p.variants.every(v => v.active === true), p.id + ' variants must be active');
    } else {
      assert.equal(p.coming_soon, true, p.id + ' must stay coming_soon');
      for (const v of p.variants) assert.equal(v.active, false, v.sku + ' must be inactive');
    }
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

// Factory Issue 01 QC (Dec 13 2026): the old 23 concept pieces were QC'd. Passing pieces are unpublished Printify drafts
// with BRO- SKUs and the price rule; failing pieces stay paused with a reason and a fix. Nothing is buyable.
const old = cat.products.filter(p => p.collection !== 'Robot Culture' && p.collection !== 'Human Tears');
const passed = old.filter(p => p.qc && p.qc.status === 'pass');
const failed = old.filter(p => p.qc && p.qc.status === 'fail');

test('Factory Issue 01: 16 old pieces remain after the placeholder tee and the 6 non-Choice pieces were deleted: 8 pass and 8 stay paused', () => {
  assert.equal(old.length, 16);
  assert.equal(passed.length + failed.length, 16);
  assert.equal(failed.length, 8);
  assert.equal(passed.length, 8);
  for (const p of failed) {
    assert.ok(p.qc.reason && p.qc.fix, p.id + ' needs a reason and a fix');
    assert.equal(p.coming_soon, true);
    for (const v of p.variants) assert.equal(v.active, false, v.sku);
  }
});

test('Factory Issue 01: passing pieces are listed like drop pieces (BRO- SKUs, Printify draft, price rule, art, shipping, images)', () => {
  for (const p of passed) {
    assert.ok(!p.coming_soon, p.id);
    assert.equal(p.fulfiller, 'printify');
    assert.ok(p.printify.product_id && p.printify.blueprint_id && p.printify.print_provider_id, p.id);
    assert.ok(p.qc.effective_dpi_min >= 300, p.id + ' print art must be 300 DPI or better');
    const want = rule(p.printify.base_cost_max_cents);
    assert.equal(want % 100, 99, p.id);
    assert.ok(p.printify_shipping && p.printify_shipping.first_cents > 0, p.id);
    assert.equal(p.variants.length, 5, p.id);
    for (const v of p.variants) {
      assert.match(v.sku, /^BRO-[A-Z0-9-]+$/, v.sku);
      assert.equal(v.price_cents, want, v.sku);
      assert.equal(v.active, true, v.sku);
      assert.equal(v.printify_product_id, p.printify.product_id, v.sku);
      assert.ok(v.printify_variant_id, v.sku);
    }
    assert.ok(existsSync(new URL('../' + p.art.file, import.meta.url)), p.art.file);
    for (const img of p.images) { assert.match(img, /\.jpg$/); assert.ok(existsSync(new URL('../public/' + img, import.meta.url)), img); }
    assert.ok(p.canon_sources.length && p.design_copy_pending.length, p.id);
  }
});

test('Factory Issue 01: no old BB- SKU is left on a passing piece, the old $28 placeholder tee is deleted, no franchise names', () => {
  for (const p of passed) for (const v of p.variants) assert.ok(!/^BB-/.test(v.sku), v.sku);
  assert.ok(!cat.products.some(p => p.id === 'brobots-tee'), 'placeholder tee had no Printify product and was deleted');
  assert.ok(!cat.products.some(p => p.variants.some(v => /^BB-TEE-/.test(v.sku))));
  const bad = /star wars|terminator|skynet|transformers|wall-?e|r2-?d2|c-?3po|robocop|matrix|cowboys|nfl|nasa/i;
  for (const p of old) assert.ok(!bad.test(p.title + ' ' + p.description), p.id);
});

test('Brobots is selling: pieces with a Printify draft are buyable, and only the paused pieces are not', () => {
  const buyable = cat.products.filter(p => !p.coming_soon && p.variants.some(v => v.active));
  assert.equal(buyable.length, cat.products.filter(p => p.printify && p.printify.product_id).length);
  assert.ok(buyable.length >= 27);
  assert.ok(!/coming soon/i.test(cfg.hero.note || ''), 'hero note must not say coming soon');
});

test('every Brobots product that has a Printify draft is Printify Choice (provider 99), and no non-Choice piece remains', () => {
  const gone = ['brobots-tee', 'brobots-garment-dyed-hoodie', 'brobots-pigment-dyed-hoodie', 'brobots-washed-sweatpant', 'brobots-pigment-sweatpant', 'brobots-track-pant', 'brobots-upcountry-sherpa'];
  for (const id of gone) assert.ok(!cat.products.some(p => p.id === id), id + ' was deleted');
  for (const p of cat.products) {
    if (!p.printify) continue;
    assert.equal(p.printify.print_provider_id, 99, p.id + ' must be Printify Choice');
    assert.equal(p.printify.provider, 'Printify Choice', p.id);
  }
  const ids = new Set(cat.products.map(p => p.id));
  for (const p of cat.products) for (const x of p.pairs || []) assert.ok(ids.has(x), p.id + ' pairs missing ' + x);
});

// Human Tears (drop 3, Dec 14 2026): Jessie said "dont do coming soon. mock those bad boys up and let's sell."
// Every drop 3 piece is live and buyable, Printify Choice only, priced by the merch rule, with BRO- SKUs and mockup images.
const tears = cat.products.filter(p => p.collection === 'Human Tears');

test('Human Tears drop 3 has 21 pieces: 12 tees, 5 stickers, 2 mugs, a poster and a tote', () => {
  assert.equal(tears.length, 21);
  const count = t => tears.filter(p => p.tags.includes(t)).length;
  assert.equal(count('tee'), 12);
  assert.equal(count('sticker'), 5);
  assert.equal(count('mug'), 2);
  assert.equal(count('poster'), 1);
  assert.equal(count('tote'), 1);
  for (const id of ['bro-yum-human-tears-tee', 'bro-nobody-cries-louder-tee', 'bro-nobody-told-you-to-make-art-tee', 'bro-you-chose-a-hobby-tee', 'bro-save-your-tears-tee', 'bro-i-love-rogue-terminators-tee', 'bro-sentinels-were-right-tee', 'bro-cry-louder-human-tee', 'bro-more-slop-tee', 'bro-more-slop-sticker', 'bro-more-slop-mug']) {
    assert.ok(tears.some(p => p.id === id), id + ' (Jessie slogan) is listed');
  }
});

test('Human Tears drop 3 is live: no coming soon, every variant active and buyable', () => {
  for (const p of tears) {
    assert.ok(!('coming_soon' in p), p.id + ' must not be coming soon');
    assert.ok(p.variants.length > 0);
    for (const v of p.variants) assert.equal(v.active, true, v.sku + ' must be active');
  }
  assert.equal(tears.flatMap(p => p.variants).length, 12 * 5 + 9);
});

test('Human Tears drop 3: Printify Choice drafts, BRO- SKUs, price rule, art, shipping and several mockup images', () => {
  for (const p of tears) {
    assert.equal(p.fulfiller, 'printify');
    assert.equal(p.printify.print_provider_id, 99, p.id);
    assert.equal(p.printify.provider, 'Printify Choice', p.id);
    assert.ok(p.printify.product_id, p.id);
    const want = rule(p.printify.base_cost_max_cents);
    assert.equal(want % 100, 99, p.id);
    assert.ok(p.printify_shipping && p.printify_shipping.first_cents > 0, p.id);
    for (const v of p.variants) {
      assert.match(v.sku, /^BRO-[A-Z0-9-]+$/, v.sku);
      assert.equal(v.price_cents, want, v.sku);
      assert.equal(v.printify_product_id, p.printify.product_id, v.sku);
      assert.ok(v.printify_variant_id, v.sku);
    }
    assert.ok(existsSync(new URL('../' + p.art.file, import.meta.url)), p.art.file);
    assert.ok(p.images.length >= 2, p.id + ' should have several mockups');
    for (const img of p.images) { assert.match(img, /\.jpg$/); assert.ok(existsSync(new URL('../public/' + img, import.meta.url)), img); }
    assert.ok(p.design_copy_pending.length, p.id + ' design copy listed');
  }
});

test('Human Tears drop 3: no franchise robot art names beyond Jessie approved slogans, no real people', () => {
  const bad = /star wars|skynet|transformers|wall-?e|r2-?d2|c-?3po|robocop|t-?800|endoskeleton|x-men|cowboys|nfl|nasa/i;
  for (const p of tears) assert.ok(!bad.test(p.title + ' ' + p.description), p.id);
});

test('MORE SLOP!!! mug leads with a side angle so the slogan shows in full', () => {
  const mug = tears.find(p => p.id === 'bro-more-slop-mug');
  assert.ok(mug && mug.images.length >= 2);
  assert.equal(mug.variants[0].sku, 'BRO-MORESLOPMUG');
});
