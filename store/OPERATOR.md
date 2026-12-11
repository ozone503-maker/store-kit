# Store Operator Guide (for bots)

## Env vars needed on Vercel

Full table with what each one does: `README.md` → Environment variables. Names only; never print values.

Required: `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `KV_REST_API_URL` + `KV_REST_API_TOKEN`
(Upstash; `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN` also work), `ADMIN_TOKEN`, `UNSUBSCRIBE_SECRET`.

Printify: `PRINTIFY_TOKEN` (Personal Access Token, Printify > My Account > API), `PRINTIFY_SHOP_ID`
(`GET /shops.json`), `PRINTIFY_WEBHOOK_SECRET` (shipment webhook). A brand can use other names via
`fulfillers.printify.token_env` / `shop_id_env` in its config.

Emails (all off until switched on, and switching on needs Jessie's yes): `RESEND_API_KEY`,
`ORDER_EMAIL_FROM`, `ORDER_EMAIL_REPLY_TO` (optional), `ORDER_EMAILS_ENABLED`, `THREEPL_EMAIL`,
`THREEPL_EMAILS_ENABLED`, `SHIP_LINK_SECRET`, `SIGNUP_NOTIFY_TO`, `SIGNUP_NOTIFY_ENABLED`.

Optional: `CHECKOUT_PROMO_CONSENT` (`dropdown` | `stripe` | unset), `FP_PROXY_KEY` (shared with the
mounting site), `STORE_PUBLIC_BASE`, `STORE_DIR` (dev/test).

Set on the live project today (Nov 2026): STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET, KV_*, REDIS_URL, ADMIN_TOKEN,
UNSUBSCRIBE_SECRET, PRINTIFY_TOKEN, PRINTIFY_SHOP_ID, FP_PROXY_KEY, SIGNUP_NOTIFY_TO, CHECKOUT_PROMO_CONSENT.
`STRIPE_FRUITY_PUPPY` is also set but no code reads it.

## Duplicatable program

One deployment. Many brands. Do not rebuild the shop for a new brand.

Every store already has:

- Cart (drawer + `/cart`), one cart per brand
- Suggested products from `pairs`, else other products in that catalog
- Order confirmation at `/confirmation`
- Stripe checkout

To add a brand: create `store/brands/<brand>/catalog.json` and `config.json`, then mount `/store` with `?brand=<brand>` or hostname detection. Set `config.home` to the brand website. Home and the logo read it from the catalog. A shop linked straight at `https://fruity-puppy-store.vercel.app/?brand=<brand>` (the brand site does not mount `/store`) needs that Vercel origin in `allowed_origins` and `"mount_path": ""`, or Stripe sends the shopper to a 404. Cart, suggestions, and confirmation come with it.

## Mockups: the characters wear the gear

Do not use Printify mockups on the listing. Do not leave the listing on a logo.

Read `store/characters/README.md` first. Use those models. Do not invent a new face.

Models on file:

- Ipo — pink dog, blue eyes. Default for Fruity Puppy and Kudoken.
- Shockbot — gold robot, leopard hat, headphones, mustache.
- Tank — weathered grey robot, fedora, yellow eyes.
- Mystery Drone Pilot — blue alien, large head, brown eyes.
- Fonk — red scaled creature, pointed ears.
- Erv — large brown toad.
- Dinny — tan frog, big eyes.

Rules:

1. **Ipo always has at least a pair of shorts on.** No exceptions on any merch mockup.
2. Match the reference image in `store/characters/`. Same face, same colors, same body. Only the clothing changes.
3. One photo per product, minimum. Front view, the item clearly visible.
4. Ipo is the default for Fruity Puppy and Kudoken. The others are available for any brand.
5. Put the image URL in the catalog `images` array. Commit. A listing without a character photo is not done.
6. Printify is for fulfillment only. It is not the photo source.

## Standard catalog issue

Read `README.md` and `store/standard-catalog.json`.

**Standard catalog issue** always expands to all six: tee, long-sleeve, Beach hoodie, Kīlauea hoodie, Mauna Kea hoodie, blanket.

