import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { GET as product } from '../api/product.js';

// Jessie (Dec 14 2026): "we need a better thumbnail for shares for the store."
// Link previews are read from the raw HTML, so the Brobots tags live in static copies served by the brobots.space rewrites.
const txt = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const OG = 'https://brobots.space/store/img/brobots/store-share-og-1200x630.jpg';

test('Brobots store, cart and confirmation pages carry the share image tags in the raw HTML', () => {
  for (const f of ['public/brobots/index.html', 'public/brobots/cart/index.html', 'public/brobots/confirmation/index.html']) {
    const s = txt(f);
    assert.ok(s.includes('property="og:image" content="' + OG + '"'), f + ' og:image');
    assert.match(s, /property="og:image:width" content="1200"/, f);
    assert.match(s, /property="og:image:height" content="630"/, f);
    assert.match(s, /property="og:image:alt" content="[^"]+"/, f);
    assert.match(s, /name="twitter:card" content="summary_large_image"/, f);
    assert.match(s, /name="twitter:title" content="[^"]*SPACE FACTORY RETAIL OUTLET[^"]*"/, f);
    assert.ok(s.includes('name="twitter:image" content="' + OG + '"'), f + ' twitter:image');
  }
  for (const f of ['public/img/brobots/store-share-og-1200x630.jpg', 'public/img/brobots/store-share-og-1200x1200.jpg']) {
    assert.ok(readFileSync(new URL('../' + f, import.meta.url)).length < 1000000, f + ' under 1MB');
  }
});

test('Brobots share copies match the shared pages apart from the preview tags', () => {
  const strip = s => s.replace(/<meta (property="og:|name="twitter:)[^>]*>\n?/g, '').replace(/<title>[^<]*<\/title>/, '').replace(/<meta name="description"[^>]*>/, '');
  assert.equal(strip(txt('public/brobots/index.html')), strip(txt('public/index.html')));
  assert.equal(strip(txt('public/brobots/cart/index.html')), strip(txt('public/cart/index.html')));
  assert.equal(strip(txt('public/brobots/confirmation/index.html')), strip(txt('public/confirmation/index.html')));
});

test('Brobots product pages use the product lead mockup as an absolute share image', async () => {
  const res = await product(new Request('https://brobots.space/product/bro-my-bots-have-bots-tee?brand=brobots'));
  const html = await res.text();
  assert.match(html, /<meta property="og:image" content="https:\/\/brobots\.space\/store\/img\/brobots\/bro-my-bots-have-bots-tee-1\.jpg">/);
  assert.match(html, /<meta name="twitter:image" content="https:\/\/brobots\.space\/store\/img\/brobots\/bro-my-bots-have-bots-tee-1\.jpg">/);
  assert.match(html, /<meta name="twitter:card" content="summary_large_image">/);
});

test('Fruity Puppy preview tags are unchanged: no share image tags on its store, cart, confirmation or product pages', async () => {
  for (const f of ['public/index.html', 'public/cart/index.html', 'public/confirmation/index.html']) {
    const s = txt(f);
    assert.ok(!/og:image|twitter:/.test(s), f);
    assert.ok(!s.includes('store-share-og'), f);
  }
  const res = await product(new Request('https://www.fruitypuppy.com/product/fruity-puppy-original'));
  const html = await res.text();
  assert.ok(!/og:image|twitter:/.test(html));
});
