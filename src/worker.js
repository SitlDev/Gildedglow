// Gilded Glow — single-product store (24K gold peel-off mask, 3-pack).
// Cloudflare Worker + D1 + Stripe Checkout + Resend + CJ Dropshipping (US warehouse).
// Flow: buyer pays in Stripe -> webhook saves order -> order is placed with CJ (ships from the US warehouse
// straight to the buyer) -> hourly cron picks up tracking -> buyer gets a shipped email with return info ->
// 7 days after shipping, a follow-up email explains how to return the item directly to us.

const PRODUCT = {
  slug: "24k-gold-peel-off-mask-3-pack",
  name: "24K Gold Peel-Off Mask — 3-Pack",
  short: "24K Gold Peel-Off Mask",
  priceCents: 2499,
  packSize: 3,
  maxPacks: 4,
  cjPid: "2096995375911567362",
  cjVid: "2096995376138059778",
  cjSku: "CJMB31382460001",
  sizeNote: "3 full-size tubes",
};

const DEFAULTS = {
  BRAND: "Gilded Glow",
  SITE_URL: "https://facemask.knotstranded.com",
  FROM_EMAIL: "", // set as a Worker variable: sender name and address on a Resend-verified domain
  SUPPORT_EMAIL: "", // set as a Worker variable (public support address shown on the site)
  ORDER_ALERT_EMAIL: "",
  CJ_FROM_COUNTRY: "US",
  CJ_LOGISTIC_NAME: "Yanwen US to US #5",
  CJ_PAY_TYPE: "2", // 2 = pay from CJ balance automatically; 3 = create unpaid order (pay in CJ by hand)
  DRY_RUN: "0", // "1" = never send orders to CJ, just log the payload
  FOLLOWUP_DAYS: "7",
  STATEMENT_SUFFIX: "GILDEDGLOW",
  TIKTOK_PIXEL_ID: "",
  KSDB_SITE: "",
};

function cfg(env) {
  const o = Object.create(env);
  for (const [k, v] of Object.entries(DEFAULTS)) if (env[k] == null || env[k] === "") o[k] = v;
  return o;
}

const esc = (s = "") => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const money = (c) => "$" + (c / 100).toFixed(2);
const now = () => new Date().toISOString();
const html = (body, status = 200, extra = {}) => new Response(body, { status, headers: { "content-type": "text/html; charset=utf-8", ...extra } });
const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json" } });

