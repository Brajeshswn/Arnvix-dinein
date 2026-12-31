"use client";
import { useState } from "react";
import Link from "next/link";
import { sb } from "@/lib/supabase";
import { InstallApp } from "@/components/install-app";

export default function Login() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function signIn(e?: React.FormEvent, em = email, pw = password) {
    e?.preventDefault();
    setBusy(true); setErr(null);
    const { data: auth, error } = await sb().auth.signInWithPassword({ email: em, password: pw });
    setBusy(false);
    if (error) { setErr(error.message); return; }
    const next = new URLSearchParams(location.search).get("next");
    const { data } = await sb().from("staff").select("role").eq("user_id", auth.user.id).maybeSingle();
    if (!data) {
      const { data: isPlatform } = await sb().rpc("am_platform_admin");
      location.href = isPlatform ? "/platform" : "/onboard";
      return;
    }
    location.href = next && next.startsWith("/") && !next.startsWith("//") ? next : data.role === "kitchen" ? "/admin/kitchen" : ["waiter", "cashier"].includes(data.role) ? "/admin/floor" : "/admin";
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-gradient-to-br from-brand-50 to-stone-100 p-4">
      <div className="w-full max-w-sm">
        <Link href="/" className="mb-6 block text-center text-2xl font-black text-brand-700">Arnvix<span className="text-stone-900"> Dinein</span></Link>
        <form onSubmit={signIn} className="card space-y-4 p-6">
          <h1 className="text-lg font-bold">Staff sign in</h1>
          <div><label className="label">Email</label><input className="input" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></div>
          <div><label className="label">Password</label><input className="input" type="password" required value={password} onChange={(e) => setPassword(e.target.value)} /></div>
          {err && <p className="text-sm text-red-600">{err}</p>}
          <button disabled={busy} className="btn-primary w-full">{busy ? "Signing in…" : "Sign in"}</button>
        </form>
        <div className="mt-3 text-center"><InstallApp className="btn-ghost w-full" label="⬇ Install Arnvix Dinein app on this device" /></div>
        <p className="mt-3 text-center text-sm text-stone-600">New restaurant? <Link href="/signup" className="font-semibold text-brand-700 underline">Start a free trial</Link></p>
        <Link href="/demo" className="card mt-4 block p-4 text-center hover:ring-2 hover:ring-brand-500">
          <div className="text-sm font-bold">▶ Try the live demo</div>
          <div className="text-xs text-stone-500">One tap as Owner, Waiter, Kitchen, Cashier or Guest. No password needed.</div>
        </Link>
      </div>
    </main>
  );
}
