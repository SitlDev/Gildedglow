# Gilded Glow

One-product store at https://facemask.knotstranded.com selling the 24K gold peel-off mask as a 3-pack ($24.99, free US shipping). A Cloudflare Worker with a D1 database, Stripe Checkout, Resend email and CJ Dropshipping fulfillment from CJ's US warehouse.

## Order flow

1. Buyer picks 1–4 packs and pays in Stripe Checkout (`/api/checkout`).
2. The Stripe webhook (`/stripe/webhook`) or the thank-you page saves the order (`paid`), emails the buyer a confirmation and emails the order alert.
3. The order goes to CJ (`createOrderV2`, US warehouse, cheapest shipping line that arrives within 10 days) → `sent_to_cj`. Each order is claimed first (`sending`) so it can't be sent twice.
4. The hourly cron (`17 * * * *`) retries failed sends, picks up CJ tracking → `shipped`, and emails the buyer tracking plus return instructions.
5. 7 days after shipping, a follow-up email tells the buyer how to return the item directly to us (`RETURN_ADDRESS`), not to CJ.

## Admin

`/admin?token=…` lists orders, with **Run fulfillment now**, **Retry CJ** and **Mark shipped** (paste tracking; the buyer is emailed).

## Product

`PRODUCT` at the top of `src/worker.js`: CJ product `2096995375911567362`, variant `2096995376138059778` (SKU `CJMB31382460001`). A pack is 3 tubes, so CJ quantity = packs × 3.

## Media

`/img/*` is served from the R2 bucket `gildedglow-media` (binding `MEDIA`, supports range requests for the video): `ad.mp4` (ad with voiceover and price banner), `peel.jpg` (video poster), `p1.jpg`–`p5.jpg` (CJ product photos). Upload with
`wrangler r2 object put gildedglow-media/img/<name> --file <path> --remote`.

## Configuration

Plain settings have defaults in `DEFAULTS` in `src/worker.js`. Secrets live in the Cloudflare dashboard (`keep_vars = true`). CJ orders use `CJ_PAY_TYPE` 2 (paid from the CJ balance), so keep it funded. `DRY_RUN = "1"` (in `wrangler.toml`) records orders without sending them to CJ.

## Deploy

`npx wrangler deploy`, or connect Cloudflare Workers Builds to this repo so every push to `main` deploys.

Fresh database: `npx wrangler d1 execute gildedglow --remote --file=schema.sql`.
