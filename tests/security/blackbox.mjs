// Black-box security & system tests for Arnvix Dinein. Uses only public endpoints and demo accounts.
// Usage: node blackbox.mjs [phase]   phase = "before" | "after" (after = expect the hardening fixes)
const SITE = "https://arnvix-dinein.vercel.app";
const SB = process.env.SUPABASE_URL;
const KEY = process.env.SUPABASE_PUBLISHABLE_KEY;
const DEMO_TOKEN = "9c4cfadeebe41f695a";
const OTHER = { restaurant: "2b3092c1-e9d6-4126-8c87-21be958dd255", table: "50dcbcab-0100-4591-a495-fdbbe2c3ce15" };
const PHASE = process.argv[2] || "before";
const results = [];
const rec = (area, name, pass, detail = "") => { results.push({ area, name, pass, detail: String(detail).slice(0, 160) }); };

async function rest(path, { method = "GET", body, jwt, headers = {} } = {}) {
  const r = await fetch(SB + path, { method, headers: { apikey: KEY, Authorization: `Bearer ${jwt || KEY}`, "content-type": "application/json", Prefer: "return=representation", ...headers }, body: body ? JSON.stringify(body) : undefined });
  let j = null; const t = await r.text(); try { j = JSON.parse(t); } catch { j = t; }
  return { status: r.status, body: j };
}
const rpc = (fn, args, jwt) => rest(`/rest/v1/rpc/${fn}`, { method: "POST", body: args, jwt });
const errText = (r) => JSON.stringify(r.body);
async function login(email, password = "Demo@1234") {
  const r = await fetch(`${SB}/auth/v1/token?grant_type=password`, { method: "POST", headers: { apikey: KEY, "content-type": "application/json" }, body: JSON.stringify({ email, password }) });
  const j = await r.json().catch(() => ({})); return { status: r.status, jwt: j.access_token, body: j };
}

// ---------- Anonymous (competitor without an account) ----------
const tables = ["restaurants","staff","bills","orders","order_items","payments","menu_items","categories","dining_tables","inventory_items","inventory_txns","recipe_lines","service_requests","subscription_invoices","platform_admins"];
for (const t of tables) {
  const r = await rest(`/rest/v1/${t}?select=*&limit=5`);
  const leaked = r.status === 200 && Array.isArray(r.body) && r.body.length > 0;
  rec("Tenant isolation (anon)", `anon cannot read ${t}`, !leaked, `${r.status} rows=${Array.isArray(r.body) ? r.body.length : "-"}`);
}
{ const r = await rest(`/rest/v1/orders`, { method: "POST", body: { restaurant_id: OTHER.restaurant, table_id: OTHER.table, status: "placed", source: "qr" } });
  rec("Tenant isolation (anon)", "anon cannot insert orders directly", r.status >= 400, r.status); }
{ const r = await rest(`/rest/v1/platform_settings?id=eq.1`, { method: "PATCH", body: { demo_payments: true } });
  rec("Tenant isolation (anon)", "anon cannot change platform settings", r.status >= 400 || (Array.isArray(r.body) && r.body.length === 0), r.status); }
for (const fn of ["gateway_mark_paid", "gateway_bill_for_payment", "gateway_sub_mark_paid"]) {
  const args = fn === "gateway_mark_paid" ? { p_secret: "guess", p_provider_order: "x", p_payment_id: "x", p_method: "x" } : fn === "gateway_bill_for_payment" ? { p_secret: "guess", p_token: DEMO_TOKEN } : { p_secret: "guess", p_order: "x", p_payment: "x" };
  const r = await rpc(fn, args); rec("Payment tampering", `${fn} rejects a guessed secret`, r.status >= 400 && /FORBIDDEN/.test(errText(r)), r.status + " " + errText(r));
}
{ const r = await rpc("platform_setup_first_admin", { p_code: "AAAA", p_email: "x@example.com", p_password: "Password1!", p_name: "x" });
  rec("Privilege escalation", "first-admin setup is closed", r.status >= 400 && /SETUP_DONE/.test(errText(r)), errText(r)); }
