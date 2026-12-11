import { getOrderStore } from './order-store.js';
import { proxiedClientIp, ipHash } from './subscribers.js';
import { json } from './http.js';

// Fixed-window rate limit per visitor IP (hashed) and per route, kept in the same Upstash store as the orders.
// `limit` requests per `windowSec` (default 10 minutes). `globalLimit` (off by default) caps the route for everyone
// per hour; use it with care, an attacker who fills it blocks real buyers. Fails open when the store is not configured
// or errors, so a Redis outage never blocks a sale. Async: callers must `await` it.
export async function rateLimit(request, { limit = 20, windowSec = 600, globalLimit = 0, name, deps = {} } = {}) {
  const store = deps.store !== undefined ? deps.store : getOrderStore();
  if (!store?.hit) return null;
  const route = name || new URL(request.url).pathname.replace(/[^a-z0-9]+/gi, '-').slice(0, 40);
  const now = (deps.now || new Date()).getTime() / 1000;
  try {
    // Behind the www.fruitypuppy.com proxy every request arrives from the proxy's IP, so a per-IP bucket would be
    // shared by all visitors. Only count per IP when the proxy vouched for the visitor IP (FP_PROXY_KEY).
    const real = proxiedClientIp(request);
    const ip = real ? ipHash(real, 'rl') : null;
    if (ip) {
      const win = Math.floor(now / windowSec);
      if ((await store.hit(`rl:${route}:${ip}:${win}`, windowSec)) > limit) return tooMany(windowSec);
    }
    if (globalLimit) {
      const gwin = Math.floor(now / 3600);
      if ((await store.hit(`rl:${route}:all:${gwin}`, 3600)) > globalLimit) return tooMany(600);
    }
  } catch { /* fail open */ }
  return null;
}
const tooMany = retry => json({ error: 'Too many requests. Please try again in a few minutes.' }, 429, { 'Retry-After': String(retry) });