// ---------- page shell ----------
function layout(env, { title, description, body, path = "/" }) {
  const t = title ? `${title} | ${env.BRAND}` : `${env.BRAND} — ${PRODUCT.short}`;
  const d = description || "The satisfying 24K gold peel-off mask. Three tubes, shipped from the US, free shipping.";
  const pixel = env.TIKTOK_PIXEL_ID
    ? `<script>!function(w,d,t){w.TiktokAnalyticsObject=t;var ttq=w[t]=w[t]||[];ttq.methods=["page","track","identify","instances","debug","on","off","once","ready","alias","group","enableCookie","disableCookie","holdConsent","revokeConsent","grantConsent"],ttq.setAndDefer=function(t,e){t[e]=function(){t.push([e].concat(Array.prototype.slice.call(arguments,0)))}};for(var i=0;i<ttq.methods.length;i++)ttq.setAndDefer(ttq,ttq.methods[i]);ttq.instance=function(t){for(var e=ttq._i[t]||[],n=0;n<ttq.methods.length;n++)ttq.setAndDefer(e,ttq.methods[n]);return e},ttq.load=function(e,n){var r="https://analytics.tiktok.com/i18n/pixel/events.js";ttq._i=ttq._i||{},ttq._i[e]=[],ttq._i[e]._u=r,ttq._t=ttq._t||{},ttq._t[e]=+new Date,ttq._o=ttq._o||{},ttq._o[e]=n||{};var o=d.createElement("script");o.type="text/javascript",o.async=!0,o.src=r+"?sdkid="+e+"&lib="+t;var a=d.getElementsByTagName("script")[0];a.parentNode.insertBefore(o,a)};ttq.load(${JSON.stringify(env.TIKTOK_PIXEL_ID)});ttq.page()}(window,document,"ttq");</script>`
    : "";
  const ksdb = env.KSDB_SITE ? `<script defer src="https://ksdb-collector.knotstranded.workers.dev/t.js" data-site="${esc(env.KSDB_SITE)}"></script>` : "";
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(t)}</title><meta name="description" content="${esc(d)}"><link rel="canonical" href="${esc(env.SITE_URL + path)}">
<meta property="og:title" content="${esc(t)}"><meta property="og:description" content="${esc(d)}"><meta property="og:image" content="${esc(env.SITE_URL)}/img/p1.jpg"><meta property="og:type" content="product">
<link rel="icon" href="data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'><circle cx='16' cy='16' r='14' fill='%23c9a24a'/></svg>">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,500;9..144,600&family=Inter:wght@400;500;600&display=swap" rel="stylesheet">
<style>${CSS}</style>${pixel}${ksdb}</head><body>
<div class="bar">Free US shipping · Ships from our US warehouse · Delivered in about 3–10 business days</div>
<header class="top"><a class="logo" href="/">${esc(env.BRAND)}</a><nav><a href="/#how">How to use</a><a href="/#faq">FAQ</a><a href="/contact">Contact</a></nav></header>
<main>${body}</main>
<footer><p><a href="/shipping">Shipping</a> · <a href="/returns">Returns</a> · <a href="/privacy">Privacy</a> · <a href="/terms">Terms</a> · <a href="/contact">Contact</a></p>
<p><a href="mailto:${esc(env.SUPPORT_EMAIL)}">${esc(env.SUPPORT_EMAIL)}</a></p><p class="fine">© ${new Date().getFullYear()} ${esc(env.BRAND)}, a KnotStranded LLC store. For external use only.</p></footer>
</body></html>`;
}

const CSS = `:root{--gold:#b8892e;--gold2:#e7c873;--ink:#1d1a16;--muted:#6f675c;--line:#eadfca;--bg:#fffdf8;--card:#fff}
*{box-sizing:border-box}body{margin:0;font-family:Inter,system-ui,sans-serif;color:var(--ink);background:var(--bg);line-height:1.55}
a{color:var(--gold)}h1,h2,h3,.logo{font-family:Fraunces,Georgia,serif;font-weight:600;letter-spacing:-.01em}
.bar{background:var(--ink);color:#f5e7c4;text-align:center;font-size:13px;padding:8px 12px}
.top{display:flex;justify-content:space-between;align-items:center;padding:16px 5vw;border-bottom:1px solid var(--line);background:#fff}
.logo{font-size:24px;color:var(--ink);text-decoration:none}.top nav a{margin-left:18px;color:var(--ink);text-decoration:none;font-size:14px}
main{max-width:1120px;margin:auto;padding:0 5vw}
.pdp{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:48px;padding:40px 0;align-items:start}
.media{position:sticky;top:16px}.media video,.media img{width:100%;border-radius:14px;display:block;background:#f3ead8}
.media video{aspect-ratio:9/16;object-fit:cover;max-height:78vh}
.thumbs{display:flex;gap:10px;margin-top:10px}.thumbs img{width:19%;aspect-ratio:1;object-fit:cover;border-radius:10px;cursor:pointer;border:2px solid transparent}
.thumbs img.on{border-color:var(--gold)}
.kicker{font-size:12px;letter-spacing:2px;text-transform:uppercase;color:var(--gold);font-weight:600}
h1{font-size:clamp(32px,4.4vw,48px);line-height:1.08;margin:8px 0 12px}
.price{font-size:28px;font-weight:600;margin:6px 0 4px}.price s{color:var(--muted);font-size:18px;font-weight:400;margin-left:8px}
.sub{color:var(--muted);font-size:14px;margin:0 0 18px}
ul.pts{padding:0;list-style:none;margin:18px 0}ul.pts li{padding:7px 0 7px 28px;position:relative;border-bottom:1px dashed var(--line)}
ul.pts li:before{content:"";position:absolute;left:4px;top:15px;width:12px;height:12px;border-radius:50%;background:linear-gradient(135deg,var(--gold2),var(--gold))}
.buy{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:18px;margin:18px 0}
.qty{display:flex;gap:8px;margin:0 0 14px;flex-wrap:wrap}.qty label{flex:1;min-width:110px}
.qty input{display:none}.qty span{display:block;text-align:center;border:1px solid var(--line);border-radius:10px;padding:10px 6px;cursor:pointer;font-size:14px;background:#fff}
.qty span b{display:block;font-size:16px}.qty input:checked+span{border-color:var(--gold);box-shadow:0 0 0 2px var(--gold) inset;background:#fffaf0}
.cta{display:block;width:100%;border:0;border-radius:10px;padding:16px;font-size:17px;font-weight:600;cursor:pointer;color:#1d1a16;background:linear-gradient(135deg,var(--gold2),var(--gold))}
.cta:disabled{opacity:.6;cursor:default}.note{font-size:13px;color:var(--muted)}.err{color:#b3261e;font-size:14px}
.trust{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-top:12px;font-size:12px;color:var(--muted);text-align:center}
.sec{padding:48px 0;border-top:1px solid var(--line)}.sec h2{font-size:32px;margin:0 0 18px}
.steps{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:18px}.steps div{background:#fff;border:1px solid var(--line);border-radius:12px;padding:18px}
.steps b{font-family:Fraunces,serif;font-size:28px;color:var(--gold);display:block}
details{border-bottom:1px solid var(--line);padding:14px 0}summary{cursor:pointer;font-weight:600}
.msg{max-width:720px;margin:48px auto}.msg h1{font-size:38px}
footer{text-align:center;color:var(--muted);font-size:13px;padding:36px 5vw;border-top:1px solid var(--line);margin-top:30px;background:#fff}.fine{font-size:12px}
table.adm{border-collapse:collapse;width:100%;font-size:13px}table.adm td,table.adm th{border-bottom:1px solid var(--line);padding:6px;text-align:left;vertical-align:top}
@media(max-width:820px){.pdp{grid-template-columns:1fr;gap:22px;padding-top:18px}.media{position:static}.media video{max-height:70vh}}`;

// ---------- pages ----------
function productPage(env, url) {
  const opts = [1, 2, 3, 4].slice(0, PRODUCT.maxPacks).map((n, i) => {
    const label = n === 1 ? "1 pack" : `${n} packs`;
    return `<label><input type="radio" name="packs" value="${n}"${i === 0 ? " checked" : ""}><span><b>${label}</b>${n * PRODUCT.packSize} tubes · ${money(n * PRODUCT.priceCents)}</span></label>`;
  }).join("");
  const canceled = url.searchParams.get("canceled") ? `<p class="note">Checkout canceled. Your cart is still here whenever you're ready.</p>` : "";
  const ld = { "@context": "https://schema.org", "@type": "Product", name: PRODUCT.name, image: [env.SITE_URL + "/img/p1.jpg"], description: "24K gold-toned peel-off face mask, 3 tubes.", brand: { "@type": "Brand", name: env.BRAND }, sku: PRODUCT.slug, offers: { "@type": "Offer", url: env.SITE_URL + "/", priceCurrency: "USD", price: (PRODUCT.priceCents / 100).toFixed(2), availability: "https://schema.org/InStock", itemCondition: "https://schema.org/NewCondition" } };
  const body = `<section class="pdp">
<div class="media"><video id="hero" src="/img/ad.mp4" poster="/img/peel.jpg" autoplay muted loop playsinline controls></video>
<div class="thumbs"><img src="/img/peel.jpg" alt="Peel-off mask video" data-v="1" class="on"><img src="/img/p1.jpg" alt="24K gold peel-off mask tube and box"><img src="/img/p2.jpg" alt="24K gold peel-off mask"><img src="/img/p3.jpg" alt="24K gold peel-off mask detail"><img src="/img/p4.jpg" alt="24K gold peel-off mask in use"></div></div>
<div><span class="kicker">The self-care night ritual</span><h1>${esc(PRODUCT.name)}</h1>
<p class="price">${money(PRODUCT.priceCents)}</p><p class="sub">${esc(PRODUCT.sizeNote)} · Free US shipping</p>
<p>Paint it on, let it set, then peel it away in one satisfying golden sheet. Skin feels smooth, clean and fresh after. Three tubes means one for you, and two to share (or keep).</p>
<ul class="pts"><li>Peels off in one piece — no scrubbing, no mess</li><li>Shimmering gold-toned formula that looks as good on camera as it feels</li><li>Leaves skin feeling smooth and refreshed</li><li>Ships from our US warehouse in 1–3 days</li></ul>
<form class="buy" id="buy"><div class="qty">${opts}</div>
<button class="cta" type="submit">Buy now — free shipping</button><p class="err" id="err" hidden></p>${canceled}
<div class="trust"><div>Secure checkout<br>by Stripe</div><div>Free US<br>shipping</div><div>30-day<br>returns</div></div></form>
<p class="note">For external use only. Do a patch test first, avoid the eye area and eyebrows, and stop using it if irritation occurs.</p></div></section>
<section class="sec" id="how"><h2>How to use</h2><div class="steps">
<div><b>1</b>Start with clean, dry skin. Tie hair back.</div>
<div><b>2</b>Apply an even, generous layer. Skip the eyes, brows, lips and hairline.</div>
<div><b>3</b>Relax 15–20 minutes until fully dry to the touch.</div>
<div><b>4</b>Lift an edge and peel slowly upward. Rinse and moisturize. Use 1–2 times a week.</div></div></section>
<section class="sec" id="faq"><h2>Questions</h2>
<details><summary>How long does shipping take?</summary><p>Orders ship from our US warehouse within 1–3 business days and usually arrive 2–8 business days after that. You get a tracking link by email as soon as it ships.</p></details>
<details><summary>Is shipping really free?</summary><p>Yes, to any US address. We don't ship outside the US yet.</p></details>
<details><summary>Is it real gold?</summary><p>The formula has a gold-toned shimmer. We don't make medical or skin-treatment claims; think of it as a fun, satisfying pampering mask.</p></details>
<details><summary>Does it hurt to peel?</summary><p>It shouldn't. Apply a thick, even layer, keep it away from eyebrows and the hairline, and peel slowly. If it sticks, rinse the rest off with warm water.</p></details>
<details><summary>Can I return it?</summary><p>Yes. Unopened tubes can be returned within 30 days of delivery, and anything that arrives damaged is replaced free. See <a href="/returns">returns</a>.</p></details></section>
<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, "\\u003c")}</script>
<script>
document.querySelectorAll('.thumbs img').forEach(function(t){t.onclick=function(){var v=document.getElementById('hero');document.querySelectorAll('.thumbs img').forEach(function(x){x.classList.remove('on')});t.classList.add('on');if(t.dataset.v){v.poster=t.src;v.style.display='';var i=document.getElementById('still');if(i)i.remove();v.play()}else{v.pause();v.style.display='none';var i=document.getElementById('still');if(!i){i=document.createElement('img');i.id='still';v.after(i)}i.src=t.src;i.alt=t.alt}}});
document.getElementById('buy').onsubmit=async function(e){e.preventDefault();var b=this.querySelector('button'),er=document.getElementById('err');b.disabled=true;b.textContent='Opening secure checkout…';er.hidden=true;
var packs=+this.querySelector('input[name=packs]:checked').value;try{if(window.ttq)ttq.track('InitiateCheckout',{value:packs*${PRODUCT.priceCents / 100},currency:'USD',contents:[{content_id:'${PRODUCT.slug}',quantity:packs}]});}catch(x){}
try{var r=await fetch('/api/checkout',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({packs:packs})});var j=await r.json();if(j.url){location.href=j.url;return}throw new Error(j.error||'Checkout failed')}catch(x){er.textContent=x.message+'. Please try again or email ${esc(env.SUPPORT_EMAIL)}.';er.hidden=false;b.disabled=false;b.textContent='Buy now — free shipping'}};
try{if(window.ttq)ttq.track('ViewContent',{value:${PRODUCT.priceCents / 100},currency:'USD',contents:[{content_id:'${PRODUCT.slug}'}]})}catch(x){}
</script>`;
  return layout(env, { body, path: "/" });
}

function infoPage(env, path) {
  const ra = returnAddress(env);
  const pages = {
    "/shipping": ["Shipping", `<p>We ship to US addresses only, free of charge.</p><p>Orders leave our US warehouse within 1–3 business days. Delivery usually takes 2–8 business days after that, so most orders arrive within about 3–10 business days of purchase. We email you a tracking link as soon as your order ships.</p><p>If your order hasn't arrived within 15 business days, email <a href="mailto:${esc(env.SUPPORT_EMAIL)}">${esc(env.SUPPORT_EMAIL)}</a> and we'll sort it out.</p>`],
    "/returns": ["Returns & refunds", `<p><b>30-day returns.</b> Unopened, unused tubes can be returned within 30 days of delivery for a refund of the item price. For hygiene reasons we can't take back opened or used tubes.</p><p><b>Damaged or wrong item?</b> Email a photo within 7 days of delivery and we'll send a replacement or refund, free.</p><p><b>How to return:</b> email <a href="mailto:${esc(env.SUPPORT_EMAIL)}">${esc(env.SUPPORT_EMAIL)}</a> with your order number, then mail the item to the return address below. Please send it to us — not to the address the parcel came from.</p><p>${ra ? addrHtml(ra) : "Our return address is in your shipping email."}</p><p>Refunds go back to your original payment method within 5 business days of the return arriving. Return postage is paid by the buyer unless the item was damaged or wrong.</p>`],
    "/privacy": ["Privacy", `<p>We collect your name, email, phone and shipping address only to process and ship your order and to contact you about it. Payments are handled by Stripe; we never see or store your card number. We share your shipping details with our fulfillment partner only to deliver your order. We don't sell your information. To have your data deleted, email <a href="mailto:${esc(env.SUPPORT_EMAIL)}">${esc(env.SUPPORT_EMAIL)}</a>.</p>`],
    "/terms": ["Terms", `<p>${esc(env.BRAND)} is operated by KnotStranded LLC, Camarillo, California. Prices are in US dollars. By ordering you confirm you're 18 or older and that the shipping address is in the US. The product is a cosmetic for external use only; patch test before use and stop if irritation occurs. Our liability is limited to the amount you paid for the order. Returns follow our <a href="/returns">returns policy</a>.</p>`],
    "/contact": ["Contact", `<p>Questions about an order? Email <a href="mailto:${esc(env.SUPPORT_EMAIL)}">${esc(env.SUPPORT_EMAIL)}</a> with your order number and we'll reply within one business day.</p><p>KnotStranded LLC · Camarillo, California</p>`],
  };
  const p = pages[path];
  return p ? layout(env, { title: p[0], path, body: `<section class="msg"><h1>${p[0]}</h1>${p[1]}</section>` }) : null;
}

function returnAddress(env) {
  try { return env.RETURN_ADDRESS ? JSON.parse(env.RETURN_ADDRESS) : null; } catch { return null; }
}
function addrHtml(a) {
  const x = a.address || {};
  return [a.name, x.line1, x.line2, `${x.city || ""}, ${x.state || ""} ${x.postal_code || ""}`].filter(Boolean).map(esc).join("<br>");
}

// ---------- Stripe ----------
function formEncode(obj, prefix = "", out = []) {
  for (const [k, v] of Object.entries(obj)) {
    if (v == null) continue;
    const key = prefix ? `${prefix}[${k}]` : k;
    if (typeof v === "object") formEncode(v, key, out);
    else out.push(`${encodeURIComponent(key)}=${encodeURIComponent(String(v))}`);
  }
  return out.join("&");
}
async function stripe(env, method, path, body) {
  if (!env.STRIPE_SECRET_KEY) throw new Error("Store is not connected to Stripe yet");
  const r = await fetch("https://api.stripe.com/v1" + path, { method, headers: { Authorization: `Bearer ${env.STRIPE_SECRET_KEY}`, "Content-Type": "application/x-www-form-urlencoded" }, body: body ? formEncode(body) : undefined });
  const j = await r.json();
  if (!r.ok) throw new Error("Stripe: " + (j.error?.message || r.status));
  return j;
}
async function createCheckout(env, packs) {
  return stripe(env, "POST", "/checkout/sessions", {
    mode: "payment",
    success_url: `${env.SITE_URL}/thanks?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${env.SITE_URL}/?canceled=1`,
    line_items: { 0: { quantity: packs, price_data: { currency: "usd", unit_amount: PRODUCT.priceCents, product_data: { name: PRODUCT.name, description: PRODUCT.sizeNote } } } },
    shipping_address_collection: { allowed_countries: { 0: "US" } },
    shipping_options: { 0: { shipping_rate_data: { type: "fixed_amount", display_name: "Free US shipping (3–10 business days)", fixed_amount: { amount: 0, currency: "usd" } } } },
    phone_number_collection: { enabled: "true" },
    payment_intent_data: { statement_descriptor_suffix: env.STATEMENT_SUFFIX.slice(0, 22), metadata: { packs: String(packs), store: "gildedglow" } },
    metadata: { packs: String(packs), store: "gildedglow" },
  });
}
async function verifyStripeSig(env, payload, header) {
  if (!env.STRIPE_WEBHOOK_SECRET || !header) return false;
  const parts = Object.fromEntries(header.split(",").map((p) => { const i = p.indexOf("="); return [p.slice(0, i), p.slice(i + 1)]; }));
  const sigs = header.split(",").filter((p) => p.startsWith("v1=")).map((p) => p.slice(3));
  if (!parts.t || !sigs.length || Math.abs(Date.now() / 1000 - Number(parts.t)) > 300) return false;
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(env.STRIPE_WEBHOOK_SECRET), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${parts.t}.${payload}`));
  const hex = [...new Uint8Array(mac)].map((b) => b.toString(16).padStart(2, "0")).join("");
  return sigs.some((s) => s.length === hex.length && [...s].reduce((a, c, i) => a | (c.charCodeAt(0) ^ hex.charCodeAt(i)), 0) === 0);
}

// ---------- orders ----------
async function saveOrderFromSession(env, s) {
  if (s.payment_status !== "paid") return null;
  const existing = await env.DB.prepare("SELECT * FROM orders WHERE stripe_session = ?").bind(s.id).first();
  if (existing) return existing;
  const packs = Math.max(1, Math.min(PRODUCT.maxPacks, Number(s.metadata?.packs) || 1));
  const ship = s.collected_information?.shipping_details || s.shipping_details || {};
  const cust = s.customer_details || {};
  const id = "GG" + Date.now().toString(36).toUpperCase().slice(-6) + Math.random().toString(36).slice(2, 5).toUpperCase();
  const t = now();
  await env.DB.prepare(`INSERT OR IGNORE INTO orders (id, stripe_session, status, packs, units, amount_cents, buyer_name, buyer_email, buyer_phone, ship_json, attempts, created_at, updated_at)
    VALUES (?, ?, 'paid', ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`)
    .bind(id, s.id, packs, packs * PRODUCT.packSize, s.amount_total || packs * PRODUCT.priceCents, ship.name || cust.name || "", cust.email || "", cust.phone || "", JSON.stringify({ name: ship.name || cust.name || "", phone: cust.phone || "", address: ship.address || cust.address || {} }), t, t).run();
  const o = await env.DB.prepare("SELECT * FROM orders WHERE stripe_session = ?").bind(s.id).first();
  if (o && o.id === id) {
    await sendEmail(env, o.buyer_email, `Order ${o.id} confirmed`, emailConfirm(env, o));
    if (env.ORDER_ALERT_EMAIL) await sendEmail(env, env.ORDER_ALERT_EMAIL, `New ${env.BRAND} order ${o.id} — ${money(o.amount_cents)}`, `<p>${o.packs} pack(s) (${o.units} tubes) for ${esc(o.buyer_name)}, ${esc(o.buyer_email)}.</p><p>It goes to CJ automatically. <a href="${env.SITE_URL}/admin">Admin</a></p>`);
  }
  return o;
}

// ---------- CJ ----------
const CJ = "https://developers.cjdropshipping.com/api2.0/v1";
async function cjToken(env) {
  const row = await env.DB.prepare("SELECT v, exp FROM kv WHERE k = 'cj_token'").first();
  if (row && row.exp > Date.now() + 3600e3) return row.v;
  if (!env.CJ_API_KEY) throw new Error("CJ_API_KEY is not set");
  const r = await fetch(CJ + "/authentication/getAccessToken", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ apiKey: env.CJ_API_KEY }) });
  const j = await r.json();
  if (!j.result || !j.data?.accessToken) throw new Error("CJ sign-in failed: " + (j.message || r.status));
  const exp = j.data.accessTokenExpiryDate ? Date.parse(j.data.accessTokenExpiryDate) : Date.now() + 14 * 864e5;
  await env.DB.prepare("INSERT OR REPLACE INTO kv (k, v, exp) VALUES ('cj_token', ?, ?)").bind(j.data.accessToken, exp).run();
  return j.data.accessToken;
}
async function cj(env, method, path, body) {
  const tok = await cjToken(env);
  const r = await fetch(CJ + path, { method, headers: { "CJ-Access-Token": tok, "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json();
  if (!j.result) throw new Error(`CJ ${path}: ${j.message || r.status}`);
  return j.data;
}
async function pickLogistic(env, zip, units) {
  try {
    const opts = await cj(env, "POST", "/logistic/freightCalculate", { startCountryCode: env.CJ_FROM_COUNTRY, endCountryCode: "US", zip, products: [{ quantity: units, vid: PRODUCT.cjVid }] });
    const ok = (opts || []).filter((o) => o.logisticName && o.logisticPrice != null).filter((o) => { const m = String(o.logisticAging || "").match(/(\d+)\D*$/); return !m || Number(m[1]) <= 10; });
    ok.sort((a, b) => a.logisticPrice - b.logisticPrice);
    if (ok[0]) return { name: ok[0].logisticName, price: ok[0].logisticPrice };
  } catch (e) { /* fall back */ }
  return { name: env.CJ_LOGISTIC_NAME, price: null };
}
function cjPayload(env, o, logisticName) {
  const s = JSON.parse(o.ship_json || "{}"), a = s.address || {};
  return {
    orderNumber: o.id, shippingCountryCode: "US", shippingCountry: "United States", shippingProvince: a.state || "", shippingCity: a.city || "",
    shippingAddress: a.line1 || "", shippingAddress2: a.line2 || "", shippingZip: a.postal_code || "", shippingCustomerName: s.name || o.buyer_name || "",
    shippingPhone: s.phone || o.buyer_phone || "0000000000", email: "", remark: `${env.BRAND} order ${o.id}. No invoice or prices in the parcel.`,
    logisticName, fromCountryCode: env.CJ_FROM_COUNTRY, payType: Number(env.CJ_PAY_TYPE), products: [{ vid: PRODUCT.cjVid, quantity: o.units }],
  };
}
async function sendToCJ(env, o) {
  const a = JSON.parse(o.ship_json || "{}").address || {};
  const lg = await pickLogistic(env, a.postal_code || "", o.units);
  const body = cjPayload(env, o, lg.name);
  if (env.DRY_RUN === "1") {
    await env.DB.prepare("UPDATE orders SET last_error = ?, logistic = ?, updated_at = ? WHERE id = ?").bind("DRY RUN, not sent: " + JSON.stringify(body).slice(0, 900), lg.name, now(), o.id).run();
    return;
  }
  const d = await cj(env, "POST", "/shopping/order/createOrderV2", body);
  const cjId = d?.orderId || d?.id || null;
  await env.DB.prepare("UPDATE orders SET status = 'sent_to_cj', cj_order_id = ?, logistic = ?, last_error = NULL, updated_at = ? WHERE id = ?").bind(cjId, lg.name, now(), o.id).run();
}
async function checkTracking(env, o) {
  const d = await cj(env, "GET", `/shopping/order/getOrderDetail?orderId=${encodeURIComponent(o.cj_order_id)}`);
  const tn = d?.trackNumber;
  if (tn) await markShipped(env, o, tn, d?.logisticName || o.logistic);
}
async function markShipped(env, o, tracking, carrier) {
  const url = `https://t.17track.net/en#nums=${encodeURIComponent(tracking)}`;
  await env.DB.prepare("UPDATE orders SET status = 'shipped', tracking = ?, tracking_url = ?, shipped_at = ?, updated_at = ? WHERE id = ?").bind(tracking, url, now(), now(), o.id).run();
  await sendEmail(env, o.buyer_email, `Your ${env.BRAND} order ${o.id} has shipped`, emailShipped(env, { ...o, tracking, tracking_url: url }));
}

async function fulfill(env) {
  const log = [];
  const paid = await env.DB.prepare("SELECT * FROM orders WHERE status = 'paid' AND attempts < 6 ORDER BY created_at LIMIT 20").all();
  for (const o of paid.results || []) {
    if (env.DRY_RUN === "1") { await sendToCJ(env, o).catch((e) => log.push(`${o.id}: ${e.message}`)); log.push(`${o.id}: dry run`); continue; }
    // Claim the order so two runs (webhook + thank-you page + cron) can never send it to CJ twice.
    const claim = await env.DB.prepare("UPDATE orders SET status = 'sending', updated_at = ? WHERE id = ? AND status = 'paid'").bind(now(), o.id).run();
    if (!claim.meta?.changes) continue;
    try { await sendToCJ(env, o); log.push(`${o.id}: sent to CJ`); }
    catch (e) {
      await env.DB.prepare("UPDATE orders SET status = 'paid', attempts = attempts + 1, last_error = ?, updated_at = ? WHERE id = ?").bind(String(e.message).slice(0, 500), now(), o.id).run();
      log.push(`${o.id}: ${e.message}`);
      if (o.attempts === 2 && env.ORDER_ALERT_EMAIL) await sendEmail(env, env.ORDER_ALERT_EMAIL, `${env.BRAND}: order ${o.id} can't reach CJ`, `<p>${esc(e.message)}</p><p><a href="${env.SITE_URL}/admin">Open admin</a></p>`);
    }
  }
  const sent = await env.DB.prepare("SELECT * FROM orders WHERE status = 'sent_to_cj' AND cj_order_id IS NOT NULL LIMIT 30").all();
  for (const o of sent.results || []) {
    try { await checkTracking(env, o); } catch (e) { log.push(`${o.id} tracking: ${e.message}`); }
  }
  const days = Number(env.FOLLOWUP_DAYS) || 7;
  const due = await env.DB.prepare("SELECT * FROM orders WHERE status = 'shipped' AND followup_sent = 0 AND shipped_at < ?").bind(new Date(Date.now() - days * 864e5).toISOString()).all();
  for (const o of due.results || []) {
    await sendEmail(env, o.buyer_email, `How's your ${PRODUCT.short}?`, emailFollowup(env, o));
    await env.DB.prepare("UPDATE orders SET followup_sent = 1, updated_at = ? WHERE id = ?").bind(now(), o.id).run();
    log.push(`${o.id}: follow-up sent`);
  }
  return log;
}

// ---------- email ----------
async function sendEmail(env, to, subject, body) {
  if (!to || !env.RESEND_API_KEY || !env.FROM_EMAIL) return;
  try {
    await fetch("https://api.resend.com/emails", { method: "POST", headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, "Content-Type": "application/json" }, body: JSON.stringify({ from: env.FROM_EMAIL, to: [to], reply_to: env.SUPPORT_EMAIL || undefined, subject, html: emailShell(env, body) }) });
  } catch (e) { console.log("email failed", e.message); }
}
const emailShell = (env, b) => `<div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;color:#1d1a16;line-height:1.5"><h2 style="font-family:Georgia,serif;color:#b8892e">${esc(env.BRAND)}</h2>${b}<p style="color:#6f675c;font-size:13px;margin-top:28px">Questions? Just reply to this email or write to ${esc(env.SUPPORT_EMAIL)}.</p></div>`;
const emailConfirm = (env, o) => `<p>Hi ${esc((o.buyer_name || "").split(" ")[0] || "there")},</p><p>Thanks for your order! We've got it: <b>${o.packs} × ${esc(PRODUCT.name)}</b> (${o.units} tubes), ${money(o.amount_cents)}, free shipping.</p><p>Order number: <b>${o.id}</b></p><p>It ships from our US warehouse within 1–3 business days, and we'll email your tracking link as soon as it's on its way.</p>`;
function returnBlock(env) {
  const ra = returnAddress(env);
  return `<p><b>Need to return it?</b> Unopened tubes can be returned within 30 days of delivery. Reply to this email with your order number, then mail the item <b>directly to us</b> (not to the address on the parcel):</p><p style="background:#fbf6ea;padding:12px;border-radius:8px">${ra ? addrHtml(ra) : "Reply to this email and we'll send the return address."}</p><p>If anything arrives damaged, just send us a photo and we'll replace it free.</p>`;
}
const emailShipped = (env, o) => `<p>Good news — order <b>${o.id}</b> is on its way.</p><p>Tracking number: <b>${esc(o.tracking)}</b><br><a href="${o.tracking_url}">Track your package</a> (tracking can take a day to show up).</p><p>Delivery usually takes 2–8 business days.</p><p><b>Tip:</b> apply a thick, even layer, keep it off brows and hairline, wait until fully dry, then peel slowly.</p>${returnBlock(env)}`;
const emailFollowup = (env, o) => `<p>Hi ${esc((o.buyer_name || "").split(" ")[0] || "there")},</p><p>Your ${esc(PRODUCT.short)} should have arrived by now. We hope peel night was as satisfying as it looks!</p><p>Not happy with it? That's okay.</p>${returnBlock(env)}<p>Order number: ${o.id}</p>`;

// ---------- admin ----------
function isAdmin(env, req, url) {
  const t = url.searchParams.get("token") || (req.headers.get("cookie") || "").match(/gg_admin=([^;]+)/)?.[1];
  return env.ADMIN_TOKEN && t === env.ADMIN_TOKEN;
}
async function adminPage(env, url, msg = "") {
  const rows = await env.DB.prepare("SELECT * FROM orders ORDER BY created_at DESC LIMIT 200").all();
  const tot = await env.DB.prepare("SELECT COUNT(*) n, COALESCE(SUM(amount_cents),0) c FROM orders").first();
  const tr = (rows.results || []).map((o) => {
    const a = JSON.parse(o.ship_json || "{}").address || {};
    return `<tr><td><b>${o.id}</b><br>${o.created_at.slice(0, 16).replace("T", " ")}</td><td>${esc(o.status)}${o.last_error ? `<br><span class="err">${esc(o.last_error)}</span>` : ""}</td><td>${o.packs} pk / ${o.units} tubes<br>${money(o.amount_cents)}</td><td>${esc(o.buyer_name)}<br>${esc(o.buyer_email)}<br>${esc(a.city || "")}, ${esc(a.state || "")} ${esc(a.postal_code || "")}</td><td>${esc(o.cj_order_id || "")}<br>${esc(o.logistic || "")}</td><td>${o.tracking ? `<a href="${o.tracking_url}">${esc(o.tracking)}</a>` : `<form method="post" action="/admin/ship"><input type="hidden" name="id" value="${o.id}"><input name="tracking" placeholder="tracking #" size="12"><button>Mark shipped</button></form>`}${o.status === "paid" ? `<form method="post" action="/admin/retry"><input type="hidden" name="id" value="${o.id}"><button>Retry CJ</button></form>` : ""}</td></tr>`;
  }).join("");
  return layout(env, { title: "Admin", path: "/admin", body: `<section class="msg" style="max-width:1100px"><h1>Orders</h1><p>${tot.n} orders · ${money(tot.c)} revenue · CJ mode: ${env.DRY_RUN === "1" ? "<b>DRY RUN (orders not sent)</b>" : env.CJ_PAY_TYPE === "2" ? "live, paid from CJ balance" : "live, unpaid (pay in CJ)"}</p>${msg ? `<p><b>${esc(msg)}</b></p>` : ""}<form method="post" action="/admin/run"><button class="cta" style="width:auto;padding:10px 16px">Run fulfillment now</button></form><table class="adm"><tr><th>Order</th><th>Status</th><th>Qty</th><th>Buyer</th><th>CJ</th><th>Tracking</th></tr>${tr || '<tr><td colspan="6">No orders yet.</td></tr>'}</table></section>` });
}

// ---------- media (served from the R2 bucket bound as MEDIA, with range support for the video) ----------
async function serveMedia(env, req, key) {
  if (!env.MEDIA) return null;
  const head = await env.MEDIA.head(key);
  if (!head) return new Response("Not found", { status: 404 });
  const h = new Headers();
  head.writeHttpMetadata(h);
  h.set("etag", head.httpEtag);
  h.set("accept-ranges", "bytes");
  h.set("cache-control", "public, max-age=86400");
  if (req.headers.get("if-none-match") === head.httpEtag) return new Response(null, { status: 304, headers: h });
  const m = (req.headers.get("range") || "").match(/^bytes=(\d*)-(\d*)$/);
  if (m && (m[1] || m[2])) {
    const size = head.size;
    let start = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]));
    let end = m[1] && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
    if (start >= size || start > end) return new Response(null, { status: 416, headers: { "content-range": `bytes */${size}` } });
    const obj = await env.MEDIA.get(key, { range: { offset: start, length: end - start + 1 } });
    h.set("content-range", `bytes ${start}-${end}/${size}`);
    h.set("content-length", String(end - start + 1));
    return new Response(req.method === "HEAD" ? null : obj.body, { status: 206, headers: h });
  }
  h.set("content-length", String(head.size));
  if (req.method === "HEAD") return new Response(null, { headers: h });
  const obj = await env.MEDIA.get(key);
  return new Response(obj.body, { headers: h });
}

// ---------- router ----------
export default {
  async fetch(req, rawEnv, ctx) {
    const env = cfg(rawEnv);
    const url = new URL(req.url);
    const p = url.pathname;
    try {
      if ((req.method === "GET" || req.method === "HEAD") && /^\/img\/[a-z0-9._-]+$/i.test(p)) { const m = await serveMedia(env, req, p.slice(1)); if (m) return m; }
      if (req.method === "GET" && (p === "/" || p === "/p/" + PRODUCT.slug)) return html(productPage(env, url));
      if (req.method === "POST" && p === "/api/checkout") {
        const b = await req.json().catch(() => ({}));
        const packs = Math.max(1, Math.min(PRODUCT.maxPacks, parseInt(b.packs, 10) || 1));
        const s = await createCheckout(env, packs);
        return json({ url: s.url });
      }
      if (req.method === "POST" && p === "/stripe/webhook") {
        const payload = await req.text();
        if (!(await verifyStripeSig(env, payload, req.headers.get("stripe-signature")))) return new Response("bad signature", { status: 400 });
        const ev = JSON.parse(payload);
        if ((ev.type === "checkout.session.completed" || ev.type === "checkout.session.async_payment_succeeded") && ev.data?.object?.metadata?.store === "gildedglow") {
          const o = await saveOrderFromSession(env, ev.data.object);
          if (o && o.status === "paid") ctx.waitUntil(fulfill(env).catch((e) => console.log("fulfill", e.message)));
        }
        return new Response("ok");
      }
      if (req.method === "GET" && p === "/thanks") {
        let o = null;
        const sid = url.searchParams.get("session_id");
        if (sid && /^cs_[A-Za-z0-9_]+$/.test(sid)) {
          try { const s = await stripe(env, "GET", "/checkout/sessions/" + sid); o = await saveOrderFromSession(env, s); if (o) ctx.waitUntil(fulfill(env).catch(() => {})); } catch (e) { console.log("thanks", e.message); }
        }
        const px = o && env.TIKTOK_PIXEL_ID ? `<script>try{ttq.track('CompletePayment',{value:${o.amount_cents / 100},currency:'USD',contents:[{content_id:'${PRODUCT.slug}',quantity:${o.packs}}]},{event_id:'${o.id}'})}catch(x){}</script>` : "";
        return html(layout(env, { title: "Thank you", path: "/thanks", body: `<section class="msg"><h1>Thank you!</h1>${o ? `<p>Your order <b>${o.id}</b> is confirmed: ${o.packs} × ${esc(PRODUCT.name)}. A confirmation is on its way to ${esc(o.buyer_email)}.</p>` : "<p>Your payment went through. A confirmation email is on its way.</p>"}<p>It ships from our US warehouse within 1–3 business days, and we'll email you tracking as soon as it leaves.</p><p><a href="/">Back to the store</a></p></section>${px}` }));
      }
      if (req.method === "GET") { const ip = infoPage(env, p); if (ip) return html(ip); }
      if (p.startsWith("/admin")) {
        if (!isAdmin(env, req, url)) return new Response("Not found", { status: 404 });
        const cookie = { "set-cookie": `gg_admin=${env.ADMIN_TOKEN}; Path=/admin; HttpOnly; Secure; SameSite=Strict; Max-Age=2592000` };
        if (req.method === "GET" && p === "/admin") return html(await adminPage(env, url), 200, cookie);
        if (req.method === "POST") {
          const f = await req.formData();
          let msg = "";
          if (p === "/admin/run") msg = (await fulfill(env)).join(" · ") || "Nothing to do.";
          if (p === "/admin/retry") { await env.DB.prepare("UPDATE orders SET attempts = 0 WHERE id = ? AND status = 'paid'").bind(f.get("id")).run(); msg = (await fulfill(env)).join(" · ") || "Nothing to do."; }
          if (p === "/admin/ship") { const o = await env.DB.prepare("SELECT * FROM orders WHERE id = ?").bind(f.get("id")).first(); const t = String(f.get("tracking") || "").trim(); if (o && t) { await markShipped(env, o, t, o.logistic); msg = `${o.id} marked shipped; buyer emailed.`; } }
          return html(await adminPage(env, url, msg));
        }
      }
      return html(layout(env, { title: "Not found", body: `<section class="msg"><h1>Page not found</h1><p><a href="/">Go to the store</a></p></section>` }), 404);
    } catch (e) {
      console.log("error", p, e.message);
      if (p.startsWith("/api/")) return json({ error: e.message }, 500);
      return html(layout(env, { title: "Something went wrong", body: `<section class="msg"><h1>Something went wrong</h1><p>Please try again, or email ${esc(env.SUPPORT_EMAIL)}.</p></section>` }), 500);
    }
  },
  async scheduled(event, rawEnv, ctx) {
    ctx.waitUntil(fulfill(cfg(rawEnv)).then((l) => l.length && console.log(l.join("\n"))));
  },
};
