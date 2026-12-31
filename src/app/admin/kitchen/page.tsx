"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { sb } from "@/lib/supabase";
import { playSound, SoundBanner, unlockAudio, useLive, useStaff, type SoundKind } from "@/components/staff";
import { errMsg, istTime, minutesSince } from "@/lib/format";
import type { DiningTable, Order, OrderItem, OrderStatus, ServiceRequest } from "@/lib/types";

type KItem = OrderItem & { menu_items: { station: string } | null };
type KOrder = Omit<Order, "order_items"> & { order_items: KItem[] };

const NEXT: Partial<Record<OrderStatus, { to: OrderStatus; label: string; cls: string }>> = {
  placed: { to: "accepted", label: "Accept", cls: "btn-primary" },
  accepted: { to: "preparing", label: "Start cooking", cls: "btn-dark" },
  preparing: { to: "ready", label: "Mark ready", cls: "btn-green" },
  ready: { to: "served", label: "Served", cls: "btn-ghost" },
};
const COL: { key: OrderStatus[]; title: string; tone: string }[] = [
  { key: ["placed", "accepted"], title: "New", tone: "bg-brand-600" },
  { key: ["preparing"], title: "Preparing", tone: "bg-amber-500" },
  { key: ["ready"], title: "Ready to serve", tone: "bg-green-600" },
];
const REQ_LABEL: Record<string, string> = { waiter: "🙋 Calling waiter", water: "💧 Needs water", bill: "🧾 Wants the bill", cleaning: "🧽 Clean table" };

