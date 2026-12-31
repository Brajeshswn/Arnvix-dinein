"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useParams } from "next/navigation";
import Script from "next/script";
import { sb } from "@/lib/supabase";
import { errMsg, inr, inr0, istTime } from "@/lib/format";
import { brandStyle } from "@/lib/brand";
import { playSound, unlockAudio, type SoundKind } from "@/lib/sounds";

type GItem = { id: string; category_id: string | null; name: string; description: string | null; price: number; gst_rate: number;
  is_veg: boolean; is_available: boolean; is_bestseller: boolean; image_url: string | null; prep_minutes: number };
type GMenu = { restaurant: { name: string; address: string | null; phone: string | null; upi_vpa: string | null; upi_payee: string;
  service_charge_pct: number; demo_mode: boolean; gstin: string | null; logo_url?: string | null; brand_color?: string | null; accepting?: boolean };
  table: { id: string; label: string; area: string }; categories: { id: string; name: string }[]; items: GItem[] };
type GOrder = { id: string; kot_no: number; status: string; created_at: string; items: { name: string; qty: number; price: number; is_veg: boolean }[] };
type GBill = { bill: null | { id: string; status: string; invoice_no: string | null; subtotal: number; discount: number; service_charge: number;
  cgst: number; sgst: number; round_off: number; total: number; paid_amount?: number; payment_method: string | null; paid_at: string | null };
  orders: GOrder[]; table_status: string; access?: "open" | "allowed" | "pending" | "denied" | "none"; phones?: GPhone[] };
type GPhone = { id: string; name: string | null; status: "allowed" | "pending" | "denied"; me: boolean };
type CartLine = { id: string; qty: number; note?: string };

declare global { interface Window { Razorpay?: new (opts: Record<string, unknown>) => { open: () => void } } }

const STATUS_STEPS = ["placed", "accepted", "preparing", "ready", "served"];
const STATUS_LABEL: Record<string, string> = { placed: "Sent to restaurant", accepted: "Accepted", preparing: "Being prepared",
  ready: "Ready, coming to your table", served: "Served", cancelled: "Cancelled" };

// A random secret that identifies this phone's browser on this table. The first order locks the table to it.
const memoryIds: Record<string, string> = {};
function deviceId(token: string): string {
  const key = `device:${token}`;
  try { const saved = localStorage.getItem(key); if (saved && /^[0-9a-f]{32}$/.test(saved)) return saved; } catch {}
  const id = memoryIds[key] ??= Array.from(crypto.getRandomValues(new Uint8Array(16)), (x) => x.toString(16).padStart(2, "0")).join("");
  try { localStorage.setItem(key, id); } catch {}
  return id;
}

function VegMark({ veg }: { veg: boolean }) { return <span className={veg ? "veg-dot" : "nonveg-dot"} aria-label={veg ? "Veg" : "Non-veg"} />; }

