"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { sb } from "@/lib/supabase";
import { errMsg } from "@/lib/format";
import { RestaurantFields, emptyDraft, type RestaurantDraft } from "@/components/restaurant-form";
import type { Plan } from "@/lib/types";

// Finishes signup after email confirmation, or for any signed-in user who has no restaurant yet.
export default function Onboard() {
  const [plans, setPlans] = useState<Plan[]>([]);
  const [f, setF] = useState<RestaurantDraft>(emptyDraft);
  const [email, setEmail] = useState("");
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      const { data: { session } } = await sb().auth.getSession();
      if (!session) { location.href = "/login"; return; }
      const { data: staff } = await sb().from("staff").select("role").eq("user_id", session.user.id).maybeSingle();
      if (staff) { location.href = "/admin"; return; }
      const { data: isPlatform } = await sb().rpc("am_platform_admin");
      if (isPlatform) { location.href = "/platform"; return; }
      setEmail(session.user.email ?? "");
      const pending = session.user.user_metadata?.pending_restaurant as RestaurantDraft | undefined;
      if (pending) setF({ ...emptyDraft, ...pending });
      const { data } = await sb().from("plans").select("*").eq("is_active", true).order("sort");
      setPlans(data ?? []); setReady(true);
    })();
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setErr(null);
    const { error } = await sb().rpc("signup_restaurant", { p: { ...f, email } });
    setBusy(false);
    if (error) { setErr(errMsg(error)); return; }
    location.href = "/admin?welcome=1";
  }

  if (!ready) return <main className="flex min-h-screen items-center justify-center text-stone-500">Loading…</main>;
  return (
    <main className="min-h-screen bg-gradient-to-br from-brand-50 to-stone-100 px-4 py-10">
      <Link href="/" className="mb-6 block text-center text-2xl font-black text-brand-700">Arnvix<span className="text-stone-900"> Dinein</span></Link>
      <form onSubmit={submit} className="card mx-auto max-w-2xl space-y-5 p-6">
        <div><h1 className="text-2xl font-black">Set up your restaurant</h1><p className="text-sm text-stone-600">Signed in as {email}.</p></div>
        <RestaurantFields f={f} set={setF} plans={plans} />
        {err && <p className="text-sm text-red-600">{err}</p>}
        <button disabled={busy} className="btn-primary w-full !py-3">{busy ? "Creating…" : "Create my restaurant"}</button>
        <button type="button" onClick={() => sb().auth.signOut().then(() => (location.href = "/login"))} className="w-full text-sm text-stone-500 underline">Sign out</button>
      </form>
    </main>
  );
}
