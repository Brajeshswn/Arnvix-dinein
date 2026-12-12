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

// ── Alert sound ──
// Browsers keep audio muted until the person taps or types on the page, so one shared
// AudioContext is created and unlocked on the first interaction, and reused for every alert.
let actx: AudioContext | null = null;
const listeners = new Set<() => void>();
function getCtx(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (!actx) {
    const C = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!C) return null;
    actx = new C();
    actx.onstatechange = () => listeners.forEach((f) => f());
  }
  return actx;
}

export function unlockAudio() {
  try {
    const c = getCtx(); if (!c) return;
    if (c.state !== "running") c.resume().catch(() => {});
    // a silent buffer started inside the gesture unlocks iOS Safari
    const s = c.createBufferSource(); s.buffer = c.createBuffer(1, 1, 22050); s.connect(c.destination); s.start(0);
  } catch {}
}

/** true once the browser lets the page play sound */
export function useSoundReady() {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const check = () => setReady(getCtx()?.state === "running");
    listeners.add(check);
    const unlock = () => { unlockAudio(); setTimeout(check, 100); };
    window.addEventListener("pointerdown", unlock);
    window.addEventListener("keydown", unlock);
    window.addEventListener("touchend", unlock);
    check();
    return () => {
      listeners.delete(check);
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
      window.removeEventListener("touchend", unlock);
    };
  }, []);
  return ready;
}

/** Bell: two-tone "ding-dong", repeated `times` times, loud enough for a busy kitchen */
export function beep(times = 2) {
  try {
    const c = getCtx(); if (!c) return;
    if (c.state !== "running") c.resume().catch(() => {});
    const t0 = c.currentTime + 0.05;
    for (let i = 0; i < times; i++) {
      [[1318.5, 0], [987.8, 0.28]].forEach(([f, d]) => {
        const t = t0 + i * 0.8 + d;
        const o = c.createOscillator(); const g = c.createGain();
        o.type = "triangle"; o.frequency.value = f; o.connect(g); g.connect(c.destination);
        g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.8, t + 0.02); g.gain.exponentialRampToValueAtTime(0.001, t + 0.7);
        o.start(t); o.stop(t + 0.72);
      });
    }
  } catch {}
}

/** Banner asking for one tap so alerts can play, with a test button once enabled */
export function SoundBanner({ on }: { on: boolean }) {
  const ready = useSoundReady();
  if (!on) return null;
  if (!ready) return (
    <button onClick={() => { unlockAudio(); setTimeout(() => beep(1), 150); }}
      className="mb-4 w-full rounded-xl border-2 border-amber-400 bg-amber-50 px-4 py-3 text-left text-sm font-semibold text-amber-900">
      🔕 Sound is off in this browser. Tap here once to turn on order and waiter-call alerts.
    </button>
  );
  return null;
}
