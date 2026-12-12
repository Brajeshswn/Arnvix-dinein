"use client";
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { sb } from "@/lib/supabase";
import type { Access, Restaurant, Staff } from "@/lib/types";

type Ctx = { staff: Staff; restaurant: Restaurant; access: Access; reloadRestaurant: () => Promise<void>; isAdmin: boolean };
const StaffCtx = createContext<Ctx | null>(null);

export function useStaff() {
  const c = useContext(StaffCtx);
  if (!c) throw new Error("useStaff outside provider");
  return c;
}

export function StaffProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [state, setState] = useState<{ staff: Staff; restaurant: Restaurant; access: Access } | null>(null);
  const [err, setErr] = useState<string | null>(null);

  async function load() {
    const { data: { session } } = await sb().auth.getSession();
    if (!session) { router.replace("/login?next=" + encodeURIComponent(location.pathname)); return; }
    const { data: staff } = await sb().from("staff").select("*").eq("user_id", session.user.id).maybeSingle();
    if (!staff) {
      const { data: isPlatform } = await sb().rpc("am_platform_admin");
      router.replace(isPlatform ? "/platform" : "/onboard");
      return;
    }
    const [{ data: restaurant }, { data: access, error: aErr }] = await Promise.all([
      sb().from("restaurants").select("*").eq("id", staff.restaurant_id).single(),
      sb().rpc("my_access"),
    ]);
    if (!restaurant || aErr) { setErr("Could not load your restaurant. Please refresh."); return; }
    setState({ staff, restaurant, access });
  }

  useEffect(() => {
    load();
    const { data: sub } = sb().auth.onAuthStateChange((e) => { if (e === "SIGNED_OUT") router.replace("/login"); });
    return () => sub.subscription.unsubscribe();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (err) return (
    <div className="flex min-h-screen items-center justify-center p-6"><div className="card p-6 text-center"><p>{err}</p>
      <button className="btn-ghost mt-4" onClick={() => sb().auth.signOut()}>Sign out</button></div></div>);
  if (!state) return <div className="flex min-h-screen items-center justify-center text-stone-500">Loading…</div>;
  return (
    <StaffCtx.Provider value={{ ...state, isAdmin: ["owner", "manager"].includes(state.staff.role), reloadRestaurant: load }}>
      {children}
    </StaffCtx.Provider>
  );
}

export function useLive(tables: string[], restaurantId: string, onChange: () => void) {
  const cb = useRef(onChange);
  useEffect(() => { cb.current = onChange; });
  useEffect(() => {
    let t: ReturnType<typeof setTimeout> | null = null;
    const fire = () => { if (t) clearTimeout(t); t = setTimeout(() => cb.current(), 250); };
    const ch = sb().channel(`live:${tables.join(",")}:${Math.random().toString(36).slice(2)}`);
    for (const table of tables) {
      ch.on("postgres_changes", { event: "*", schema: "public", table, filter: `restaurant_id=eq.${restaurantId}` }, fire);
    }
    ch.subscribe();
    const poll = setInterval(() => cb.current(), 30000);
    return () => { sb().removeChannel(ch); clearInterval(poll); if (t) clearTimeout(t); };
  }, [tables.join(","), restaurantId]); // eslint-disable-line react-hooks/exhaustive-deps
}

export function beep() {
  try {
    const ctx = new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
    [0, 0.25].forEach((d) => {
      const o = ctx.createOscillator(); const g = ctx.createGain();
      o.frequency.value = 880; o.connect(g); g.connect(ctx.destination);
      g.gain.setValueAtTime(0.2, ctx.currentTime + d); g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + d + 0.2);
      o.start(ctx.currentTime + d); o.stop(ctx.currentTime + d + 0.2);
    });
  } catch {}
}
