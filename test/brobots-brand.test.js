import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { GET as product } from '../api/product.js';

// Jessie (Dec 14 2026): "please brand our store as the SPACE FACTORY RETAIL OUTLET but leave it as store in the menu."
const read = p => JSON.parse(readFileSync(new URL('../' + p, import.meta.url), 'utf8'));
const NAME = 'SPACE FACTORY RETAIL OUTLET';

test('Brobots store name is SPACE FACTORY RETAIL OUTLET and Fruity Puppy name is unchanged', () => {
  assert.equal(read('store/brands/brobots/config.json').name, NAME);
  assert.equal(read('store/config.json').name, 'Fruity Puppy');
  assert.equal(read('store/brands/kudoken/config.json').name, 'Kudoken');
});

test('Brobots hero banner carries the new name', () => {
  const h = read('store/brands/brobots/config.json').hero;
  assert.equal((h.headline + ' ' + h.headline_accent).toUpperCase(), 'SPACE FACTORY RETAIL OUTLET.');
});

test('Brobots product page title and OG tags use the new name; Fruity Puppy product page does not', async () => {
  const res = await product(new Request('https://brobots.space/product/bro-my-bots-have-bots-tee?brand=brobots'));
  const html = await res.text();
  assert.match(html, new RegExp('<title>[^<]* · ' + NAME + '</title>'));
  assert.ok(html.includes('property="og:site_name" content="' + NAME + '"'));
  assert.ok(html.includes('>' + NAME + '</a>'), 'header wordmark');
  const fp = await product(new Request('https://www.fruitypuppy.com/product/fruity-puppy-original'));
  const fpHtml = await fp.text();
  assert.ok(!fpHtml.includes(NAME));
  assert.ok(!fpHtml.includes('og:site_name'));
});

test('menu labels are unchanged: store nav still says Shop, not the new name', () => {
  for (const f of ['public/index.html', 'public/cart/index.html', 'public/confirmation/index.html']) {
    const s = readFileSync(new URL('../' + f, import.meta.url), 'utf8');
    const nav = s.match(/<nav>[\s\S]*?<\/nav>/)[0];
    assert.ok(!nav.includes(NAME), f);
    assert.match(nav, />Shop</, f);
  }
});

test('Brobots page titles: cart.js only adds "· Cart" on the cart page', () => {
  const s = readFileSync(new URL('../public/cart.js', import.meta.url), 'utf8');
  assert.match(s, /if \(BRAND !== 'brobots' \|\| onCartPage\) document\.title = name \+ ' · Cart';/);
});