export default function Kitchen() {
  const { restaurant, isAdmin } = useStaff();
  const [orders, setOrders] = useState<KOrder[]>([]);
  const [tables, setTables] = useState<Record<string, DiningTable>>({});
  const [reqs, setReqs] = useState<ServiceRequest[]>([]);
  const [station, setStation] = useState("All");
  const [sound, setSound] = useState(() => typeof window === "undefined" || localStorage.getItem("kds:sound") !== "off");
  const [, tick] = useState(0);
  const seen = useRef<Set<string> | null>(null);
  const seenReq = useRef<Set<string> | null>(null);

  const load = useCallback(async () => {
    const since = new Date(Date.now() - 18 * 3600 * 1000).toISOString();
    const [o, t, r] = await Promise.all([
      sb().from("orders").select("*, order_items(*, menu_items(station))").in("status", ["placed", "accepted", "preparing", "ready"]).gte("created_at", since).order("created_at"),
      sb().from("dining_tables").select("*"),
      sb().from("service_requests").select("*").eq("status", "open").order("created_at"),
    ]);
    const list = (o.data ?? []) as KOrder[];
    const fresh0 = !!seen.current && list.some((x) => !seen.current!.has(x.id));
    if (seen.current) {
      const fresh = list.filter((x) => !seen.current!.has(x.id));
      if (fresh.length) {
        if (sound) playSound("order", 2);
        if (restaurant.auto_print_kot) fresh.forEach((f) => window.open(`/print/kot/${f.id}?auto=1`, "_blank", "width=420,height=640"));
      }
    }
    seen.current = new Set(list.map((x) => x.id));
    const rl = (r.data ?? []) as ServiceRequest[];
    const newReq = seenReq.current ? rl.find((x) => !seenReq.current!.has(x.id)) : undefined;
    if (newReq && sound) setTimeout(() => playSound(newReq.kind as SoundKind), fresh0 ? 2600 : 0);
    seenReq.current = new Set(rl.map((x) => x.id));
    setOrders(list);
    setTables(Object.fromEntries((t.data ?? []).map((x: DiningTable) => [x.id, x])));
    setReqs((r.data ?? []) as ServiceRequest[]);
  }, [sound, restaurant.auto_print_kot]);

  useEffect(() => { load(); const iv = setInterval(() => tick((x) => x + 1), 30000); return () => clearInterval(iv); }, [load]);
  useLive(["orders", "service_requests"], restaurant.id, load);

  async function move(o: KOrder, to: OrderStatus) {
    setOrders((os) => os.map((x) => (x.id === o.id ? { ...x, status: to } : x)).filter((x) => !(x.id === o.id && (to === "served" || to === "cancelled"))));
    const { error } = await sb().from("orders").update({ status: to }).eq("id", o.id);
    if (error) { alert(`KOT #${o.kot_no}: ${errMsg(error)}`); load(); }
  }
  async function cancel(o: KOrder) {
    if (!confirm(`Cancel KOT #${o.kot_no}? ${o.status === "ready" ? "The food is already cooked, so stock will not be restored. The bill will be updated." : "Stock will be restored and the bill updated."}`)) return;
    move(o, "cancelled");
  }
  async function resolveReq(id: string) {
    setReqs((r) => r.filter((x) => x.id !== id));
    const { error } = await sb().from("service_requests").update({ status: "done", resolved_at: new Date().toISOString() }).eq("id", id);
    if (error) { alert(errMsg(error)); load(); }
  }

  const stations = ["All", ...Array.from(new Set(orders.flatMap((o) => o.order_items.map((i) => i.menu_items?.station ?? "Kitchen"))))];
  const visible = orders.map((o) => ({ ...o, order_items: station === "All" ? o.order_items : o.order_items.filter((i) => (i.menu_items?.station ?? "Kitchen") === station) }))
    .filter((o) => o.order_items.length);

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <h1 className="mr-auto text-2xl font-bold">Kitchen Display</h1>
        {stations.map((s) => <button key={s} onClick={() => setStation(s)} className={station === s ? "btn-dark !py-1.5" : "btn-ghost !py-1.5"}>{s}</button>)}
        <button onClick={() => { const v = !sound; setSound(v); localStorage.setItem("kds:sound", v ? "on" : "off"); if (v) { unlockAudio(); setTimeout(() => playSound("order"), 150); } }} className="btn-ghost !py-1.5">{sound ? "🔔 Sound on" : "🔕 Sound off"}</button>
      </div>
      <SoundBanner on={sound} />

      {reqs.length > 0 && (
        <div className="mb-4 flex flex-wrap gap-2">
          {reqs.map((r) => (
            <div key={r.id} className="flex items-center gap-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm">
              <b>{tables[r.table_id]?.label}</b> {REQ_LABEL[r.kind]} <span className="text-xs text-stone-500">{minutesSince(r.created_at)}m</span>
              <button onClick={() => resolveReq(r.id)} className="rounded bg-white px-2 py-0.5 text-xs font-semibold shadow-sm">Done</button>
            </div>
          ))}
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-3">
        {COL.map((c) => {
          const list = visible.filter((o) => c.key.includes(o.status));
          return (
            <section key={c.title} className="min-h-[60vh] rounded-xl bg-stone-200/60 p-3">
              <h2 className="mb-3 flex items-center gap-2 font-bold"><span className={`h-2.5 w-2.5 rounded-full ${c.tone}`} />{c.title}<span className="text-stone-500">({list.length})</span></h2>
              <div className="space-y-3">
                {list.map((o) => {
                  const age = minutesSince(o.created_at);
                  const late = age >= 20 && o.status !== "ready";
                  const nx = NEXT[o.status];
                  return (
                    <div key={o.id} className={`card overflow-hidden ${late ? "ring-2 ring-red-500" : ""}`}>
                      <div className={`flex items-center justify-between px-3 py-2 text-white ${late ? "bg-red-600" : "bg-stone-800"}`}>
                        <span className="text-lg font-black">{tables[o.table_id ?? ""]?.label ?? "—"}</span>
                        <span className="text-sm font-semibold">KOT #{o.kot_no}</span>
                        <span className="text-xs">{istTime(o.created_at)} · {age}m</span>
                      </div>
                      <ul className="space-y-1 p-3">
                        {o.order_items.map((i) => (
                          <li key={i.id} className="text-sm">
                            <div className="flex items-center gap-2"><span className={i.is_veg ? "veg-dot" : "nonveg-dot"} /><b className="text-base">{i.qty} ×</b> {i.name}</div>
                            {i.note && <div className="ml-6 text-xs font-semibold text-red-700">↳ {i.note}</div>}
                          </li>
                        ))}
                      </ul>
                      {o.note && <div className="mx-3 mb-2 rounded bg-amber-50 px-2 py-1 text-xs text-amber-900">📝 {o.note}</div>}
                      <div className="flex gap-2 border-t border-stone-100 p-2">
                        {nx && <button onClick={() => move(o, nx.to)} className={`${nx.cls} flex-1 !py-1.5`}>{nx.label}</button>}
                        <a href={`/print/kot/${o.id}`} target="_blank" className="btn-ghost !px-3 !py-1.5" title="Print KOT">🖨️</a>
                        {(o.status !== "ready" || isAdmin) && <button onClick={() => cancel(o)} className="btn-ghost !px-3 !py-1.5 text-red-600" title="Cancel">✕</button>}
                      </div>
                    </div>
                  );
                })}
                {!list.length && <p className="py-8 text-center text-sm text-stone-500">Nothing here</p>}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}