Hoodie weights:
- Beach — lightweight 6–8 oz, after-sun style
- Kīlauea — standard hooded sweatshirt
- Mauna Kea — thick and expensive

If the user names extra products (trucker hat, duffel bag, etc.) plus standard catalog issue, create the extras **and** all six standard items. Extras do not replace the standard set.

Example: "take this design, make me a trucker hat, a duffel bag and standard catalog issue" → 8 products.

## Adding a Printify product
1. Upload design via PrintifyClient.uploadImage (URL or base64).
2. Create product with blueprint_id, print_provider_id, variants (id, price in cents, is_enabled), print_areas with placeholders.images[{id, x, y, scale, angle}].
3. Fulfillment stays on Printify. The listing photo is a character wearing the gear, not the Printify mockup.
4. Add to the brand catalog with fulfiller: "printify", and on variants add printify_product_id and printify_variant_id.
   - Brobots: store/brands/brobots/catalog.json
   - Fruity Puppy: store/catalog.json
   - Kudoken: store/brands/kudoken/catalog.json
5. Commit the catalog change.

Resolve blueprint and provider IDs live from the Printify catalog. Do not hardcode stale IDs.

## Order flow
The Stripe webhook calls fulfillOrder for the Printify lines of a paid order (see store/ORDERS.md). send_to_production stays false.
Webhook at /api/printify-webhook receives tracking and calls recordTracking.

## Merch factory
See tools/merch-factory.js (flags are documented at the top of the file; `npm run factory -- <flags>`).
It resolves blueprint, provider and variant IDs live from the Printify catalog (`lib/printify-resolve.js`); run with `--dry-run` first.
It writes `printify_product_id` / `printify_variant_id` on every variant. Printify creates the product. The catalog image is the character photo.
Run `npm run check` before committing: it fails on Printify variants without Printify IDs.

Default fulfiller is warehouse. Set product.fulfiller to "printify" for POD items.

## Foundational operating principles (for bots)

These rules sit above product creation and page writing. Follow them before expanding catalogs or writing copy.

### Demand validation first
Do not add products because someone likes the idea. Prefer items with evidence of existing demand:
- Public sales signals (Amazon Best Sellers Rank under ~50k in category, "bought in past month," Movers & Shakers)
- Search trends that are stable or rising
- Social proof (people already asking about or filming the item)
- Clear margin after product cost, shipping, and reasonable ad spend

Ask for the numbers. Never invent sales volume, ranks, or margins. If you cannot verify a figure, say so and stop.

### Review-to-page method
Customer objections are free research. Before writing or rewriting a product page:
1. Collect real language from 3-star (and lower) reviews on comparable products, existing support emails, or market comments.
2. List the specific complaints that almost stopped the sale (size mismatch, shipping time, durability, texture, fridge requirement, fruit content claims, etc.).
3. Write the page so the headline and body answer those exact objections instead of using supplier or generic descriptions.
4. For Fruity Puppy cream, typical objections include: real fruit vs. extracts, refrigeration, jar life after opening, texture under makeup, price justification.
5. For merch, typical objections include fit, fabric weight, print durability, and whether the character photo matches what arrives.

The page is done when the biggest complaints have been directly answered in the customer's own language.

### Approval gates
Stop and ask for Jessie's explicit yes before:
- Spending money (ads, inventory, paid tools)
- Publishing a new product or major page change
- Emailing customers
- Deleting anything irreversible

Routine catalog updates and draft copy can proceed; irreversible or customer-facing actions require the gate.

### Fulfillment order
Test with POD / dropship / existing fulfillment first. Bring volume winners in-house only after demand is proven. Printify is fulfillment only; listing photos remain character mockups.

### Daily hygiene
When running ops, surface: new orders, low stock, payment or webhook failures, and anything that broke. Do not invent status.

### Prompting pattern
When starting work, state the goal, the limits, what needs approval, and what done looks like. Work in stages: research → store/page → fulfillment → legal/ops → marketing. Never skip the research stage.