for (const fn of ["platform_restaurants", "platform_stats", "sales_report", "owner_add_staff"]) {
  const r = await rpc(fn, fn === "sales_report" ? { p_from: "2026-01-01", p_to: "2026-12-31" } : fn === "owner_add_staff" ? { p_email: "a@b.co", p_password: "12345678", p_name: "ab", p_role: "owner" } : {});
  rec("Privilege escalation", `anon cannot call ${fn}`, r.status >= 400, r.status);
}
// Scraping: QR tokens must not be guessable
{ const r = await rpc("guest_menu", { p_token: "000000000000000000" }); rec("Anti-scraping", "random QR token is rejected", r.status >= 400 && /TABLE_NOT_FOUND/.test(errText(r)), errText(r)); }
{ const r = await rpc("guest_menu", { p_token: DEMO_TOKEN });
  const ok = r.status === 200 && r.body?.restaurant?.name;
  rec("System", "guest menu loads from QR", !!ok, r.status);
  const keys = ok ? Object.keys(r.body.restaurant) : [];
  rec("Data exposure", "guest menu has no owner/billing fields", !keys.some((k) => ["owner_phone","owner_name","email","plan_id","paid_until","status","legal_name"].includes(k)), keys.join(","));
  const items = r.body?.items || []; globalThis.ITEM = items.find((i) => i.is_available)?.id;
}
// Server-side validation on guest ordering (all should be rejected, nothing created)
const bad = [
  ["empty order", { p_items: [] }, /EMPTY_ORDER/],
  ["qty 0", { p_items: [{ id: globalThis.ITEM, qty: 0 }] }, /INVALID_QTY/],
  ["qty 9999", { p_items: [{ id: globalThis.ITEM, qty: 9999 }] }, /INVALID_QTY/],
  ["fractional / text qty", { p_items: [{ id: globalThis.ITEM, qty: "abc" }] }, /invalid input|INVALID_QTY|BAD_ITEM/],
  ["non-uuid item id", { p_items: [{ id: "1 or 1=1", qty: 1 }] }, /invalid input|ITEM_NOT_FOUND|BAD_ITEM/],
  ["item from another restaurant", { p_items: [{ id: "00000000-0000-0000-0000-000000000000", qty: 1 }] }, /ITEM_NOT_FOUND/],
  ["41 lines", { p_items: Array.from({ length: 41 }, () => ({ id: globalThis.ITEM, qty: 1 })) }, /TOO_MANY_ITEMS/],
  ["items not an array", { p_items: { id: globalThis.ITEM } }, /EMPTY_ORDER|BAD_ITEMS/],
];
for (const [n, a, re] of bad) {
  const r = await rpc("guest_place_order", { p_token: DEMO_TOKEN, p_note: null, p_name: null, ...a });
  rec("Server-side validation", `guest order rejects ${n}`, r.status >= 400 && re.test(errText(r)), errText(r));
}
{ const r = await rpc("guest_request", { p_token: DEMO_TOKEN, p_kind: "<script>" }); rec("Server-side validation", "waiter call rejects unknown kind", r.status >= 400 && /BAD_KIND/.test(errText(r)), errText(r)); }
if (PHASE === "after") {
  const big = "x".repeat(5000);
  const r = await rpc("guest_place_order", { p_token: DEMO_TOKEN, p_items: [{ id: globalThis.ITEM, qty: 1 }], p_note: null, p_name: big });
  rec("Server-side validation", "guest order rejects a 5000-char name", r.status >= 400 && /BAD_NAME|TOO_LONG/.test(errText(r)), errText(r));
}

