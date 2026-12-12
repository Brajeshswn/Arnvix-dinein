// Per-restaurant brand colour: overrides the --color-brand-* CSS variables used by Tailwind utilities.
const HEX = /^#([0-9a-f]{6})$/i;

function mix(hex: string, target: number, amount: number) {
  const n = parseInt(hex.slice(1), 16);
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => Math.round(c + (target - c) * amount));
  return "#" + ch.map((c) => c.toString(16).padStart(2, "0")).join("");
}

export function brandStyle(color: string | null | undefined): Record<string, string> {
  if (!color || !HEX.test(color)) return {};
  return {
    "--color-brand-50": mix(color, 255, 0.92),
    "--color-brand-100": mix(color, 255, 0.82),
    "--color-brand-500": mix(color, 255, 0.15),
    "--color-brand-600": color,
    "--color-brand-700": mix(color, 0, 0.2),
  };
}

export const isHexColor = (c: string) => HEX.test(c);

// Public demo restaurant ("Spice Route Kitchen"): anyone can try it from /demo, it resets every night.
export const DEMO_RESTAURANT_ID = "5bdd1866-baa5-4f87-814f-b5fa6458e988";
export const DEMO_TABLE_TOKEN = process.env.NEXT_PUBLIC_DEMO_TABLE_TOKEN || "9c4cfadeebe41f695a";
export const DEMO_PASSWORD = "Demo@1234";
export const DEMO_ROLES = [
  { key: "owner", email: "owner@example.com", title: "Owner / Manager", icon: "👑", home: "/admin",
    does: "Dashboard, sales and GST reports, menu and prices, tables and QR codes, staff, settings" },
  { key: "waiter", email: "waiter@example.com", title: "Captain / Waiter", icon: "🧑‍🍳", home: "/admin/floor",
    does: "Floor plan, take orders at the table, send KOT, serve ready food, answer guest calls" },
  { key: "kitchen", email: "kitchen@example.com", title: "Kitchen (KDS)", icon: "🔥", home: "/admin/kitchen",
    does: "New KOTs with sound, accept, start cooking, mark ready, print KOT, switch off sold-out dishes" },
  { key: "cashier", email: "cashier@example.com", title: "Cashier", icon: "🧾", home: "/admin/floor",
    does: "Running bills, discounts, settle by Cash, UPI or Card, print GST bill" },
] as const;
