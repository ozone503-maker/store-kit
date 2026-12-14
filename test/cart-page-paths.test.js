import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// Regression: the cart page loaded ../cart.js and ../store.css. Served at /store/cart (no trailing slash, the URL the
// "View cart" link uses) the browser resolves ../ against /, so brobots.space asked for /cart.js, got 404, and the
// cart page showed an empty cart. The page must pick /store or / from its own path instead.
const html = readFileSync(new URL('../public/cart/index.html', import.meta.url), 'utf8');

test('cart page does not load cart.js or store.css through a relative ../ path', () => {
  assert.ok(!/(src|href)="\.\.\/(cart\.js|store\.css)"/.test(html));
});

test('cart page script and stylesheet resolve under /store, at the root, with or without a trailing slash', () => {
  const exprs = [...html.matchAll(/\(location\.pathname\.indexOf\('\/store'\)===0\?'\/store':''\)/g)];
  assert.ok(exprs.length >= 2, 'cart.js and store.css both use the base-aware path');
  assert.match(html, /\/cart\.js/);
  assert.match(html, /\/store\.css/);
  const base = path => (path.indexOf('/store') === 0 ? '/store' : '');
  const cases = {
    '/store/cart': '/store',
    '/store/cart/': '/store',
    '/cart': '',
    '/cart/': '',
  };
  for (const [path, want] of Object.entries(cases)) assert.equal(base(path), want, path);
  // what the browser would request for each page URL
  assert.equal(base('/store/cart') + '/cart.js', '/store/cart.js');
  assert.equal(base('/cart') + '/cart.js', '/cart.js');
});
