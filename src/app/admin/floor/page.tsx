"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { sb } from "@/lib/supabase";
import { playSound, SoundBanner, unlockAudio, useLive, useStaff, type SoundKind } from "@/components/staff";
import { errMsg, inr, inr0, istTime, minutesSince } from "@/lib/format";
import { QR } from "@/components/qr";
import { billRef, billVpa, upiLink } from "@/lib/upi";
import type { Bill, DiningTable, MenuItem, Order, ServiceRequest } from "@/lib/types";

const TONE: Record<string, string> = {
  free: "border-stone-200 bg-white",
  occupied: "border-brand-500 bg-brand-50",
  bill_requested: "border-red-500 bg-red-50",
};
const STATUS_BADGE: Record<string, string> = {
  placed: "bg-stone-200 text-stone-800", accepted: "bg-blue-100 text-blue-800", preparing: "bg-amber-100 text-amber-800",
  ready: "bg-green-100 text-green-800", served: "bg-stone-100 text-stone-600", cancelled: "bg-red-100 text-red-700",
};

type TableGuest = { name: string | null; status: "allowed" | "pending" | "denied" };

export default function Floor() {
  const { restaurant } = useStaff();
  const [tables, setTables] = useState<DiningTable[]>([]);
  const [bills, setBills] = useState<Bill[]>([]);
  const [reqs, setReqs] = useState<ServiceRequest[]>([]);
  const [readyCount, setReadyCount] = useState<Record<string, number>>({});
  const [guests, setGuests] = useState<Record<string, TableGuest[]>>({});
  const [sel, setSel] = useState<string | null>(null);
  const [sound, setSound] = useState(() => typeof window === "undefined" || localStorage.getItem("floor:sound") !== "off");
  const seenReq = useRef<Set<string> | null>(null);
  const seenReady = useRef<Set<string> | null>(null);

  const load = useCallback(async () => {
    const [t, b, r, o, g] = await Promise.all([
      sb().from("dining_tables").select("*").eq("is_active", true).order("sort"),
      sb().from("bills").select("*").eq("status", "open"),
      sb().from("service_requests").select("*").eq("status", "open"),
      sb().from("orders").select("id, table_id").eq("status", "ready"),
      sb().rpc("staff_table_guests"),
    ]);
    setGuests((g.data as Record<string, TableGuest[]>) ?? {});
    setTables(t.data ?? []); setBills(b.data ?? []); setReqs(r.data ?? []);
    // bell for new waiter calls / bill requests, and for food that just became ready
    const rl = (r.data ?? []) as ServiceRequest[];
    const rIds = rl.map((x) => x.id);
    const oIds = (o.data ?? []).map((x: { id: string }) => x.id);
    if (sound && seenReq.current && seenReady.current) {
      const newReq = rl.find((x) => !seenReq.current!.has(x.id));
      if (newReq) playSound(newReq.kind as SoundKind);
      else if (oIds.some((id) => !seenReady.current!.has(id))) playSound("ready");
    }
    seenReq.current = new Set(rIds); seenReady.current = new Set(oIds);
    const rc: Record<string, number> = {};
    (o.data ?? []).forEach((x: { table_id: string }) => { rc[x.table_id] = (rc[x.table_id] ?? 0) + 1; });
    setReadyCount(rc);
  }, [sound]);
  useEffect(() => { load(); }, [load]);
  useLive(["dining_tables", "bills", "orders", "service_requests"], restaurant.id, load);

  const areas = Array.from(new Set(tables.map((t) => t.area)));
  const billOf = (id: string) => bills.find((b) => b.table_id === id);
  const occupied = tables.filter((t) => t.status !== "free").length;
  const running = bills.reduce((s, b) => s + Number(b.total), 0);

  return (
    <div className="flex gap-6">
      <div className="min-w-0 flex-1">
        <div className="mb-4 flex flex-wrap items-end gap-4">
          <h1 className="mr-auto text-2xl font-bold">Floor & Billing</h1>
          <Stat k="Occupied" v={`${occupied}/${tables.length}`} /><Stat k="Running bills" v={inr0(running)} />
          <button onClick={() => { const v = !sound; setSound(v); localStorage.setItem("floor:sound", v ? "on" : "off"); if (v) { unlockAudio(); setTimeout(() => playSound("ready"), 150); } }} className="btn-ghost !py-1.5">{sound ? "🔔 Sound on" : "🔕 Sound off"}</button>
          <div className="flex gap-3 text-xs text-stone-600"><Legend c="bg-white border" l="Free" /><Legend c="bg-brand-50 border-brand-500 border" l="Occupied" /><Legend c="bg-red-50 border-red-500 border" l="Bill asked" /></div>
        </div>
        <SoundBanner on={sound} />
        {areas.map((a) => (
          <section key={a} className="mb-6">
            <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-stone-500">{a}</h2>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-6">
              {tables.filter((t) => t.area === a).map((t) => {
                const b = billOf(t.id); const tr = reqs.filter((r) => r.table_id === t.id);
                return (
                  <button key={t.id} onClick={() => setSel(t.id)}
                    className={`relative rounded-xl border-2 p-3 text-left transition hover:shadow-md ${TONE[t.status]} ${sel === t.id ? "ring-2 ring-stone-900" : ""}`}>
                    <div className="flex items-center justify-between"><span className="text-xl font-black">{t.label}</span><span className="text-xs text-stone-500">{t.seats} seats</span></div>
                    {b ? <><div className="mt-1 text-sm font-semibold">{inr0(b.total)}</div><div className="text-xs text-stone-500">{minutesSince(b.opened_at)} min</div></>
                      : <div className="mt-1 text-sm text-stone-400">Available</div>}
                    <div className="mt-1 flex flex-wrap gap-1">
                      {readyCount[t.id] ? <span className="badge bg-green-600 text-white">{readyCount[t.id]} ready</span> : null}
                      {guests[t.id]?.some((g) => g.status === "allowed") && <span className="badge bg-stone-200 text-stone-700" title="Locked to a guest's phone">🔒</span>}
                      {tr.map((r) => <span key={r.id} className="badge bg-red-600 text-white">{r.kind}</span>)}
                    </div>
                  </button>
                );
              })}
            </div>
          </section>
        ))}
      </div>
      {sel && <TablePanel key={sel} guests={guests[sel] ?? []} table={tables.find((t) => t.id === sel)!} reqs={reqs.filter((r) => r.table_id === sel)} onClose={() => setSel(null)} onChange={load} />}
    </div>
  );
}