export default function GuestPage() {
  const { token } = useParams<{ token: string }>();
  const [menu, setMenu] = useState<GMenu | null>(null);
  const [bill, setBill] = useState<GBill | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<"menu" | "orders">("menu");
  const [cart, setCart] = useState<CartLine[]>([]);
  const [cartOpen, setCartOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [vegOnly, setVegOnly] = useState(false);
  const [activeCat, setActiveCat] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [payCfg, setPayCfg] = useState<{ razorpay: boolean } | null>(null);
  const catRefs = useRef<Record<string, HTMLElement | null>>({});

  const flash = (m: string) => { setToast(m); setTimeout(() => setToast(null), 3000); };

  const loadMenu = useCallback(async () => {
    const { data, error } = await sb().rpc("guest_menu", { p_token: token });
    if (error) setError(errMsg(error)); else setMenu(data as GMenu);
  }, [token]);
  const loadBill = useCallback(async () => {
    const { data } = await sb().rpc("guest_bill", { p_token: token, p_device: deviceId(token) });
    if (data) setBill(data as GBill);
  }, [token]);

  useEffect(() => {
    loadMenu(); loadBill();
    fetch("/api/pay/config").then((r) => r.json()).then(setPayCfg).catch(() => setPayCfg({ razorpay: false }));
    try {
      const saved = JSON.parse(localStorage.getItem(`cart:${token}`) || "[]"); if (Array.isArray(saved)) setCart(saved);
      setName(localStorage.getItem("guest:name") || "");
    } catch {}
    const iv = setInterval(() => { loadBill(); }, 5000);
    const iv2 = setInterval(() => { loadMenu(); }, 60000);
    return () => { clearInterval(iv); clearInterval(iv2); };
  }, [token, loadMenu, loadBill]);

  useEffect(() => { localStorage.setItem(`cart:${token}`, JSON.stringify(cart)); }, [cart, token]);

  const itemById = useMemo(() => Object.fromEntries((menu?.items ?? []).map((i) => [i.id, i])), [menu]);
  const qtyOf = (id: string) => cart.find((c) => c.id === id)?.qty ?? 0;
  const setQty = (id: string, q: number) => setCart((c) => {
    if (q <= 0) return c.filter((x) => x.id !== id);
    if (c.find((x) => x.id === id)) return c.map((x) => (x.id === id ? { ...x, qty: Math.min(q, 50) } : x));
    return [...c, { id, qty: 1 }];
  });

  const cartLines = cart.filter((c) => itemById[c.id]);
  const cartCount = cartLines.reduce((s, c) => s + c.qty, 0);
  const cartSub = cartLines.reduce((s, c) => s + itemById[c.id].price * c.qty, 0);
  const cartTax = cartLines.reduce((s, c) => s + (itemById[c.id].price * c.qty * itemById[c.id].gst_rate) / 100, 0);
  const gstOn = !!menu?.restaurant.gstin;
  const sc = menu ? (cartSub * menu.restaurant.service_charge_pct) / 100 : 0;

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (menu?.items ?? []).filter((i) => (!vegOnly || i.is_veg) && (!q || i.name.toLowerCase().includes(q) || (i.description ?? "").toLowerCase().includes(q)));
  }, [menu, search, vegOnly]);

  async function placeOrder() {
    if (!cartLines.length) return;
    unlockAudio();
    setBusy(true);
    localStorage.setItem("guest:name", name);
    const { data, error } = await sb().rpc("guest_place_order", {
      p_token: token, p_items: cartLines.map((c) => ({ id: c.id, qty: c.qty, note: c.note ?? null })), p_note: note || null, p_name: name || null, p_device: deviceId(token),
    });
    setBusy(false);
    if (error) { flash(errMsg(error)); loadMenu(); loadBill(); return; }
    setCart([]); setNote(""); setCartOpen(false); setTab("orders");
    playSound("tap", 1, 0.35);
    flash(`Order placed! KOT #${(data as { kot_no: number }).kot_no} sent to the kitchen.`);
    loadBill();
  }

  async function join() {
    if (!name.trim()) { flash("Please enter your name."); return; }
    setBusy(true);
    try { localStorage.setItem("guest:name", name); } catch {}
    const { error } = await sb().rpc("guest_join", { p_token: token, p_device: deviceId(token), p_name: name.trim().slice(0, 40) });
    setBusy(false);
    if (error) flash(errMsg(error));
    loadBill();
  }
  async function answer(p: GPhone, allow: boolean) {
    setBusy(true);
    const { error } = await sb().rpc("guest_answer_join", { p_token: token, p_device: deviceId(token), p_request: p.id, p_allow: allow });
    setBusy(false);
    flash(error ? errMsg(error) : allow ? `${p.name} can now order on this table.` : `${p.name} can't order on this table.`);
    loadBill();
  }
  async function demoRelease() {
    const { error } = await sb().rpc("guest_demo_release", { p_token: token });
    if (error) flash(errMsg(error));
    loadBill();
  }

  async function request(kind: string, label: string) {
    unlockAudio(); playSound(kind as SoundKind, 1, 0.35);
    const { error } = await sb().rpc("guest_request", { p_token: token, p_kind: kind, p_device: deviceId(token) });
    flash(error ? errMsg(error) : `${label} request sent. Staff will be with you shortly.`);
    loadBill();
  }

  async function payRazorpay() {
    setBusy(true);
    try {
      const r = await fetch("/api/pay/create", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ token, device: deviceId(token) }) });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || "Could not start payment");
      if (!window.Razorpay) throw new Error("Payment window failed to load. Check your connection.");
      const rz = new window.Razorpay({
        key: j.key, order_id: j.order_id, amount: j.amount, currency: "INR", name: menu?.restaurant.name,
        description: `Table ${menu?.table.label} bill`, prefill: { name: name || undefined }, theme: { color: "#ea580c" },
        handler: async (resp: Record<string, string>) => {
          const v = await fetch("/api/pay/verify", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(resp) });
          const vj = await v.json();
          flash(!v.ok ? vj.error || "Payment verification failed" : vj.partial ? `Payment received. ₹${Math.round(vj.due)} is still due because more items were added.` : `Payment successful. Invoice ${vj.invoice_no}`);
          loadBill();
        },
        modal: { ondismiss: () => setBusy(false) },
      });
      rz.open();
    } catch (e) { flash(errMsg(e)); }
    setBusy(false);
  }

  async function payDemo() {
    setBusy(true);
    const { data, error } = await sb().rpc("guest_demo_pay", { p_token: token, p_method: "demo", p_device: deviceId(token) });
    setBusy(false);
    const d = data as { invoice_no?: string; partial?: boolean; due?: number } | null;
    flash(error ? errMsg(error) : d?.partial ? `Payment received (demo). ₹${Math.round(d.due ?? 0)} is still due.` : `Payment received (demo). Invoice ${d?.invoice_no}`);
    loadBill();
  }

  if (error) return (
    <main className="flex min-h-screen items-center justify-center p-6 text-center">
      <div className="card max-w-sm p-8"><div className="text-4xl">🍽️</div><h1 className="mt-3 text-lg font-bold">Table not found</h1><p className="mt-2 text-sm text-stone-600">{error}</p></div>
    </main>
  );
  if (!menu) return <main className="flex min-h-screen items-center justify-center text-stone-500">Loading menu…</main>;

  const b = bill?.bill;
  const due = b ? Math.max(Number(b.total) - Number(b.paid_amount ?? 0), 0) : 0;
  const lockedOut = !!bill?.access && !["open", "allowed"].includes(bill.access);
  const phones = bill?.phones ?? [];
  const waiting = phones.filter((p) => p.status === "pending");
  const denied = phones.filter((p) => p.status === "denied");
  const activeOrders = (bill?.orders ?? []).filter((o) => !["served", "cancelled"].includes(o.status)).length;

  return (
    <main className="mx-auto min-h-screen max-w-xl bg-stone-50 pb-28" style={brandStyle(menu.restaurant.brand_color)}>
      <Script src="https://checkout.razorpay.com/v1/checkout.js" strategy="lazyOnload" />
      <header className="sticky top-0 z-20 bg-white/95 shadow-sm backdrop-blur">
        <div className="flex items-center justify-between px-4 pt-3">
          <div className="flex items-center gap-2">
            {menu.restaurant.logo_url && /* eslint-disable-next-line @next/next/no-img-element */ <img src={menu.restaurant.logo_url} alt="" className="h-10 w-10 rounded-lg object-cover" />}
            <div>
            <h1 className="text-lg font-bold leading-tight">{menu.restaurant.name}</h1>
            <p className="text-xs text-stone-500">Table <b className="text-stone-800">{menu.table.label}</b> · {menu.table.area}</p>
            </div>
          </div>
          {!lockedOut && <button onClick={() => request("waiter", "Waiter")} className="btn-ghost !px-3 !py-1.5 text-xs">🙋 Call waiter</button>}
        </div>
        <div className="mt-3 flex border-b border-stone-200 px-4 text-sm font-semibold">
          {(["menu", "orders"] as const).map((t) => (
            <button key={t} onClick={() => setTab(t)} className={`-mb-px border-b-2 px-3 py-2 ${tab === t ? "border-brand-600 text-brand-700" : "border-transparent text-stone-500"}`}>
              {t === "menu" ? "Menu" : <>My orders & bill {activeOrders > 0 && <span className="badge ml-1 bg-brand-600 text-white">{activeOrders}</span>}</>}
            </button>
          ))}
        </div>
        {tab === "menu" && (
          <div className="space-y-2 px-4 py-2">
            <div className="flex gap-2">
              <input className="input" placeholder="Search dishes…" value={search} onChange={(e) => setSearch(e.target.value)} />
              <button onClick={() => setVegOnly(!vegOnly)} className={`flex shrink-0 items-center gap-2 border ${vegOnly ? "border-green-600 bg-green-50 text-green-700" : "border-stone-300 bg-white text-stone-700"} rounded-lg px-3 text-xs font-semibold`}>
                <span className="veg-dot" /> Veg only
              </button>
            </div>
            <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
              {menu.categories.map((c) => (
                <button key={c.id} onClick={() => { setActiveCat(c.id); catRefs.current[c.id]?.scrollIntoView({ behavior: "smooth", block: "start" }); }}
                  className={`shrink-0 rounded-full border px-3 py-1 text-xs font-semibold ${activeCat === c.id ? "border-brand-600 bg-brand-50 text-brand-700" : "border-stone-200 bg-white text-stone-600"}`}>
                  {c.name}
                </button>
              ))}
            </div>
          </div>
        )}
      </header>

      {waiting.map((p) => (
        <div key={p.id} className="mx-4 mt-4 rounded-xl border-2 border-brand-500 bg-white p-4 shadow-sm">
          <p className="text-sm"><b>{p.name}</b> wants to join Table {menu.table.label}.</p>
          <p className="mt-1 text-xs text-stone-500">Tap Allow only if you know them. They will be able to order on your bill.</p>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <button disabled={busy} onClick={() => answer(p, false)} className="btn-ghost">Deny</button>
            <button disabled={busy} onClick={() => answer(p, true)} className="btn-green">Allow</button>
          </div>
        </div>
      ))}
      {lockedOut && (
        <div className="card mx-4 mt-4 p-5 text-center">
          <h2 className="text-lg font-bold">Table {menu.table.label} is occupied</h2>
          {bill?.access === "pending" ? (
            <p className="mt-2 text-sm text-stone-600">Your request is sent. Ask someone at the table to tap <b>Allow</b> on their phone.</p>
          ) : bill?.access === "denied" ? (
            <p className="mt-2 text-sm text-stone-600">Your request to join was not allowed. If this is your table, please ask the staff for help.</p>
          ) : (<>
            <p className="mt-2 text-sm text-stone-600">Sitting here too? Enter your name and ask to join. If you are at another table, please scan the QR on your own table.</p>
            <input className="input mt-3" placeholder="Your name" maxLength={40} value={name} onChange={(e) => setName(e.target.value)} />
            <button disabled={busy} onClick={join} className="btn-primary mt-2 w-full">Ask to join</button>
          </>)}
          {menu.restaurant.demo_mode && <button onClick={demoRelease} className="mt-3 text-xs font-semibold text-stone-500 underline">Demo only: release this table and start as a new guest</button>}
        </div>
      )}

      {tab === "menu" && (
        <div className="px-4">
          {menu.categories.map((c) => {
            const items = filtered.filter((i) => i.category_id === c.id);
            if (!items.length) return null;
            return (
              <section key={c.id} ref={(el) => { catRefs.current[c.id] = el; }} className="scroll-mt-44 pt-5">
                <h2 className="mb-2 text-base font-bold">{c.name} <span className="text-xs font-normal text-stone-400">({items.length})</span></h2>
                <div className="divide-y divide-stone-100 overflow-hidden rounded-xl border border-stone-200 bg-white">
                  {items.map((i) => {
                    const q = qtyOf(i.id);
                    return (
                      <div key={i.id} className={`flex gap-3 p-3 ${i.is_available ? "" : "opacity-50"}`}>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2"><VegMark veg={i.is_veg} />
                            {i.is_bestseller && <span className="badge bg-amber-100 text-amber-800">★ Bestseller</span>}</div>
                          <div className="mt-1 font-semibold">{i.name}</div>
                          <div className="text-sm font-medium">{inr0(i.price)}</div>
                          {i.description && <p className="mt-1 line-clamp-2 text-xs text-stone-500">{i.description}</p>}
                          <p className="mt-1 text-[11px] text-stone-400">~{i.prep_minutes} min</p>
                        </div>
                        <div className="flex w-28 shrink-0 flex-col items-center justify-center">
                          {i.image_url && (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={i.image_url} alt={i.name} loading="lazy" className="mb-[-14px] h-24 w-28 rounded-xl object-cover shadow-sm" />
                          )}
                          {!i.is_available ? <span className="relative rounded-lg bg-white px-2 py-1 text-xs font-semibold text-red-600 shadow">Sold out</span>
                            : lockedOut ? null
                            : q === 0 ? <button onClick={() => setQty(i.id, 1)} className="relative w-24 rounded-lg border border-brand-600 bg-white py-1.5 text-sm font-bold text-brand-700 shadow">ADD</button>
                            : <div className="relative flex w-24 items-center justify-between rounded-lg bg-brand-600 text-white shadow">
                                <button onClick={() => setQty(i.id, q - 1)} className="px-3 py-1.5 text-lg font-bold">−</button>
                                <span className="text-sm font-bold">{q}</span>
                                <button onClick={() => setQty(i.id, q + 1)} className="px-3 py-1.5 text-lg font-bold">+</button>
                              </div>}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            );
          })}
          {!filtered.length && <p className="py-10 text-center text-sm text-stone-500">No dishes match your search.</p>}
          <p className="py-6 text-center text-[11px] text-stone-400">{gstOn ? `Prices exclude GST${menu.restaurant.service_charge_pct > 0 ? ` and ${menu.restaurant.service_charge_pct}% service charge` : ""}.` : menu.restaurant.service_charge_pct > 0 ? `Prices exclude ${menu.restaurant.service_charge_pct}% service charge.` : ""}{menu.restaurant.gstin ? ` GSTIN ${menu.restaurant.gstin}` : ""}</p>
        </div>
      )}

      {tab === "orders" && (
        <div className="space-y-4 px-4 pt-4">
          {!lockedOut && <div className="grid grid-cols-3 gap-2">
            <button onClick={() => request("water", "Water")} className="btn-ghost !px-2 text-xs">💧 Water</button>
            <button onClick={() => request("cleaning", "Table cleaning")} className="btn-ghost !px-2 text-xs">🧽 Clean table</button>
            <button onClick={() => request("bill", "Bill")} className="btn-ghost !px-2 text-xs">🧾 Ask for bill</button>
          </div>}
          {!lockedOut && !b && !bill?.orders.length && <div className="card p-6 text-center text-sm text-stone-500">No orders yet. Add dishes from the menu to get started.</div>}
          {bill?.orders.slice().reverse().map((o) => {
            const step = STATUS_STEPS.indexOf(o.status);
            return (
              <div key={o.id} className="card p-4">
                <div className="flex items-center justify-between text-sm">
                  <span className="font-bold">KOT #{o.kot_no}</span><span className="text-xs text-stone-500">{istTime(o.created_at)}</span>
                </div>
                <div className={`mt-1 text-sm font-semibold ${o.status === "cancelled" ? "text-red-600" : o.status === "ready" ? "text-green-700" : "text-brand-700"}`}>{STATUS_LABEL[o.status]}</div>
                {o.status !== "cancelled" && <div className="mt-2 flex gap-1">{STATUS_STEPS.slice(1).map((s, idx) => (
                  <div key={s} className={`h-1.5 flex-1 rounded-full ${idx + 1 <= step ? "bg-green-500" : "bg-stone-200"}`} />))}</div>}
                <ul className="mt-3 space-y-1 text-sm">{o.items.map((it, idx) => (
                  <li key={idx} className="flex items-center gap-2"><VegMark veg={it.is_veg} /><span className="flex-1">{it.qty} × {it.name}</span><span>{inr0(it.price * it.qty)}</span></li>))}</ul>
              </div>
            );
          })}
          {b && (
            <div className="card p-4">
              <h3 className="font-bold">{b.status === "paid" ? "Paid bill" : "Your running bill"}</h3>
              <dl className="mt-3 space-y-1 text-sm">
                <Row k="Item total" v={inr(b.subtotal)} />
                {b.discount > 0 && <Row k="Discount" v={"− " + inr(b.discount)} />}
                {b.service_charge > 0 && <Row k="Service charge" v={inr(b.service_charge)} />}
                {(gstOn || Number(b.cgst) > 0) && <><Row k="CGST" v={inr(b.cgst)} /><Row k="SGST" v={inr(b.sgst)} /></>}
                {Number(b.round_off) !== 0 && <Row k="Round off" v={inr(b.round_off)} />}
                <div className="mt-2 flex justify-between border-t border-stone-200 pt-2 text-base font-bold"><span>Grand total</span><span>{inr(b.total)}</span></div>
                {b.status !== "paid" && Number(b.paid_amount ?? 0) > 0 && <>
                  <Row k="Already paid" v={"− " + inr(b.paid_amount)} />
                  <div className="flex justify-between text-base font-bold text-brand-700"><span>Balance due</span><span>{inr(due)}</span></div>
                </>}
              </dl>
              {b.status === "paid" ? (
                <div className="mt-4 rounded-lg bg-green-50 p-3 text-center text-sm text-green-800">
                  ✅ Paid via {b.payment_method}. Invoice <b>{b.invoice_no}</b>. Thank you for dining with us!
                </div>
              ) : (
                <div className="mt-4 space-y-2">
                  {activeOrders > 0 ? <p className="rounded-lg bg-amber-50 p-3 text-center text-sm text-amber-900">You can pay once all your items are served.</p> : <>
                  {payCfg?.razorpay && <button disabled={busy || due <= 0} onClick={payRazorpay} className="btn-primary w-full !py-3">Pay {inr0(due)} · UPI / Card / Netbanking</button>}
                  {!payCfg?.razorpay && menu.restaurant.demo_mode && (
                    <button disabled={busy || due <= 0} onClick={payDemo} className="btn-primary w-full !py-3">Pay {inr0(due)} with UPI (demo)</button>)}
                  {menu.restaurant.upi_vpa && (
                    <a className="btn-ghost w-full" href={`upi://pay?pa=${encodeURIComponent(menu.restaurant.upi_vpa)}&pn=${encodeURIComponent(menu.restaurant.upi_payee)}&am=${due.toFixed(2)}&cu=INR&tn=${encodeURIComponent("Table " + menu.table.label)}`}>
                      Pay with any UPI app (staff will confirm)</a>)}
                  </>}
                  <button onClick={() => request("bill", "Bill")} className="btn-ghost w-full">Pay at counter / cash</button>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {tab === "orders" && denied.length > 0 && (
        <div className="px-4 pt-4 text-xs text-stone-500">
          {denied.map((p) => <p key={p.id}>You denied {p.name}. <button disabled={busy} onClick={() => answer(p, true)} className="font-semibold text-brand-700 underline">Allow them</button></p>)}
        </div>
      )}

      {menu.restaurant.accepting === false && (
        <div className="fixed inset-x-0 bottom-0 z-30 mx-auto max-w-xl bg-stone-900 p-4 text-center text-sm text-white">Online ordering is paused right now. Please order with the staff.</div>
      )}
      {menu.restaurant.accepting !== false && tab === "menu" && cartCount > 0 && !cartOpen && !lockedOut && (
        <div className="fixed inset-x-0 bottom-0 z-30 mx-auto max-w-xl p-3">
          <button onClick={() => setCartOpen(true)} className="flex w-full items-center justify-between rounded-xl bg-brand-600 px-4 py-3 text-white shadow-lg">
            <span className="text-sm font-semibold">{cartCount} item{cartCount > 1 ? "s" : ""} · {inr0(cartSub)}</span>
            <span className="font-bold">View cart →</span>
          </button>
        </div>
      )}

      {cartOpen && !lockedOut && (
        <div className="fixed inset-0 z-40 flex items-end bg-black/40" onClick={() => setCartOpen(false)}>
          <div className="mx-auto max-h-[85vh] w-full max-w-xl overflow-y-auto rounded-t-2xl bg-white p-4" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between"><h2 className="text-lg font-bold">Your order · Table {menu.table.label}</h2>
              <button onClick={() => setCartOpen(false)} className="text-2xl text-stone-400">×</button></div>
            <ul className="mt-3 divide-y divide-stone-100">
              {cartLines.map((c) => { const i = itemById[c.id]; return (
                <li key={c.id} className="py-3">
                  <div className="flex items-center gap-2"><VegMark veg={i.is_veg} /><span className="flex-1 font-medium">{i.name}</span>
                    <div className="flex items-center rounded-lg border border-brand-600 text-brand-700">
                      <button onClick={() => setQty(c.id, c.qty - 1)} className="px-2.5 py-0.5 font-bold">−</button><span className="w-6 text-center text-sm font-bold">{c.qty}</span>
                      <button onClick={() => setQty(c.id, c.qty + 1)} className="px-2.5 py-0.5 font-bold">+</button></div>
                    <span className="w-16 text-right text-sm">{inr0(i.price * c.qty)}</span></div>
                  <input className="input mt-2 !py-1 text-xs" placeholder="Note for kitchen (e.g. less spicy)" value={c.note ?? ""}
                    onChange={(e) => setCart((cs) => cs.map((x) => (x.id === c.id ? { ...x, note: e.target.value } : x)))} />
                </li>); })}
            </ul>
            <div className="mt-2 grid gap-2">
              <input className="input" placeholder="Your name (optional)" value={name} onChange={(e) => setName(e.target.value)} />
              <textarea className="input" rows={2} placeholder="Any special instructions? (Jain, allergies…)" value={note} onChange={(e) => setNote(e.target.value)} />
            </div>
            <dl className="mt-3 space-y-1 text-sm text-stone-600">
              <Row k="Item total" v={inr(cartSub)} />
              {sc > 0 && <Row k="Service charge" v={inr(sc)} />}
              {gstOn && <Row k="GST (CGST + SGST)" v={inr(cartTax + (sc * 5) / 100)} />}
              <div className="flex justify-between border-t pt-2 text-base font-bold text-stone-900"><span>To pay (approx.)</span><span>{inr0(cartSub + sc + (gstOn ? cartTax + (sc * 5) / 100 : 0))}</span></div>
            </dl>
            <button disabled={busy} onClick={placeOrder} className="btn-primary mt-4 w-full !py-3 text-base">{busy ? "Placing order…" : "Place order"}</button>
            <p className="mt-2 text-center text-[11px] text-stone-400">Your order goes straight to the kitchen. The first order locks this table to your phone. Pay at the end from “My orders & bill”.</p>
          </div>
        </div>
      )}

      {toast && <div className="fixed inset-x-0 top-20 z-50 mx-auto w-fit max-w-[90%] rounded-lg bg-stone-900 px-4 py-2 text-center text-sm text-white shadow-lg">{toast}</div>}
    </main>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return <div className="flex justify-between"><dt>{k}</dt><dd>{v}</dd></div>;
}
