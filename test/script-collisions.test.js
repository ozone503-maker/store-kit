import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { GET as product } from '../api/product.js';

// Regression: the storefront and product pages declare top-level `const BASE`, `params`, `brandQ`, `money`... in
// inline scripts and then load cart.js, which declared the same names. Two classic scripts in one page share one
// global lexical scope, so the second one died with "Identifier 'BASE' has already been declared" and Add to cart
// did nothing. This runs every page's inline scripts plus cart.js in ONE shared context, like a browser does.
const deep = () => { // stands in for any DOM object: every property, call and construct returns another stub
  const f = function () {};
  const p = new Proxy(f, {
    get: (_, k) => k === Symbol.toPrimitive ? () => '' : k === 'then' ? undefined : k === 'length' ? 0 : p,
    apply: () => p, construct: () => p, set: () => true, has: () => true,
  });
  return p;
};
function pageContext(path) {
  const stub = deep();
  const ctx = vm.createContext({
    location: { pathname: path, search: '', hostname: 'www.fruitypuppy.com', origin: 'https://www.fruitypuppy.com' },
    document: stub, localStorage: stub, sessionStorage: stub, navigator: stub, console,
    URLSearchParams, URL, JSON, Promise, Intl, Number, String, Array, Object, Set, Map, Date, Math, RegExp, Symbol, Error,
    encodeURIComponent, decodeURIComponent, setTimeout: () => 0, clearTimeout() {}, alert() {}, confirm: () => true,
    fetch: () => new Promise(() => {}), Request, Response,
  });
  ctx.window = ctx;
  return ctx;
}
function inlineScripts(html) {
  return [...html.matchAll(/<script(?![^>]*\ssrc=)[^>]*>([\s\S]*?)<\/script>/g)].map(m => m[1]).filter(s => s.trim());
}
function loadsTogether(label, path, html) {
  const ctx = pageContext(path);
  const cart = readFileSync(new URL('../public/cart.js', import.meta.url), 'utf8');
  for (const [i, src] of [...inlineScripts(html), cart].entries()) {
    try { vm.runInContext(src, ctx, { filename: `${label}#${i}` }); } catch (e) {
      assert.doesNotMatch(String(e.message), /has already been declared/, `${label}: script #${i} collides with an earlier script: ${e.message}`);
      assert.notEqual(e.name, 'SyntaxError', `${label}: script #${i}: ${e.message}`);
    }
  }
}

test('cart.js loads alongside the storefront inline script without a redeclaration error', () => {
  loadsTogether('index.html', '/store/', readFileSync(new URL('../public/index.html', import.meta.url), 'utf8'));
});
test('cart.js loads alongside the cart page', () => {
  loadsTogether('cart/index.html', '/store/cart', readFileSync(new URL('../public/cart/index.html', import.meta.url), 'utf8'));
});
test('cart.js loads alongside the generated product page (inline script + dynamic cart.js)', async () => {
  const res = await product(new Request('https://x.test/api/product?id=keep-it-cold-mug'));
  assert.equal(res.status, 200);
  loadsTogether('product', '/store/product/keep-it-cold-mug', await res.text());
});
test('the collision check can actually fail', () => {
  const ctx = pageContext('/store/');
  vm.runInContext("const BASE = '/store';", ctx);
  assert.throws(() => vm.runInContext("const BASE = '';", ctx), /already been declared/);
});
