import { publicCatalog } from '../lib/commerce.js';
import { corsHeaders, json } from '../lib/http.js';
import { rateLimit } from '../lib/rate.js';
import { proxiedClientIp } from '../lib/subscribers.js';

export function OPTIONS(request) { return new Response(null, { status: 204, headers: corsHeaders(request) }); }
export async function GET(request) {
  const limited = await rateLimit(request, { limit: 300, name: 'catalog' });
  if (limited) return limited;
  const brand = new URL(request.url).searchParams.get('brand') || undefined;
  try { return json(publicCatalog(brand), 200, { ...corsHeaders(request), 'X-Rl-Mode': proxiedClientIp(request) ? 'proxied' : 'shared' }); } catch { return json({ error: 'Unknown store' }, 404); }
}