function Stat({ k, v }: { k: string; v: string }) { return <div><div className="text-xs text-stone-500">{k}</div><div className="text-lg font-bold">{v}</div></div>; }
function Legend({ c, l }: { c: string; l: string }) { return <span className="flex items-center gap-1"><span className={`h-3 w-3 rounded ${c}`} />{l}</span>; }

function TablePanel({ table, guests, reqs, onClose, onChange }: { table: DiningTable; guests: TableGuest[]; reqs: ServiceRequest[]; onClose: () => void; onChange: () => void }) {
  const { restaurant, isAdmin, staff } = useStaff();
  const [bill, setBill] = useState<Bill | null>(null);
  const [orders, setOrders] = useState<Order[]>([]);
  const [menu, setMenu] = useState<MenuItem[]>([]);
  const [adding, setAdding] = useState(false);
  const [q, setQ] = useState("");
  const [cart, setCart] = useState<Record<string, number>>({});
  const [disc, setDisc] = useState("");
  const [cust, setCust] = useState({ name: "", phone: "", gstin: "" });
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [showUpi, setShowUpi] = useState(false);

  const load = useCallback(async () => {
    const { data: b } = await sb().from("bills").select("*").eq("table_id", table.id).eq("status", "open").maybeSingle();
    setBill(b);
    if (b) {
      setDisc(String(b.discount ?? "")); setCust({ name: b.customer_name ?? "", phone: b.customer_phone ?? "", gstin: b.customer_gstin ?? "" });
      const { data: o } = await sb().from("orders").select("*, order_items(*)").eq("bill_id", b.id).order("created_at");
      setOrders(o ?? []);
    } else setOrders([]);
  }, [table.id]);
  useEffect(() => { load(); sb().from("menu_items").select("*").order("sort").then(({ data }) => setMenu(data ?? [])); }, [load]);
  useLive(["orders", "bills"], restaurant.id, load);

  const phones = guests.filter((g) => g.status === "allowed");
  // No bill until every order is served or cancelled (the database enforces this too)
  const unserved = orders.filter((o) => !["served", "cancelled"].includes(o.status)).length;
  const filtered = useMemo(() => menu.filter((m) => m.name.toLowerCase().includes(q.toLowerCase())), [menu, q]);
  const cartItems = Object.entries(cart).filter(([, n]) => n > 0);

  async function sendKot() {
    setBusy(true);
    const { error } = await sb().rpc("staff_place_order", { p_table: table.id, p_items: cartItems.map(([id, qty]) => ({ id, qty })) });
    setBusy(false);
    if (error) { setMsg(errMsg(error)); return; }
    setCart({}); setAdding(false); setMsg("KOT sent to kitchen"); load(); onChange();
  }
  async function saveBillInfo() {
    if (!bill) return;
    const { error } = await sb().rpc("staff_set_discount", { p_bill: bill.id, p_discount: Number(disc) || 0, p_customer_name: cust.name, p_customer_phone: cust.phone, p_customer_gstin: cust.gstin });
    setMsg(error ? errMsg(error) : "Bill updated"); load(); onChange();
  }
  async function settle(method: string) {
    if (!bill || unserved) return;
    setBusy(true);
    const ref = method === "UPI" || method === "Card" ? prompt(`${method} reference / last 4 digits (optional)`) ?? undefined : undefined;
    const { data, error } = await sb().rpc("staff_settle_bill", { p_bill: bill.id, p_method: method, p_ref: ref || null });
    setBusy(false);
    if (error) { setMsg(errMsg(error)); return; }
    window.open(`/print/bill/${bill.id}?auto=1`, "_blank", "width=420,height=760");
    setMsg(`Paid · Invoice ${(data as { invoice_no: string }).invoice_no}`); load(); onChange();
  }
  async function doneReq(id: string) {
    const { error } = await sb().from("service_requests").update({ status: "done", resolved_at: new Date().toISOString() }).eq("id", id); if (error) setMsg(errMsg(error)); onChange();
  }
  async function serve(o: Order) { const { error } = await sb().from("orders").update({ status: "served" }).eq("id", o.id); if (error) setMsg(errMsg(error)); load(); onChange(); }
  async function cancelOrder(o: Order) {
    const cooked = o.status === "ready" || o.status === "served";
    if (!confirm(`Cancel KOT #${o.kot_no}? It will be taken off the bill. ${cooked ? "The food is already cooked, so stock will not be restored." : "Stock will be restored."}`)) return;
    const { error } = await sb().from("orders").update({ status: "cancelled" }).eq("id", o.id);
    setMsg(error ? errMsg(error) : `KOT #${o.kot_no} cancelled`); load(); onChange();
  }
  const canCancel = (o: Order) => ["placed", "accepted", "preparing"].includes(o.status) || (isAdmin && ["ready", "served"].includes(o.status));
  async function releaseTable() {
    if (!confirm(`Release Table ${table.label} from the guest's phone? The orders and the bill stay. The next phone to order takes the table. If the orders are fake, cancel them too.`)) return;
    const { error } = await sb().rpc("staff_release_table", { p_table: table.id });
    setMsg(error ? errMsg(error) : "Table released"); onChange();
  }
  async function freeTable() { const { error } = await sb().from("dining_tables").update({ status: "free" }).eq("id", table.id); if (error) setMsg(errMsg(error)); onChange(); }

  return (
    <aside className="fixed inset-0 z-40 flex justify-end bg-black/30 lg:static lg:z-auto lg:bg-transparent">
      <div className="h-full w-full max-w-md overflow-y-auto bg-white p-4 shadow-xl lg:sticky lg:top-4 lg:h-[calc(100vh-6rem)] lg:rounded-xl lg:border lg:border-stone-200">
        <div className="flex items-center justify-between">
          <h2 className="text-2xl font-black">Table {table.label}</h2>
          <button onClick={onClose} className="text-2xl text-stone-400">×</button>
        </div>
        <p className="text-xs text-stone-500">{table.area} · {table.seats} seats · {table.status.replace("_", " ")}</p>
        {msg && <div className="mt-3 rounded-lg bg-stone-900 px-3 py-2 text-sm text-white" onClick={() => setMsg(null)}>{msg}</div>}
        {reqs.map((r) => <div key={r.id} className="mt-2 flex items-center justify-between rounded-lg bg-red-50 px-3 py-2 text-sm"><span>Guest request: <b>{r.kind}</b> · {minutesSince(r.created_at)}m ago</span><button onClick={() => doneReq(r.id)} className="text-xs font-semibold text-red-700">Done</button></div>)}

        {phones.length > 0 && (
          <div className="mt-3 flex items-center gap-2 rounded-lg bg-stone-100 px-3 py-2 text-sm">
            <span className="flex-1">🔒 Locked to {phones.length === 1 ? "1 phone" : `${phones.length} phones`}{phones.some((g) => g.name) && <span className="text-stone-500"> ({phones.map((g) => g.name).filter(Boolean).join(", ")})</span>}</span>
            <button onClick={releaseTable} className="text-xs font-semibold text-red-700">Release table</button>
          </div>
        )}
        <div className="mt-4 flex gap-2">
          <button onClick={() => setAdding(!adding)} className="btn-primary flex-1">{adding ? "Close menu" : "+ Add items"}</button>
          {!bill && table.status !== "free" && <button onClick={freeTable} className="btn-ghost">Mark free</button>}
        </div>

        {adding && (
          <div className="mt-3 rounded-xl border border-stone-200 p-3">
            <input autoFocus className="input" placeholder="Search menu…" value={q} onChange={(e) => setQ(e.target.value)} />
            <div className="mt-2 max-h-64 space-y-1 overflow-y-auto">
              {filtered.map((m) => (
                <div key={m.id} className={`flex items-center gap-2 text-sm ${m.is_available ? "" : "opacity-40"}`}>
                  <span className={m.is_veg ? "veg-dot" : "nonveg-dot"} /><span className="flex-1">{m.name}</span><span className="text-stone-500">{inr0(m.price)}</span>
                  <button disabled={!m.is_available} onClick={() => setCart((c) => ({ ...c, [m.id]: Math.max(0, (c[m.id] ?? 0) - 1) }))} className="h-7 w-7 rounded border">−</button>
                  <span className="w-5 text-center font-bold">{cart[m.id] ?? 0}</span>
                  <button disabled={!m.is_available} onClick={() => setCart((c) => ({ ...c, [m.id]: (c[m.id] ?? 0) + 1 }))} className="h-7 w-7 rounded border bg-brand-50">+</button>
                </div>
              ))}
            </div>
            <button disabled={!cartItems.length || busy} onClick={sendKot} className="btn-dark mt-3 w-full">Send KOT ({cartItems.reduce((s, [, n]) => s + n, 0)} items)</button>
          </div>
        )}

        <h3 className="mt-5 text-sm font-semibold uppercase tracking-wide text-stone-500">Orders</h3>
        {!orders.length && <p className="mt-2 text-sm text-stone-400">No orders on this table.</p>}
        <div className="mt-2 space-y-2">
          {orders.map((o) => (
            <div key={o.id} className={`rounded-lg border border-stone-200 p-2 text-sm ${o.status === "cancelled" ? "opacity-50" : ""}`}>
              <div className="flex items-center gap-2">
                <b>KOT #{o.kot_no}</b><span className={`badge ${STATUS_BADGE[o.status]}`}>{o.status}</span>
                <span className="text-xs text-stone-500">{o.source === "qr" ? "📱 QR" : "👤 Staff"} · {istTime(o.created_at)}</span>
                <span className="ml-auto flex gap-2">
                  {!["served", "cancelled"].includes(o.status) && <button onClick={() => serve(o)} className="text-xs font-semibold text-green-700">Served</button>}
                  {canCancel(o) && <button onClick={() => cancelOrder(o)} className="text-xs font-semibold text-red-600">Cancel</button>}
                  <a href={`/print/kot/${o.id}`} target="_blank" className="text-xs">🖨️</a>
                </span>
              </div>
              <ul className="mt-1 text-stone-700">{o.order_items?.map((i) => <li key={i.id} className="flex justify-between"><span>{i.qty} × {i.name}{i.note ? <em className="text-xs text-red-700"> ({i.note})</em> : null}</span><span>{inr0(i.price * i.qty)}</span></li>)}</ul>
            </div>
          ))}
        </div>

        {bill && (
          <div className="mt-5 rounded-xl border border-stone-200 p-3">
            <h3 className="font-bold">Bill</h3>
            <div className="mt-2 grid grid-cols-2 gap-2">
              <input className="input" placeholder="Customer name" value={cust.name} onChange={(e) => setCust({ ...cust, name: e.target.value })} />
              <input className="input" placeholder="Mobile" value={cust.phone} onChange={(e) => setCust({ ...cust, phone: e.target.value })} />
              <input className="input" placeholder="Customer GSTIN (B2B)" value={cust.gstin} onChange={(e) => setCust({ ...cust, gstin: e.target.value })} />
              <input className="input" placeholder="Discount ₹" type="number" min={0} disabled={!isAdmin && staff.role !== "cashier"} value={disc} onChange={(e) => setDisc(e.target.value)} />
            </div>
            <button onClick={saveBillInfo} className="btn-ghost mt-2 w-full !py-1.5">Update bill</button>
            <dl className="mt-3 space-y-1 text-sm">
              <R k="Subtotal" v={inr(bill.subtotal)} />{Number(bill.discount) > 0 && <R k="Discount" v={"− " + inr(bill.discount)} />}
              {Number(bill.service_charge) > 0 && <R k="Service charge" v={inr(bill.service_charge)} />}
              {(!!restaurant.gstin || Number(bill.cgst) > 0) && <><R k="CGST" v={inr(bill.cgst)} /><R k="SGST" v={inr(bill.sgst)} /></>}<R k="Round off" v={inr(bill.round_off)} />
              <div className="flex justify-between border-t pt-1 text-lg font-black"><span>Total</span><span>{inr(bill.total)}</span></div>
              {Number(bill.paid_amount ?? 0) > 0 && <>
                <R k="Already paid online" v={"− " + inr(bill.paid_amount)} />
                <div className="flex justify-between text-lg font-black text-green-700"><span>Collect now</span><span>{inr(Math.max(Number(bill.total) - Number(bill.paid_amount), 0))}</span></div>
              </>}
            </dl>
            {unserved > 0 && <p className="mt-3 rounded-lg bg-amber-50 p-2 text-sm text-amber-900">
              {unserved === 1 ? "1 order is" : `${unserved} orders are`} not served yet. Mark every order Served, or cancel it, to print or settle the bill.</p>}
            {!unserved && <><div className="mt-3 grid grid-cols-2 gap-2">
              <a href={`/print/bill/${bill.id}`} target="_blank" className="btn-ghost w-full">🖨️ Print pre-bill</a>
              <button type="button" onClick={() => setShowUpi((v) => !v)} className="btn-ghost w-full">{showUpi ? "Hide UPI QR" : "📲 Show UPI QR"}</button>
            </div>
            {showUpi && (() => {
              const due = Math.max(Number(bill.total) - Number(bill.paid_amount ?? 0), 0);
              const vpa = billVpa(restaurant);
              if (!vpa) return <p className="mt-2 rounded-lg bg-amber-50 p-2 text-sm text-amber-900">Add your UPI ID in Settings → Payments to show a pay QR here and on printed bills.</p>;
              return (
                <div className="mt-2 flex flex-col items-center rounded-xl border-2 border-brand-500 p-3 text-center">
                  <div className="text-lg font-black">Scan & pay {inr(due)}</div>
                  <QR value={upiLink({ vpa: vpa.vpa, payee: restaurant.upi_payee || restaurant.name, amount: due, note: `Table ${table.label} Bill ${billRef(bill.id)}` })} size={200} />
                  <div className="text-sm">{vpa.vpa}</div>
                  {vpa.sample && <div className="mt-1 text-xs text-amber-700">Sample QR on the demo. Your restaurant uses its own UPI ID.</div>}
                  <div className="mt-1 text-xs text-stone-500">After the guest pays, check your UPI app and tap UPI below.</div>
                </div>
              );
            })()}
            <div className="mt-2 grid grid-cols-3 gap-2">
              {["Cash", "UPI", "Card"].map((m) => <button key={m} disabled={busy} onClick={() => settle(m)} className="btn-green !px-2">{m}</button>)}
            </div>
            {isAdmin && <button disabled={busy} onClick={() => settle("Complimentary")} className="btn-ghost mt-2 w-full !py-1.5 text-xs">Settle as complimentary</button>}
            </>}
          </div>
        )}
      </div>
    </aside>
  );
}
function R({ k, v }: { k: string; v: string }) { return <div className="flex justify-between"><dt className="text-stone-600">{k}</dt><dd>{v}</dd></div>; }
