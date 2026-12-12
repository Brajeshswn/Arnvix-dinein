"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { sb } from "@/lib/supabase";
import { useLive, useStaff } from "@/components/staff";
import { inr0, istToday } from "@/lib/format";
import type { InventoryItem } from "@/lib/types";
import { GettingStarted } from "@/components/getting-started";

type Report = { summary: { bills: number; net: number; avg_bill: number; cgst: number; sgst: number };
  by_day: { day: string; amount: number; bills: number }[]; top_items: { name: string; qty: number; amount: number }[];
  by_method: { method: string; amount: number; bills: number }[] };

const shift = (d: string, n: number) => { const x = new Date(d + "T00:00:00"); x.setDate(x.getDate() + n); return x.toLocaleDateString("en-CA"); };

export default function Dashboard() {
  const { restaurant, isAdmin } = useStaff();
  const [today, setToday] = useState<Report | null>(null);
  const [week, setWeek] = useState<Report | null>(null);
  const [live, setLive] = useState({ active: 0, ready: 0, tables: 0, totalTables: 0, running: 0, requests: 0 });
  const [low, setLow] = useState<InventoryItem[]>([]);
  const [off, setOff] = useState<string[]>([]);

  const load = useCallback(async () => {
    const d = istToday();
    const [o, t, b, r, inv, mi] = await Promise.all([
      sb().from("orders").select("status").in("status", ["placed", "accepted", "preparing", "ready"]),
      sb().from("dining_tables").select("status").eq("is_active", true),
      sb().from("bills").select("total").eq("status", "open"),
      sb().from("service_requests").select("id").eq("status", "open"),
      sb().from("inventory_items").select("*"),
      sb().from("menu_items").select("name").eq("is_available", false),
    ]);
    setLive({
      active: (o.data ?? []).length, ready: (o.data ?? []).filter((x) => x.status === "ready").length,
      tables: (t.data ?? []).filter((x) => x.status !== "free").length, totalTables: (t.data ?? []).length,
      running: (b.data ?? []).reduce((s, x) => s + Number(x.total), 0), requests: (r.data ?? []).length,
    });
    setLow(((inv.data ?? []) as InventoryItem[]).filter((i) => Number(i.stock) <= Number(i.reorder_level)));
    setOff((mi.data ?? []).map((x) => x.name));
    if (isAdmin) {
      const [a, w] = await Promise.all([sb().rpc("sales_report", { p_from: d, p_to: d }), sb().rpc("sales_report", { p_from: shift(d, -6), p_to: d })]);
      setToday(a.data); setWeek(w.data);
    }
  }, [isAdmin]);
  useEffect(() => { load(); }, [load]);
  useLive(["orders", "bills", "dining_tables", "service_requests", "menu_items"], restaurant.id, load);

  const days = Array.from({ length: 7 }, (_, i) => shift(istToday(), i - 6));
  const byDay = Object.fromEntries((week?.by_day ?? []).map((x) => [x.day, Number(x.amount)]));
  const max = Math.max(1, ...days.map((d) => byDay[d] ?? 0));

  return (
    <div className="space-y-6">
      <GettingStarted />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div><h1 className="text-2xl font-bold">Good {new Date().getHours() < 12 ? "morning" : new Date().getHours() < 17 ? "afternoon" : "evening"} 👋</h1>
          <p className="text-sm text-stone-500">Live view of {restaurant.name}</p></div>
        <div className="flex gap-2"><Link href="/admin/floor" className="btn-primary">Open floor</Link><Link href="/admin/kitchen" className="btn-ghost">Kitchen display</Link></div>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        {isAdmin && <Kpi k="Today's sales" v={inr0(today?.summary.net)} s={`${today?.summary.bills ?? 0} bills`} hi />}
        {isAdmin && <Kpi k="Avg. bill" v={inr0(today?.summary.avg_bill)} s="today" />}
        <Kpi k="Running bills" v={inr0(live.running)} s="not yet paid" />
        <Kpi k="Tables occupied" v={`${live.tables}/${live.totalTables}`} s="right now" />
        <Kpi k="Orders in kitchen" v={String(live.active)} s={`${live.ready} ready to serve`} />
        <Kpi k="Guest requests" v={String(live.requests)} s="waiting" warn={live.requests > 0} />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        {isAdmin && (
          <div className="card p-4 lg:col-span-2">
            <h2 className="font-bold">Sales, last 7 days</h2>
            <div className="mt-4 flex h-48 items-end gap-3">
              {days.map((d) => (
                <div key={d} className="flex flex-1 flex-col items-center gap-1">
                  <span className="text-[11px] text-stone-500">{byDay[d] ? inr0(byDay[d]) : ""}</span>
                  <div className="w-full rounded-t-md bg-brand-500" style={{ height: `${((byDay[d] ?? 0) / max) * 150}px` }} />
                  <span className="text-xs text-stone-600">{new Date(d + "T00:00:00").toLocaleDateString("en-IN", { weekday: "short" })}</span>
                </div>
              ))}
            </div>
            <div className="mt-4 flex flex-wrap gap-4 text-sm">
              <span>Week total <b>{inr0(week?.summary.net)}</b></span><span>Bills <b>{week?.summary.bills ?? 0}</b></span>
              <span>GST collected <b>{inr0((week?.summary.cgst ?? 0) + (week?.summary.sgst ?? 0))}</b></span>
            </div>
          </div>
        )}
        <div className="card p-4">
          <h2 className="font-bold">Alerts</h2>
          <ul className="mt-3 space-y-2 text-sm">
            {low.map((i) => <li key={i.id} className="flex justify-between rounded bg-red-50 px-2 py-1"><span>⚠️ Low stock: {i.name}</span><b>{Number(i.stock)} {i.unit}</b></li>)}
            {off.map((n) => <li key={n} className="rounded bg-amber-50 px-2 py-1">🚫 {n} is switched off</li>)}
            {!low.length && !off.length && <li className="text-stone-500">All good. No alerts.</li>}
          </ul>
          {low.length > 0 && <Link href="/admin/inventory" className="mt-3 inline-block text-sm font-semibold text-brand-700">Restock →</Link>}
        </div>
        {isAdmin && (
          <div className="card p-4 lg:col-span-2">
            <h2 className="font-bold">Top dishes this week</h2>
            <table className="mt-2 w-full text-sm"><tbody>
              {(week?.top_items ?? []).slice(0, 8).map((t, i) => <tr key={t.name} className="border-t border-stone-100"><td className="py-1.5 text-stone-400">{i + 1}</td><td>{t.name}</td><td className="text-right">{t.qty} sold</td><td className="text-right font-semibold">{inr0(t.amount)}</td></tr>)}
            </tbody></table>
          </div>
        )}
        {isAdmin && (
          <div className="card p-4">
            <h2 className="font-bold">Payment mix this week</h2>
            <ul className="mt-2 space-y-2 text-sm">
              {(week?.by_method ?? []).map((m) => { const pct = week?.summary.net ? (Number(m.amount) / week.summary.net) * 100 : 0; return (
                <li key={m.method}><div className="flex justify-between"><span>{m.method}</span><span>{inr0(m.amount)} · {pct.toFixed(0)}%</span></div>
                  <div className="mt-1 h-1.5 rounded bg-stone-100"><div className="h-1.5 rounded bg-brand-500" style={{ width: `${pct}%` }} /></div></li>); })}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}

function Kpi({ k, v, s, hi, warn }: { k: string; v: string; s: string; hi?: boolean; warn?: boolean }) {
  return (
    <div className={`rounded-xl border p-4 ${hi ? "border-brand-600 bg-brand-600 text-white" : warn ? "border-red-300 bg-red-50" : "border-stone-200 bg-white"}`}>
      <div className={`text-xs ${hi ? "text-brand-100" : "text-stone-500"}`}>{k}</div>
      <div className="mt-1 text-2xl font-black">{v}</div>
      <div className={`text-xs ${hi ? "text-brand-100" : "text-stone-400"}`}>{s}</div>
    </div>
  );
}
