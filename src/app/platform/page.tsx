"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { sb } from "@/lib/supabase";
import { inr0 } from "@/lib/format";

type Stats = { restaurants: number; by_access: Record<string, number>; by_status: Record<string, number>; by_plan: Record<string, number>;
  mrr: number; revenue_month: number; revenue_total: number; trials_ending_7d: number; renewals_due_7d: number; orders_30d: number; gmv_30d: number;
  signups: { day: string; n: number }[]; revenue_by_month: { month: string; total: number }[] };

function Tile({ label, value, sub, href }: { label: string; value: string | number; sub?: string; href?: string }) {
  const body = <div className="card p-4"><div className="label">{label}</div><div className="text-2xl font-black">{value}</div>{sub && <div className="text-xs text-stone-500">{sub}</div>}</div>;
  return href ? <Link href={href}>{body}</Link> : body;
}

export default function PlatformOverview() {
  const [s, setS] = useState<Stats | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => { sb().rpc("platform_stats").then(({ data, error }) => (error ? setErr(error.message) : setS(data))); }, []);
  if (err) return <p className="text-red-600">{err}</p>;
  if (!s) return <p className="text-stone-500">Loading…</p>;
  const a = s.by_access; const st = s.by_status;
  const maxSign = Math.max(1, ...s.signups.map((d) => d.n));
  return (
    <div className="space-y-6">
      <div className="flex items-center"><h1 className="mr-auto text-2xl font-bold">Platform overview</h1><Link href="/platform/restaurants/new" className="btn-primary">➕ Add restaurant</Link></div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Tile label="MRR" value={inr0(s.mrr)} sub={`ARR ${inr0(s.mrr * 12)}`} />
        <Tile label="Collected this month" value={inr0(s.revenue_month)} sub={`All time ${inr0(s.revenue_total)} incl. GST`} href="/platform/payments" />
        <Tile label="Restaurants" value={s.restaurants} sub={`${st.active ?? 0} paying · ${st.trial ?? 0} on trial`} href="/platform/restaurants" />
        <Tile label="Live right now" value={a.ok ?? 0} sub={`${(a.trial_expired ?? 0) + (a.expired ?? 0)} need payment · ${a.suspended ?? 0} suspended`} href="/platform/restaurants" />
        <Tile label="Trials ending in 7 days" value={s.trials_ending_7d} sub="Call them to convert" href="/platform/restaurants?f=trial" />
        <Tile label="Renewals due in 7 days" value={s.renewals_due_7d} href="/platform/restaurants?f=active" />
        <Tile label="Orders on platform (30d)" value={s.orders_30d.toLocaleString("en-IN")} />
        <Tile label="GMV processed (30d)" value={inr0(s.gmv_30d)} sub="Restaurant bills paid" />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <section className="card p-5"><h2 className="mb-3 font-bold">New restaurants, last 30 days</h2>
          <div className="flex h-32 items-end gap-1">{s.signups.map((d) => (
            <div key={d.day} title={`${d.day}: ${d.n}`} className="flex-1 rounded-t bg-brand-500" style={{ height: `${(d.n / maxSign) * 100}%`, minHeight: d.n ? 4 : 1, opacity: d.n ? 1 : 0.2 }} />))}</div></section>
        <section className="card p-5"><h2 className="mb-3 font-bold">Paying restaurants by plan</h2>
          {Object.keys(s.by_plan).length === 0 ? <p className="text-sm text-stone-500">No paying restaurants yet.</p> :
            <ul className="space-y-2 text-sm">{Object.entries(s.by_plan).map(([p, n]) => <li key={p} className="flex justify-between capitalize"><span>{p}</span><b>{n}</b></li>)}</ul>}
          <h2 className="mb-2 mt-5 font-bold">Revenue by month</h2>
          {s.revenue_by_month.length === 0 ? <p className="text-sm text-stone-500">No payments yet.</p> :
            <ul className="space-y-1 text-sm">{s.revenue_by_month.map((m) => <li key={m.month} className="flex justify-between"><span>{m.month}</span><b>{inr0(m.total)}</b></li>)}</ul>}
        </section>
      </div>
    </div>
  );
}
