"use client";
import { useState } from "react";
import Link from "next/link";
import { sb } from "@/lib/supabase";

const DEMO = [
  { role: "Owner", email: "owner@example.com" },
  { role: "Kitchen", email: "kitchen@example.com" },
  { role: "Waiter", email: "waiter@example.com" },
  { role: "Cashier", email: "cashier@example.com" },
];

export default function Login() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function signIn(e?: React.FormEvent, em = email, pw = password) {
    e?.preventDefault();
    setBusy(true); setErr(null);
    const { error } = await sb().auth.signInWithPassword({ email: em, password: pw });
    setBusy(false);
    if (error) { setErr(error.message); return; }
    const next = new URLSearchParams(location.search).get("next");
    const { data } = await sb().from("staff").select("role").maybeSingle();
    if (!data) {
      const { data: isPlatform } = await sb().rpc("am_platform_admin");
      location.href = isPlatform ? "/platform" : "/onboard";
      return;
    }
    location.href = next && next.startsWith("/") && !next.startsWith("//") ? next : data.role === "kitchen" ? "/admin/kitchen" : data.role === "waiter" ? "/admin/floor" : "/admin";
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
        <p className="mt-3 text-center text-sm text-stone-600">New restaurant? <Link href="/signup" className="font-semibold text-brand-700 underline">Start a free trial</Link></p>
        <div className="card mt-4 p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-stone-500">Demo restaurant · password Demo@1234</p>
          <div className="mt-2 grid grid-cols-2 gap-2">
            {DEMO.map((d) => (
              <button key={d.email} disabled={busy} onClick={() => signIn(undefined, d.email, "Demo@1234")} className="btn-ghost !text-xs">Sign in as {d.role}</button>
            ))}
          </div>
        </div>
      </div>
    </main>
  );
}