## Promo codes
Store codes live in the brand `config.json` under `checkout.codes`, keyed by the normalized code (upper case,
letters and digits only), each pointing at a Stripe promotion code id. The cart has a "Promo code" field, and
`/store/buy/<SKU>?code=<code>` or `/store?code=<code>` pre-fill it. A site code is sent to Stripe as a
discount; without one, Stripe's own "Add promotion code" box is shown (only for brands with codes).
Discounts never apply to shipping, and a $0 cart (free sample) skips the code.

- `FRIENDS+FOUNDERS` (Jessie, 2026-12-10): 50% off for existing customers and wholesale buyers, **skin products only**.
  Jessie, Dec 10 2026, 8:08 AM PT: "There is no discount on merch. Only botanical products."
  - Botanical = catalog products with `"type": "Skincare"`: Fruity Puppy Original 2 oz, The Fridge Club (first month),
    Thorny Toad Face Juice, the free sample, and the coming-soon FPX, Lava-Guava, Desert Squirt, Moon Tea.
    Goods, Shoes, Standard and Logo-collection merch are never discounted. Shipping is never discounted.
  - How: Stripe Checkout has no per-line discount, so the code points at a Stripe coupon limited with `applies_to`:
    coupon `FRIENDSFOUNDERS-SKIN` (50%, duration once = Fridge Club first month only), promotion code
    `promo_1Ul9ycFbLd9Fo05X5TfxlBRI` (Stripe generated the text `OJHMJSXN`; the site never shows it).
  - Each botanical product carries `stripe_product_id` (e.g. `fp_botanical_original`) and checkout sends
    `price_data[product]` instead of inline `product_data`, so the line belongs to that stable Stripe product
    (named exactly as before, e.g. "Fruity Puppy Original - 2 oz"). Merch lines still use inline product_data.
    A new skin product needs its own Stripe product added to the coupon's `applies_to` list and `stripe_product_id`.
  - The SKU is now also on `line_items[i][metadata][sku]`; the order builder reads it first.
  - A merch-only cart with the code gets no discount attached. The cart's promo box says
    "FRIENDS+FOUNDERS is for skin products only. Merch, goods and shoes stay full price."
  - Stripe's own "Add promotion code" box is off for Fruity Puppy (`checkout.stripe_code_box: false`), because the old
    unrestricted promotion code `FRIENDS-FOUNDERS` (`promo_1Ul3NtFbLd9Fo05XC3mUpU3Z`, coupon `4qdGIhKI`) is still active
    in Stripe (this Stripe connection cannot deactivate promotion codes). Deactivate it in the Stripe Dashboard
    (Product catalog > Coupons > FRIENDS+FOUNDERS 50% off > promotion code FRIENDS-FOUNDERS) when convenient.
  - Share-ready link: `https://www.fruitypuppy.com/store/buy/FP-2OZ?code=FRIENDS%2BFOUNDERS`.

## Goods (magnets, caps, totes, cooler bag, tumbler, Fridge Club tee, poster)

Collection `"Goods"` gets its own home section ("Keep it cold goods"), separate from the jars and the label collection.
Listed Dec 10, 2026 as **Coming soon**. Status (Dec 10, 2026): see "Goods live status" below.
Each listing carries `print_file` (300 dpi design, served at `/store/<print_file>`) and `printify_plan` (what to pick in Printify).
Listing images (`public/img/goods/*.webp`) are Ipo art next to a clean product rendering; the caps show Ipo wearing the cap.

To make one buyable (needs PRINTIFY_TOKEN + PRINTIFY_SHOP_ID; dry run first, check the base cost is at most half the price so FRIENDS+FOUNDERS still covers it):

    node tools/merch-factory.js --image https://www.fruitypuppy.com/store/print/goods/magnet-keep-it-cold-4x4.png --title "Keep It Cold Magnet" --blueprint 428 --price 1200 --dry-run

Drop `--dry-run` to create it. The title slugs to the catalog id, so the factory updates the existing listing's variants
(it keeps our image). Then remove `"coming_soon": true` from that product, `npm run check && npm test`, commit, push.

