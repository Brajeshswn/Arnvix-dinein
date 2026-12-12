"use client";
import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { sb } from "@/lib/supabase";
import { errMsg } from "@/lib/format";
import { RestaurantFields, emptyDraft, type RestaurantDraft } from "@/components/restaurant-form";
import type { Plan } from "@/lib/types";

function SignupForm() {
  const q = useSearchParams();
  const [plans, setPlans] = useState<Plan[]>([]);
  const [trialDays, setTrialDays] = useState(14);
  const [f, setF] = useState<RestaurantDraft>({ ...emptyDraft, plan_id: q.get("plan") || emptyDraft.plan_id });
  const [acc, setAcc] = useState({ email: "", password: "" });
  const [agree, setAgree] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  useEffect(() => {
    sb().from("plans").select("*").eq("is_active", true).order("sort").then(({ data }) => setPlans(data ?? []));
    sb().from("platform_settings").select("trial_days").single().then(({ data }) => data && setTrialDays(data.trial_days));
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault(); setErr(null);
    if (!agree) { setErr("Please accept the terms to continue."); return; }
    setBusy(true);
    try {
      const { data, error } = await sb().auth.signUp({ email: acc.email.trim(), password: acc.password,
        options: { data: { name: f.owner_name, pending_restaurant: f }, emailRedirectTo: `${location.origin}/onboard` } });
      if (error) throw error;
      if (!data.session) { setSent(true); return; }
      const { error: e2 } = await sb().rpc("signup_restaurant", { p: { ...f, email: acc.email.trim() } });
      if (e2) throw e2;
      location.href = "/admin?welcome=1";
    } catch (e) { setErr(errMsg(e)); }
    finally { setBusy(false); }
  }

  if (sent) return (
    <div className="card mx-auto max-w-md p-8 text-center">
      <div className="text-4xl">📧</div><h1 className="mt-2 text-xl font-bold">Confirm your email</h1>
      <p className="mt-2 text-sm text-stone-600">We sent a link to <b>{acc.email}</b>. Open it to finish setting up {f.name}. Your {trialDays}-day trial starts then.</p>
    </div>
  );

  return (
    <form onSubmit={submit} className="card mx-auto max-w-2xl space-y-5 p-6">
      <div><h1 className="text-2xl font-black">Start your {trialDays}-day free trial</h1>
        <p className="text-sm text-stone-600">No card needed. Your restaurant, tables and QR codes are ready in under a minute.</p></div>
      <section><h2 className="mb-2 text-sm font-bold uppercase text-stone-500">Your login</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <div><label className="label">Email</label><input required type="email" className="input" value={acc.email} onChange={(e) => setAcc({ ...acc, email: e.target.value })} /></div>
          <div><label className="label">Password</label><input required minLength={8} type="password" className="input" placeholder="At least 8 characters" value={acc.password} onChange={(e) => setAcc({ ...acc, password: e.target.value })} /></div>
        </div></section>
      <section><h2 className="mb-2 text-sm font-bold uppercase text-stone-500">Your restaurant</h2><RestaurantFields f={f} set={setF} plans={plans} /></section>
      <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1" checked={agree} onChange={(e) => setAgree(e.target.checked)} />
        <span>I agree to the <Link href="/terms" target="_blank" className="underline">Terms of Service</Link>, <Link href="/privacy" target="_blank" className="underline">Privacy Policy</Link> and <Link href="/refund" target="_blank" className="underline">Refund Policy</Link>.</span></label>
      {err && <p className="text-sm text-red-600">{err}</p>}
      <button disabled={busy} className="btn-primary w-full !py-3 text-base">{busy ? "Creating your restaurant…" : "Create my restaurant"}</button>
      <p className="text-center text-sm text-stone-500">Already have an account? <Link href="/login" className="underline">Sign in</Link></p>
    </form>
  );
}

export default function Signup() {
  return (
    <main className="min-h-screen bg-gradient-to-br from-brand-50 to-stone-100 px-4 py-10">
      <Link href="/" className="mb-6 block text-center text-2xl font-black text-brand-700">Arnvix<span className="text-stone-900"> Dinein</span></Link>
      <Suspense fallback={null}><SignupForm /></Suspense>
    </main>
  );
}
