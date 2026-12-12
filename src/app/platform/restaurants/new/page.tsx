"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { sb } from "@/lib/supabase";
import { errMsg } from "@/lib/format";
import { RestaurantFields, emptyDraft, type RestaurantDraft } from "@/components/restaurant-form";
import type { Plan } from "@/lib/types";

const genPw = () => "Dine-" + Array.from(crypto.getRandomValues(new Uint8Array(6))).map((b) => "abcdefghjkmnpqrstuvwxyz23456789"[b % 31]).join("") + "!";

export default function NewRestaurant() {
  const [plans, setPlans] = useState<Plan[]>([]);
  const [f, setF] = useState<RestaurantDraft>(emptyDraft);
  const [o, setO] = useState({ owner_email: "", owner_password: genPw(), trial_days: 14, legal_name: "" });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [created, setCreated] = useState<{ id: string; email: string; password: string; name: string } | null>(null);

  useEffect(() => {
    sb().from("plans").select("*").order("sort").then(({ data }) => setPlans(data ?? []));
    sb().from("platform_settings").select("trial_days").single().then(({ data }) => data && setO((x) => ({ ...x, trial_days: data.trial_days })));
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setErr(null);
    const { data, error } = await sb().rpc("platform_create_restaurant", { p: { ...f, ...o } });
    setBusy(false);
    if (error) { setErr(errMsg(error)); return; }
    setCreated({ id: data.restaurant_id, email: o.owner_email, password: o.owner_password, name: f.name });
  }

  if (created) {
    const msg = `Welcome to Arnvix Dinein! ${created.name} is ready.\nLogin: ${location.origin}/login\nEmail: ${created.email}\nPassword: ${created.password}\nPlease change your password after signing in (Staff logins > Change my password).`;
    return (
      <div className="card max-w-xl space-y-4 p-6">
        <h1 className="text-xl font-bold">✅ {created.name} created</h1>
        <p className="text-sm text-stone-600">Send these login details to the owner. The password is shown only once.</p>
        <pre className="whitespace-pre-wrap rounded-lg bg-stone-100 p-3 text-sm">{msg}</pre>
        <div className="flex flex-wrap gap-2">
          <button className="btn-dark" onClick={() => navigator.clipboard.writeText(msg)}>Copy</button>
          <a className="btn-green" target="_blank" rel="noreferrer" href={`https://wa.me/${(f.owner_phone || "").replace(/\D/g, "")}?text=${encodeURIComponent(msg)}`}>Send on WhatsApp</a>
          <Link className="btn-ghost" href={`/platform/restaurants/${created.id}`}>Open restaurant</Link>
          <button className="btn-ghost" onClick={() => { setCreated(null); setF(emptyDraft); setO({ ...o, owner_email: "", owner_password: genPw(), legal_name: "" }); }}>Add another</button>
        </div>
      </div>
    );
  }
  return (
    <form onSubmit={submit} className="card max-w-3xl space-y-5 p-6">
      <h1 className="text-2xl font-bold">Add a restaurant</h1>
      <RestaurantFields f={f} set={setF} plans={plans} />
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="sm:col-span-2"><label className="label">Legal / billing name (optional)</label><input className="input" value={o.legal_name} onChange={(e) => setO({ ...o, legal_name: e.target.value })} /></div>
        <div><label className="label">Owner login email</label><input required type="email" className="input" value={o.owner_email} onChange={(e) => setO({ ...o, owner_email: e.target.value })} /></div>
        <div><label className="label">Temporary password</label><div className="flex gap-2"><input required minLength={8} className="input font-mono" value={o.owner_password} onChange={(e) => setO({ ...o, owner_password: e.target.value })} />
          <button type="button" className="btn-ghost" onClick={() => setO({ ...o, owner_password: genPw() })}>↻</button></div></div>
        <div><label className="label">Free trial days</label><input type="number" min={0} max={90} className="input" value={o.trial_days} onChange={(e) => setO({ ...o, trial_days: Number(e.target.value) })} /></div>
      </div>
      {err && <p className="text-sm text-red-600">{err}</p>}
      <button disabled={busy} className="btn-primary">{busy ? "Creating…" : "Create restaurant and owner login"}</button>
      <p className="text-xs text-stone-500">Creates the restaurant on a trial, the owner login, {f.tables} tables with QR codes and starter menu categories.</p>
    </form>
  );
}