| id | title | price | print file | Printify pick |
|---|---|---|---|---|
| keep-it-cold-magnet | Keep It Cold Magnet | $12 | magnet-keep-it-cold-4x4.png | Magnets (bp 428), 4x4 |
| freshness-sticker | Freshness Is a Spectrum Sticker | $6 | sticker-freshness-3x3.png | Kiss-Cut Stickers (bp 400), 3x3, white |
| skin-eats-tote | Skin Eats Tote | $28 | tote-skin-eats-12x12.png | canvas tote, Natural |
| no-zombie-creams-cap | No Zombie Creams Cap | $34 | cap-no-zombie-creams-4x2.25.png | embroidered dad hat, White (ink + pink thread) |
| keep-it-cold-cooler-bag | Keep It Cold Cooler Bag | $52 | lunch-bag-keep-it-cold-aop-10x10.png | insulated lunch bag, all-over print |
| keep-it-cold-tumbler | Keep It Cold Tumbler | $38 | tumbler-keep-it-cold-wrap-9.3x8.2.png | 20 oz tumbler, wrap |
| fridge-club-tee | Fridge Club Tee | $28 | tee-fridge-club-10x8.png | Bella+Canvas 3001, White, S-2XL |
| jar-label-poster | Jar Label Poster | $24 | poster-jar-labels-11x14.png | matte vertical poster, 11x14 |
| fruity-puppy-dad-cap | Fruity Puppy Dad Cap | $34 | dadcap-fruity-puppy-4x1.75.png | embroidered dad hat, White (red-pink thread) |

Merch no longer ships free: since Dec 10, 2026 checkout charges the customer Printify's shipping (see "Pricing and shipping" below). The prices in the tables in this file are the original list prices; the current ones are in the Pricing and shipping table.

## Goods batch 2 and Shoes (Dec 10, 2026)

13 more Goods and a 4-pair Shoes line, all **Coming soon** (`active:false`) with `print_file` and `printify_plan`
(blueprint, provider, `base_cost_usd`, `base_cost_confirmed`). Shoes are collection `"Shoes"` with their own home section
("Fruity Puppy shoes"), and the skin list excludes them. Base costs are Printify's public "from" prices; check the real
cost in the Printify editor before going live (must be at most half the price). Same factory steps as above.

Placement: the factory puts the image on the first placeholder only. Socks, flip flops, slides and sneakers use seamless
patterns or panels: open the product in the Printify editor and apply the file to every placeholder (both feet, sides,
tongue, strap). Light-pink crewneck and heather-grey beanie colors must be picked by hand.

