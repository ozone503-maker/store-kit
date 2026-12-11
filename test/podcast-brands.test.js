import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, statSync } from 'node:fs';
import { GET as catalog } from '../api/catalog.js';
import { POST as checkout, redirectUrls } from '../api/checkout.js';
import { GET as buy } from '../api/buy.js';
import { loadStore } from '../lib/store.js';

process.env.STRIPE_SECRET_KEY ||= 'sk_test_local_only';
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36';
const KEYS = ['tee', 'long-sleeve', 'hoodie-beach', 'hoodie-kilauea', 'hoodie-mauna-kea', 'blanket'];
const PRICES = { tee: 1799, 'long-sleeve': 2699, 'hoodie-beach': 4200, 'hoodie-kilauea': 2999, 'hoodie-mauna-kea': 5699, blanket: 4500 };
const VERCEL = 'https://fruity-puppy-store.vercel.app';

function expectBrand(slug, { prefix, home, accent, images }) {
  const { config, catalog: cat } = loadStore(slug);
  assert.equal(config.home, home);
  assert.equal(config.theme.accent, accent);
  assert.equal(config.mount_path, '');
  assert.deepEqual(config.allowed_origins, [VERCEL]);
  assert.equal(cat.products.length, 6);
  assert.deepEqual(cat.products.map(p => p.id), KEYS.map(k => `${slug}-${k}`));
  for (const p of cat.products) {
    const key = p.id.slice(slug.length + 1);
    assert.equal(p.coming_soon, true, p.id);
    assert.equal(p.fulfiller, 'printify', p.id);
    assert.equal(p.collection, 'Standard', p.id);
    assert.equal(p.variants.length, 2, p.id);
    assert.equal(p.images.length, images, p.id);
    for (const v of p.variants) {
      assert.equal(v.active, false, v.sku);
      assert.equal(v.price_cents, PRICES[key], v.sku);
      assert.ok(v.sku.startsWith(prefix + '-'), v.sku);
      assert.equal(v.printify_product_id, undefined, v.sku);
      assert.equal(v.printify_variant_id, undefined, v.sku);
    }
  }
}

test('How Bout Wow is a pre-launch 6-item catalog with the shield logo', () => {
  expectBrand('howboutwow', { prefix: 'HBW', home: 'https://www.howboutwow.com/', accent: '#003594', images: 1 });
  const { config, catalog: cat } = loadStore('howboutwow');
  assert.equal(config.theme.ink, '#0e1a2c');
  assert.equal(config.logo, 'img/howboutwow/logo.png');
  assert.ok(cat.products.every(p => p.images[0] === 'img/howboutwow/logo.webp'));
  for (const file of ['public/img/howboutwow/logo.png', 'public/img/howboutwow/logo.webp']) {
    assert.ok(existsSync(file) && statSync(file).size > 10000, file);
  }
  assert.ok(statSync('public/img/howboutwow/logo.png').size > 500000);
});

test('The Noll Road is a pre-launch 6-item catalog with the podcast logo', () => {
  expectBrand('nollroad', { prefix: 'TNR', home: 'https://www.thenollroad.com/', accent: '#FFB612', images: 1 });
  const { config, catalog: cat } = loadStore('nollroad');
  assert.equal(config.theme.paper, '#111111');
  assert.equal(config.theme.on_accent, '#14120b');
  assert.equal(config.logo, 'img/nollroad/logo.png');
  assert.ok(cat.products.every(p => p.images[0] === 'img/nollroad/logo.webp'));
  assert.ok(cat.products.every(p => !/logo is not|no logo/i.test(p.description)));
  for (const file of ['public/img/nollroad/logo.png', 'public/img/nollroad/logo.webp']) {
    assert.ok(existsSync(file) && statSync(file).size > 10000, file);
  }
});

test('catalog publishes home, theme, and coming-soon for both podcasts', async () => {
  for (const [slug, home, accent] of [
    ['howboutwow', 'https://www.howboutwow.com/', '#003594'],
    ['nollroad', 'https://www.thenollroad.com/', '#FFB612'],
    ['brobots', 'https://brobots.space/', '#0ea5e9'],
    ['kudoken', 'https://kudoken.space/', '#3b82f6'],
  ]) {
    const d = await (await catalog(new Request(`https://x/api/catalog?brand=${slug}`))).json();
    assert.equal(d.store.home, home, slug);
    assert.equal(d.store.theme.accent, accent, slug);
    if (slug === 'howboutwow' || slug === 'nollroad') {
      assert.equal(d.products.length, 6, slug);
      assert.ok(d.products.every(p => p.coming_soon && p.variants.every(v => v.available === false)), slug);
    }
  }
});

test('Stripe success and cancel stay on the Vercel shop, not the podcast site', () => {
  for (const slug of ['howboutwow', 'nollroad']) {
    const { config } = loadStore(slug);
    const hint = `${VERCEL}/confirmation?brand=${slug}&session_id={CHECKOUT_SESSION_ID}`;
    const urls = redirectUrls(config, slug, hint);
    assert.equal(urls.success_url, `${VERCEL}/confirmation?brand=${slug}&session_id={CHECKOUT_SESSION_ID}`);
    assert.equal(urls.cancel_url, `${VERCEL}/cart?brand=${slug}`);
    const bounced = redirectUrls(config, slug, `https://www.${slug === 'howboutwow' ? 'howboutwow' : 'thenollroad'}.com/store/confirmation`);
    assert.equal(bounced.success_url, `${VERCEL}/confirmation?brand=${slug}&session_id={CHECKOUT_SESSION_ID}`);
    assert.equal(bounced.cancel_url, `${VERCEL}/cart?brand=${slug}`);
    assert.ok(!bounced.success_url.includes('/store/'));
  }
});

test('pre-launch podcast SKUs cannot be checked out or bought', async () => {
  const boom = () => { throw new Error('must not call Stripe'); };
  for (const [slug, sku, id] of [
    ['howboutwow', 'HBW-TEE-NAVY', 'howboutwow-tee'],
    ['nollroad', 'TNR-BLANK-GOLD', 'nollroad-blanket'],
  ]) {
    const res = await checkout(new Request(`https://x/api/checkout?brand=${slug}`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ items: [{ sku, quantity: 1 }], success_url: `${VERCEL}/confirmation?brand=${slug}` }),
    }), { fetchImpl: boom });
    assert.equal(res.status, 400, sku);
    const r = await buy(new Request(`${VERCEL}/api/buy?sku=${sku}&brand=${slug}`, { headers: { 'user-agent': UA } }), { fetchImpl: boom });
    assert.equal(r.status, 303, sku);
    assert.equal(r.headers.get('location'), `${VERCEL}/product/${id}?brand=${slug}`);
  }
});

test('storefront reads home and theme from the catalog, not only Brobots and Kudoken', async () => {
  const files = ['public/cart.js', 'public/index.html', 'public/confirmation/index.html'];
  const { readFileSync } = await import('node:fs');
  for (const file of files) {
    const src = readFileSync(new URL('../' + file, import.meta.url), 'utf8');
    assert.match(src, /store\.home/, file);
    assert.match(src, /applyBrandTheme/, file);
  }
});
