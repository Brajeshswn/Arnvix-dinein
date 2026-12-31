import { DEMO_RESTAURANT_ID } from "@/lib/brand";

// Sample ID used only on the shared demo, which has no real UPI ID. "@example"
// is not a real UPI handle, so no app can send money to it.
export const DEMO_SAMPLE_VPA = "spiceroute.demo@example";

export const isVpa = (v: string) => /^[a-zA-Z0-9._-]{2,256}@[a-zA-Z][a-zA-Z0-9.-]{1,63}$/.test(v.trim());

/** Short reference printed on the bill and sent as the UPI note, so the cashier can match payments. */
export const billRef = (billId: string) => billId.replace(/-/g, "").slice(0, 6).toUpperCase();

export function upiLink(o: { vpa: string; payee: string; amount: number; note: string }) {
  const p = new URLSearchParams({ pa: o.vpa.trim(), pn: o.payee.slice(0, 50), am: o.amount.toFixed(2), cu: "INR", tn: o.note.slice(0, 60) });
  return `upi://pay?${p.toString().replace(/\+/g, "%20")}`;
}

/** The UPI ID to put on bills: the restaurant's own, or a clearly marked sample on the demo. */
export function billVpa(r: { id: string; upi_vpa: string | null }): { vpa: string; sample: boolean } | null {
  if (r.upi_vpa && isVpa(r.upi_vpa)) return { vpa: r.upi_vpa.trim(), sample: false };
  if (r.id === DEMO_RESTAURANT_ID) return { vpa: DEMO_SAMPLE_VPA, sample: true };
  return null;
}