| id | price | print file | Printify pick | base cost | notes |
|---|---|---|---|---|---|
| keep-it-cold-mug | $18 | goods2/mug-keep-it-cold-wrap-9x3.67.png | 11 oz accent coffee mug, bp 635, unconfirmed | $6.40 UNCONFIRMED | pink handle and inside; public "from" price, shipping extra |
| fridge-club-socks | $26 | goods2/socks-fridge-club-5x12.png | cushioned crew socks, bp 574, unconfirmed | $11.37 UNCONFIRMED | print file is a seamless panel; place on both legs in the Printify editor |
| freshness-beach-towel | $52 | goods2/towel-freshness-spectrum-30x60.png | beach towel 30x60, bp 352, Printify Choice | $23.70 seen on Printify | shipping about $8.39 extra |
| no-zombie-creams-crewneck | $42 | goods2/crewneck-no-zombie-creams-12x10.png | Gildan 18000 crewneck sweatshirt, bp 49, Printify Choice | $17.87 seen on Printify | color Light Pink; 2XL usually costs a few dollars more, still under half price |
| cranberry-hibiscus-pillow | $36 | goods2/pillow-cranberry-hibiscus-14x14.jpg | spun polyester square pillow 14x14, bp 220, unconfirmed | $16.64 seen on Printify | shipping about $10.19 extra |
| wasteland-ipo-sticker | $7 | goods2/sticker-wasteland-ipo-4x4.png | kiss-cut sticker, bp 400, unconfirmed | $1.42 (3x3) UNCONFIRMED | 4x4 price not confirmed; 3x3 is from $1.42 |
| wasteland-toad-sticker | $7 | goods2/sticker-wasteland-toad-4x4.png | kiss-cut sticker, bp 400, unconfirmed | $1.42 (3x3) UNCONFIRMED | 4x4 price not confirmed; 3x3 is from $1.42 |
| papaya-sticker | $7 | goods2/sticker-papaya-4x4.png | kiss-cut sticker, bp 400, unconfirmed | $1.42 (3x3) UNCONFIRMED | 4x4 price not confirmed; 3x3 is from $1.42 |
| lilikoi-sticker | $7 | goods2/sticker-lilikoi-4x4.png | kiss-cut sticker, bp 400, unconfirmed | $1.42 (3x3) UNCONFIRMED | 4x4 price not confirmed; 3x3 is from $1.42 |
| jar-stack-canvas | $44 | goods2/canvas-jar-stack-12x9.jpg | matte canvas 0.75 in, bp 937, unconfirmed | $12.74 (smallest size) UNCONFIRMED | 12x9 price not confirmed |
| keep-it-cold-beanie | $34 | goods2/beanie-keep-it-cold-5x1.75.png | Yupoong 1501KC cuffed beanie, embroidered, bp 1691, Printful (via Printify) | $15.26 seen on Printify | heather grey; ink-plum + pink thread |
| cranberry-hibiscus-print | $20 | goods2/print-cranberry-hibiscus-8x10.jpg | matte vertical poster, bp 282, unconfirmed | $4.96 seen on Printify | shipping about $5.19 extra |
| fresh-batch-print | $20 | goods2/print-fresh-batch-8x10.jpg | matte vertical poster, bp 282, unconfirmed | $4.96 seen on Printify | shipping about $5.19 extra |

Shoes:

