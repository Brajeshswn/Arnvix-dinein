"use client";
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { sb } from "@/lib/supabase";
import type { Access, Restaurant, Staff } from "@/lib/types";
import { onAudioState, audioCtx, playSound, unlockAudio, type SoundKind } from "@/lib/sounds";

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

// ── Alert sound ──
export { playSound, unlockAudio, type SoundKind };

/** Old name kept for callers: the new-order melody, `times` times */
export function beep(times = 2) { playSound("order", times); }

/** true once the browser lets the page play sound */
export function useSoundReady() {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const check = () => setReady(audioCtx()?.state === "running");
    const off = onAudioState(check);
    const unlock = () => { unlockAudio(); setTimeout(check, 100); };
    window.addEventListener("pointerdown", unlock);
    window.addEventListener("keydown", unlock);
    window.addEventListener("touchend", unlock);
    check();
    return () => {
      off();
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
      window.removeEventListener("touchend", unlock);
    };
  }, []);
  return ready;
}

/** Banner asking for one tap so alerts can play */
export function SoundBanner({ on }: { on: boolean }) {
  const ready = useSoundReady();
  if (!on || ready) return null;
  return (
    <button onClick={() => { unlockAudio(); setTimeout(() => playSound("order"), 150); }}
      className="mb-4 w-full rounded-xl border-2 border-amber-400 bg-amber-50 px-4 py-3 text-left text-sm font-semibold text-amber-900">
      🔕 Sound is off in this browser. Tap here once to turn on order and guest-call sounds.
    </button>
  );
}
