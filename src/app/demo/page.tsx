"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { sb } from "@/lib/supabase";
import { QR, tableUrl } from "@/components/qr";
import { DEMO_PASSWORD, DEMO_ROLES, DEMO_TABLE_TOKEN } from "@/lib/brand";
import { MELODIES, playSound, unlockAudio, type SoundKind } from "@/lib/sounds";

export default function Demo() {
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [guestUrl, setGuestUrl] = useState("");
  useEffect(() => { setGuestUrl(tableUrl(DEMO_TABLE_TOKEN)); }, []);

  async function enter(r: (typeof DEMO_ROLES)[number]) {
    setBusy(r.key); setErr(null);
    await sb().auth.signOut();
    const { error } = await sb().auth.signInWithPassword({ email: r.email, password: DEMO_PASSWORD });
    if (error) { setBusy(null); setErr("Could not open the demo right now. Please try again in a minute."); return; }
    location.href = r.home;
  }

  return (
    <main className="min-h-screen bg-gradient-to-br from-brand-50 to-stone-100 px-4 py-8">
      <div className="mx-auto max-w-5xl">
        <Link href="/" className="text-2xl font-black text-brand-700">Arnvix<span className="text-stone-900"> Dinein</span></Link>
        <h1 className="mt-6 text-3xl font-black md:text-4xl">Try the live demo</h1>
        <p className="mt-2 max-w-2xl text-stone-600">
          A ready-made North Indian restaurant, <b>Spice Route Kitchen</b>. Pick a role and you are in. No sign-up, no password.
          Everything you do here is wiped every night.
        </p>
        {err && <p className="mt-4 rounded-lg bg-red-50 px-4 py-2 text-sm text-red-700">{err}</p>}

        <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div className="card flex flex-col p-5 ring-2 ring-brand-500">
            <div className="text-4xl">📱</div>
            <h2 className="mt-2 text-lg font-bold">Guest (QR menu)</h2>
            <p className="mt-1 flex-1 text-sm text-stone-600">What your customer sees after scanning the table QR: photo menu, order, call waiter, ask for the bill, pay by UPI.</p>
            <div className="mt-3 flex items-center gap-3">
              {guestUrl && <div className="hidden rounded-lg bg-white p-1 sm:block"><QR value={guestUrl} size={84} /></div>}
              <a href={`/t/${DEMO_TABLE_TOKEN}`} target="_blank" className="btn-primary flex-1 !py-3">Open guest menu</a>
            </div>
            <p className="mt-2 hidden text-[11px] text-stone-500 sm:block">Scan with your phone to order like a real guest.</p>
          </div>
          {DEMO_ROLES.map((r) => (
            <div key={r.key} className="card flex flex-col p-5">
              <div className="text-4xl">{r.icon}</div>
              <h2 className="mt-2 text-lg font-bold">{r.title}</h2>
              <p className="mt-1 flex-1 text-sm text-stone-600">{r.does}</p>
              <button disabled={!!busy} onClick={() => enter(r)} className="btn-dark mt-3 w-full !py-3">
                {busy === r.key ? "Opening…" : `Enter as ${r.title.split(" ")[0]}`}
              </button>
            </div>
          ))}
        </div>

        <div className="card mt-6 p-5">
          <h2 className="font-bold">Hear the staff alerts</h2>
          <p className="mt-1 text-sm text-stone-600">Every guest button has its own soft tune, so staff know what is needed without looking.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            {(["order", "waiter", "water", "bill", "cleaning", "ready"] as SoundKind[]).map((k) => (
              <button key={k} onClick={() => { unlockAudio(); playSound(k); }} className="btn-ghost !py-2 text-sm">🔔 {MELODIES[k].label}</button>
            ))}
          </div>
        </div>

        <div className="card mt-6 p-5 text-sm text-stone-700">
          <h2 className="font-bold">Best way to see it work</h2>
          <ol className="mt-2 list-decimal space-y-1 pl-5">
            <li>Open <b>Kitchen</b> on a laptop or tablet and tap once on the screen so sounds can play.</li>
            <li>Scan the guest QR with your phone and place an order. The kitchen rings within a second.</li>
            <li>Press <b>Call waiter</b> or <b>Ask for bill</b> on the phone. Each one rings with its own tune.</li>
            <li>Open <b>Cashier</b> to settle the bill and print the GST invoice.</li>
          </ol>
          <p className="mt-3 text-stone-500">Like it? <Link href="/signup" className="font-semibold text-brand-700 underline">Start your own free trial</Link>.</p>
        </div>
      </div>
    </main>
  );
}