| id | price | print file | Printify pick | base cost | notes |
|---|---|---|---|---|---|
| keep-it-cold-flip-flops | $32 | shoes/flipflops-keep-it-cold-5x12.png | flip flops, bp 587, Printify Choice | $12.29 seen on Printify | shipping about $6.19 extra; place the sole file on both feet |
| fruit-stand-slides | $76 | shoes/slides-fruit-stand-strap-12x5.png | Deco slides, removable strap, bp 1145 (women's 1146), unconfirmed | $36.95 seen on Printify | men's blueprint 1145, women's 1146; shipping about $9.19 extra; strap file goes on the strap |
| fridge-club-high-tops | $72 | shoes/hightops-fridge-club-pattern-15x15.png | high top canvas sneakers, bp 837 (women's 834), Smart Printee | $32.84 seen on Printify | men's blueprint 837, women's 834; shipping about $17.39 extra; seamless pattern goes on every panel |
| fruit-night-low-tops | $64 | shoes/lowtops-fruit-night-pattern-15x15.png | low top canvas sneakers, bp 767 (women's 835), Smart Printee | $30.38 seen on Printify | men's blueprint 767, women's 835; shipping about $17.39 extra; seamless pattern goes on every panel |

Shoes are not discounted (FRIENDS+FOUNDERS is skin products only) and shoe shipping is charged to the customer like all merch.

## Goods live status (Dec 10, 2026)

Printify products were created in the Fruity-Puppy shop (API shop, no sales channel, nothing published, no orders).
Each listing's `printify_plan` now has the real `base_cost_usd`, `us_shipping_first_item_usd` and `printify_product_ids`;
live variants carry `printify_product_id` / `printify_variant_id`. Magnet went to $16 and the batch-1 sticker to $12 (Jessie).

- Live (base cost at most half the price): magnet, freshness sticker, tote, Fridge Club tee (Bella+Canvas 3001, bp 12, not bp 6),
  jar label poster, cooler bag (bp 1042 insulated polyester lunch bag, all-over print; bp 760 cost $38.10), and all 13 batch-2 goods.
  Socks are one size in Printify, so the listing has one `One size` variant (`GOODS2-SOCKS`).
- Held as Coming soon (base cost was over half the original price; now repriced, see Pricing and shipping): both dad caps (bp 1447 embroidered, $21.36 vs $17),
  tumbler (bp 353 $24.97, bp 1927 $21.79, vs $19).
- Shoes: Printify products exist (design on every print area) but stay Coming soon until Jessie decides how they work with
  FRIENDS+FOUNDERS. Sneaker Men's 8 and 9 have no exact Printify size (8.5 and 9.5 exist) and are unmapped.

## Pricing and shipping (Dec 10, 2026)

**Price rule (Jessie):** price = Printify base cost of the item's MOST expensive variant x 1.25 (25% over cost), rounded UP to the
next .99. One price per item. Shipping is not in the price: the customer pays it (below). Applies to every merch item that has
Printify data; items with none (the old `fp-*` and the draft Logo beach hoodies and blankets) keep their prices. Skin cream,
botanicals and promo logic are untouched. To reprice, pull the variant costs from the Printify product (`cost`, in cents), take the max.

**Shipping on merch (Jessie, Dec 10 2026: "charge for shipping using Printify's rates"):** merch is drop shipped by Printify, which bills
the shop for postage, so checkout passes it to the customer. `lib/printify-shipping.js`, called from `createStripeSession`
(cart and `/buy/<sku>` both):

1. For every line with `fulfiller: "printify"` it asks Printify for a live quote, `POST /v1/shops/{PRINTIFY_SHOP_ID}/orders/shipping.json`
   with the cart's `printify_product_id` / `printify_variant_id` / quantity and `address_to: { country: "US" }`.
   Printify's US rates do not vary by state (checked AZ, HI, AK, NY), so no address is needed before Stripe; checkout ships to the US only.
2. The Printify `standard` rate (cents) becomes one Stripe `shipping_options` fixed-amount "Shipping" line, added to any fixed shipping
   (the free sample's $5). Shipping is never discounted. Subscriptions (The Fridge Club) and botanical-only carts are unchanged (no merch, no change).
3. Fallback if Printify is down, slow (8 s timeout) or the token is missing: each product's `printify_shipping` (US profile:
   `first_cents`, `additional_cents`, from `GET /catalog/blueprints/{bp}/print_providers/{pp}/shipping.json`, largest across sizes) is used:
   per product first item + (qty - 1) x additional, products add up (separate parcels), plus Printify's flat 40 cents per order.
   This matches live quotes for single-size items and runs a little high for small sizes. If an item has neither ids nor a profile, checkout
   adds no shipping for it. If a quote is impossible, checkout returns 503 rather than charging nothing.
4. `PRINTIFY_TOKEN` and `PRINTIFY_SHOP_ID` stay server-side (Vercel env, same ones the fulfillment adapter uses). Nothing is sent to the browser or to Stripe.
5. Refresh `printify_shipping` on a product whenever its Printify product changes (blueprint, provider, variants).

Current prices (old price, highest-variant base cost, new price):

| id | old | base cost (max) | new price | status |
|---|---|---|---|---|
| logo-fruity-puppy-original-tee | $28.00 | $13.85 | $17.99 | live |
| logo-fruity-puppy-original-long-sleeve | $32.00 | $21.25 | $26.99 | live |
| logo-fruity-puppy-original-kilauea-hoodie | $48.00 | $23.89 | $29.99 | live |
| logo-fruity-puppy-original-mauna-kea-hoodie | $68.00 | $44.92 | $56.99 | live |
| logo-lava-guava-pink-tee | $28.00 | $13.85 | $17.99 | live |
| logo-lava-guava-pink-long-sleeve | $32.00 | $21.25 | $26.99 | live |
| logo-lava-guava-pink-kilauea-hoodie | $48.00 | $23.89 | $29.99 | live |
| logo-lava-guava-pink-mauna-kea-hoodie | $68.00 | $44.92 | $56.99 | live |
| logo-lava-guava-black-tee | $28.00 | $13.85 | $17.99 | live |
| logo-lava-guava-black-long-sleeve | $32.00 | $21.25 | $26.99 | live |
| logo-lava-guava-black-kilauea-hoodie | $48.00 | $23.89 | $29.99 | live |
| logo-lava-guava-black-mauna-kea-hoodie | $68.00 | $44.92 | $56.99 | live |
| logo-fpx-tee | $28.00 | $13.85 | $17.99 | live |
| logo-fpx-long-sleeve | $32.00 | $21.25 | $26.99 | live |
| logo-fpx-kilauea-hoodie | $48.00 | $23.89 | $29.99 | live |
| logo-fpx-mauna-kea-hoodie | $68.00 | $44.92 | $56.99 | live |
| logo-moon-tea-tee | $28.00 | $13.85 | $17.99 | live |
| logo-moon-tea-long-sleeve | $32.00 | $21.25 | $26.99 | live |
| logo-moon-tea-kilauea-hoodie | $48.00 | $23.89 | $29.99 | live |
| logo-moon-tea-mauna-kea-hoodie | $68.00 | $44.92 | $56.99 | live |
| logo-thorny-toad-tee | $28.00 | $13.85 | $17.99 | live |
| logo-thorny-toad-long-sleeve | $32.00 | $21.25 | $26.99 | live |
| logo-thorny-toad-kilauea-hoodie | $48.00 | $23.89 | $29.99 | live |
| logo-thorny-toad-mauna-kea-hoodie | $68.00 | $44.92 | $56.99 | live |
| keep-it-cold-magnet | $16.00 | $3.25 | $4.99 | live |
| freshness-sticker | $12.00 | $1.58 | $1.99 | live |
| skin-eats-tote | $28.00 | $9.67 | $12.99 | live |
| no-zombie-creams-cap | $34.00 | $21.36 | $26.99 | Coming soon |
| keep-it-cold-cooler-bag | $52.00 | $24.60 | $30.99 | live |
| keep-it-cold-tumbler | $38.00 | $21.79 | $27.99 | Coming soon |
| fridge-club-tee | $28.00 | $13.85 | $17.99 | live |
| jar-label-poster | $24.00 | $5.92 | $7.99 | live |
| fruity-puppy-dad-cap | $34.00 | $21.36 | $26.99 | Coming soon |
| keep-it-cold-mug | $18.00 | $6.40 | $8.99 | live |
| fridge-club-socks | $26.00 | $11.37 | $14.99 | live |
| freshness-beach-towel | $52.00 | $23.70 | $29.99 | live |
| no-zombie-creams-crewneck | $42.00 | $20.63 | $25.99 | live |
| cranberry-hibiscus-pillow | $36.00 | $16.64 | $20.99 | live |
| wasteland-ipo-sticker | $7.00 | $2.00 | $2.99 | live |
| wasteland-toad-sticker | $7.00 | $2.00 | $2.99 | live |
| papaya-sticker | $7.00 | $2.00 | $2.99 | live |
| lilikoi-sticker | $7.00 | $2.00 | $2.99 | live |
| jar-stack-canvas | $44.00 | $15.95 | $19.99 | live |
| keep-it-cold-beanie | $34.00 | $15.26 | $19.99 | live |
| cranberry-hibiscus-print | $20.00 | $8.25 | $10.99 | live |
| fresh-batch-print | $20.00 | $8.25 | $10.99 | live |
| keep-it-cold-flip-flops | $32.00 | $12.29 | $15.99 | Coming soon |
| fruit-stand-slides | $76.00 | $36.95 | $46.99 | Coming soon |
| fridge-club-high-tops | $72.00 | $32.84 | $41.99 | Coming soon |
| fruit-night-low-tops | $64.00 | $30.38 | $37.99 | Coming soon |

No-zombie caps, tumbler and the 4 shoes stay Coming soon until Jessie says go. The tumbler is priced from the cheaper Printify product (bp 1927, $21.79).
