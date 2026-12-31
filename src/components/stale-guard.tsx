"use client";
import { useEffect } from "react";

// After a new release, a phone that kept the old page open can no longer load
// the old code files, and taps on links silently do nothing. Reload once to
// pick up the new release.
export function StaleGuard() {
  useEffect(() => {
    if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => {});
    const isChunkErr = (m: string) => /ChunkLoadError|Loading chunk|Failed to fetch dynamically imported module|Importing a module script failed/i.test(m);
    const reload = () => {
      const k = "arnvix-reloaded-at";
      const last = Number(sessionStorage.getItem(k) || 0);
      if (Date.now() - last < 30000) return;
      sessionStorage.setItem(k, String(Date.now()));
      location.reload();
    };
    const onErr = (e: ErrorEvent) => { if (isChunkErr(String(e.message || e.error?.name || ""))) reload(); };
    const onRej = (e: PromiseRejectionEvent) => { const r = e.reason; if (isChunkErr(String(r?.name || "") + " " + String(r?.message || r || ""))) reload(); };
    // Page restored from the back/forward cache after a long time: refresh.
    const onShow = (e: PageTransitionEvent) => { if (e.persisted) location.reload(); };
    window.addEventListener("error", onErr);
    window.addEventListener("unhandledrejection", onRej);
    window.addEventListener("pageshow", onShow);
    return () => { window.removeEventListener("error", onErr); window.removeEventListener("unhandledrejection", onRej); window.removeEventListener("pageshow", onShow); };
  }, []);
  return null;
}