// ---------- API routes on the website ----------
async function site(path, init) { const r = await fetch(SITE + path, init); return { status: r.status, headers: r.headers, text: await r.text() }; }
{ const r = await site("/api/pay/create", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ token: "x".repeat(500) }) });
  rec("Server-side validation", "/api/pay/create rejects junk", r.status === 400, r.status + " " + r.text); }
{ const r = await site("/api/pay/verify", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ razorpay_order_id: "o", razorpay_payment_id: "p", razorpay_signature: "s" }) });
  rec("Payment tampering", "/api/pay/verify rejects forged signature", r.status >= 400, r.status + " " + r.text); }
{ const r = await site("/api/pay/webhook", { method: "POST", headers: { "x-razorpay-signature": "forged" }, body: JSON.stringify({ event: "payment.captured", payload: { payment: { entity: { id: "pay_x", order_id: "order_x" } } } }) });
  rec("Payment tampering", "webhook rejects forged signature", r.status === 400, r.status); }
{ const r = await site("/api/billing/create", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
  rec("Server-side validation", "/api/billing/create needs a login", r.status >= 400, r.status); }
{ const r = await site("/api/pay/create", { method: "POST", headers: { "content-type": "application/json" }, body: "not json" });
  rec("Server-side validation", "/api/pay/create survives malformed JSON", r.status === 400, r.status); }

// ---------- Security headers ----------
{ const r = await site("/login"); const h = r.headers;
  const want = { "x-frame-options": /DENY|SAMEORIGIN/i, "x-content-type-options": /nosniff/i, "referrer-policy": /./, "content-security-policy": /frame-ancestors/, "permissions-policy": /./, "strict-transport-security": /max-age/ };
  for (const [k, re] of Object.entries(want)) rec("Security headers", `${k} present`, re.test(h.get(k) || ""), h.get(k) || "missing");
  rec("Data exposure", "no x-powered-by header", !h.get("x-powered-by"), h.get("x-powered-by") || "absent");
  rec("Code exposure", "no source maps referenced", !/sourceMappingURL/.test(r.text), "");
  rec("Code exposure", "no server secrets in HTML", !/GATEWAY_SECRET|RAZORPAY_KEY_SECRET|service_role/.test(r.text), ""); }
{ const r = await site("/_next/static/chunks/app/page.js.map"); rec("Code exposure", "source map not served", r.status === 404, r.status); }

// ---------- Authenticated: demo staff ----------
const waiter = await login("waiter@example.com"); rec("System", "demo waiter can log in", !!waiter.jwt, waiter.status);
const owner = await login("owner@example.com"); rec("System", "demo owner can log in", !!owner.jwt, owner.status);
if (waiter.jwt) {
  const W = waiter.jwt;
  { const r = await rest(`/rest/v1/restaurants?select=id,name`, { jwt: W }); rec("Tenant isolation", "waiter sees only own restaurant", Array.isArray(r.body) && r.body.length === 1 && r.body[0].id !== OTHER.restaurant, JSON.stringify(r.body)); }
  { const r = await rest(`/rest/v1/dining_tables?select=id&restaurant_id=eq.${OTHER.restaurant}`, { jwt: W }); rec("Tenant isolation", "waiter cannot read another restaurant's tables", Array.isArray(r.body) && r.body.length === 0, JSON.stringify(r.body)); }
  { const r = await rpc("staff_place_order", { p_table: OTHER.table, p_items: [{ id: globalThis.ITEM, qty: 1 }], p_note: null }, W); rec("Tenant isolation", "waiter cannot order on another restaurant's table", r.status >= 400 && /FORBIDDEN/.test(errText(r)), errText(r)); }
  { const r = await rest(`/rest/v1/menu_items?id=eq.${globalThis.ITEM}`, { method: "PATCH", body: { price: 1 }, jwt: W }); rec("Privilege escalation", "waiter cannot change menu prices", r.status >= 400 || (Array.isArray(r.body) && r.body.length === 0), r.status + " " + errText(r)); }
  { const r = await rpc("sales_report", { p_from: "2026-01-01", p_to: "2026-12-31" }, W); rec("Privilege escalation", "waiter cannot read sales report", r.status >= 400, r.status); }
  { const r = await rpc("platform_restaurants", {}, W); rec("Privilege escalation", "waiter cannot list platform restaurants", r.status >= 400, r.status); }
  { const r = await rest(`/rest/v1/staff`, { method: "POST", body: { user_id: "00000000-0000-0000-0000-000000000001", restaurant_id: OTHER.restaurant, name: "x", role: "owner" }, jwt: W }); rec("Privilege escalation", "waiter cannot add staff to another restaurant", r.status >= 400, r.status); }
  { const r = await rest(`/rest/v1/restaurants?id=neq.${OTHER.restaurant}`, { method: "PATCH", body: { name: "hacked" }, jwt: W }); rec("Privilege escalation", "waiter cannot edit restaurant", r.status >= 400 || (Array.isArray(r.body) && r.body.length === 0), r.status); }
}
if (owner.jwt) {
  const O = owner.jwt;
  { const r = await rest(`/rest/v1/menu_items`, { method: "POST", body: { restaurant_id: OTHER.restaurant, name: "spam", price: 1 }, jwt: O }); rec("Tenant isolation", "owner cannot insert into another restaurant's menu", r.status >= 400, r.status + " " + errText(r)); }
  { const r = await rest(`/rest/v1/restaurants?select=id`, { jwt: O }); rec("Tenant isolation", "owner sees only own restaurant", Array.isArray(r.body) && r.body.length === 1, JSON.stringify(r.body)); }
  { const r = await rest(`/rest/v1/subscription_invoices?select=id,restaurant_id`, { jwt: O }); rec("Tenant isolation", "owner sees only own invoices", Array.isArray(r.body) && r.body.every((x) => x.restaurant_id !== OTHER.restaurant), (r.body?.length ?? "-") + " rows"); }
  { const r = await rest(`/rest/v1/restaurants?select=id`, { method: "PATCH", body: { paid_until: "2099-01-01T00:00:00Z" }, jwt: O }); rec("Billing tampering", "owner cannot extend own subscription", r.status >= 400, r.status + " " + errText(r)); }
  if (PHASE === "after") {
    { const r = await rest(`/rest/v1/menu_items`, { method: "POST", body: { restaurant_id: "5bdd1866-baa5-4f87-814f-b5fa6458e988", name: "x", price: -5 }, jwt: O }); rec("Server-side validation", "menu rejects negative price", r.status >= 400, r.status); }
    { const r = await rest(`/rest/v1/menu_items?id=eq.${globalThis.ITEM}`, { method: "PATCH", body: { gst_rate: 500 }, jwt: O }); rec("Server-side validation", "menu rejects GST 500%", r.status >= 400, r.status + " " + errText(r)); }
    { const r = await rest(`/rest/v1/menu_items?id=eq.${globalThis.ITEM}`, { method: "PATCH", body: { image_url: "javascript:alert(1)" }, jwt: O }); rec("Server-side validation", "menu rejects javascript: image URL", r.status >= 400, r.status + " " + errText(r)); }
  }
}

// ---------- Rate limits ----------
{ let got429 = false, codes = [];
  for (let i = 0; i < 12; i++) { const r = await login(`nobody-${Date.now()}@example.com`, "wrong-pass-123"); codes.push(r.status); if (r.status === 429) { got429 = true; break; } }
  rec("Rate limiting", "login brute force eventually blocked (12 tries)", got429, codes.join(",")); }
if (PHASE === "after") {
  let blocked = false, codes = [];
  for (let i = 0; i < 40; i++) { const r = await rpc("guest_menu", { p_token: "zz" + String(i).padStart(16, "0") }); codes.push(r.status); if (/RATE_LIMITED/.test(errText(r))) { blocked = true; break; } }
  rec("Rate limiting", "QR token guessing gets rate limited", blocked, `${codes.length} tries`);
}

const fails = results.filter((r) => !r.pass);
for (const r of results) console.log(`${r.pass ? "PASS" : "FAIL"} | ${r.area} | ${r.name} | ${r.detail}`);
console.log(`\n${results.length - fails.length}/${results.length} passed`);
