import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
const defaultDir = fileURLToPath(new URL('../store/', import.meta.url));
const cache = new Map();

// A brand is a folder name under store/brands. It comes from the URL (?brand=), so only letters, digits and dashes are allowed.
export const BRAND_RE = /^[a-z0-9-]{1,40}$/i;
export function loadStore(brand) {
  if (brand && !BRAND_RE.test(brand)) throw new Error('Unknown store');
  const key = brand || 'default';
  if (cache.has(key)) return cache.get(key);
  const base = process.env.STORE_DIR || defaultDir;
  const dir = brand ? join(base, 'brands', brand) : base;
  const config = JSON.parse(readFileSync(join(dir, 'config.json'), 'utf8'));
  const catalog = JSON.parse(readFileSync(join(dir, 'catalog.json'), 'utf8'));
  const data = { config, catalog };
  cache.set(key, data);
  return data;
}
