import { loadStore } from './store.js';
export function publicCatalog(brand) {
  const { config, catalog } = loadStore(brand);
  return {
    store: { name: config.name, tagline: config.tagline, currency: config.currency, theme: config.theme, ...(config.hero ? { hero: config.hero } : {}) },
    products: catalog.products.map(p => ({
      id: p.id,
      title: p.title,
      description: p.description,
      collection: p.collection,
      images: p.images || [],
      size_chart: p.size_chart || null,
      pairs: p.pairs || [],
      ...(p.coming_soon ? { coming_soon: true } : {}),
      ...(p.card_line ? { card_line: p.card_line } : {}),
      ...(p.button_label ? { button_label: p.button_label } : {}),
      ...(p.type === 'Skincare' ? { botanical: true } : {}),
      ...(p.subscription ? { subscription: { interval: p.subscription.interval || 'month', interval_count: p.subscription.interval_count || 1, cancel_email: p.subscription.cancel_email || null } } : {}),
      ...(p.collection === 'Logo' ? { draft: !!p.draft, logo: p.logo, model: p.model || null } : {}),
      variants: p.variants.map(v => ({ sku: v.sku, title: v.title, price_cents: v.price_cents, available: v.active !== false }))
    }))
  };
}
