export const inr = (n: number | string | null | undefined, decimals = 2) =>
  "₹" +
  Number(n ?? 0).toLocaleString("en-IN", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });

export const inr0 = (n: number | string | null | undefined) => inr(n, 0);

export const istTime = (d: string | Date) =>
  new Date(d).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" });

export const istDateTime = (d: string | Date) =>
  new Date(d).toLocaleString("en-IN", {
    day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata",
  });

export const istToday = () =>
  new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }); // YYYY-MM-DD

export const minutesSince = (d: string) => Math.max(0, Math.floor((Date.now() - new Date(d).getTime()) / 60000));

export function errMsg(e: unknown): string {
  const m = (e as { message?: string })?.message ?? String(e);
  if (m.includes("ITEM_UNAVAILABLE")) return `Sorry, ${m.split(":").slice(1).join(":").trim() || "an item"} just went out of stock.`;
  const map: Record<string, string> = {
    TABLE_NOT_FOUND: "This table QR is not valid. Please ask the staff for help.",
    TOO_MANY_ORDERS: "Too many orders in a short time. Please wait a few minutes or call the waiter.",
    EMPTY_ORDER: "Your cart is empty.",
    FORBIDDEN: "You don't have permission to do that.",
    NO_OPEN_BILL: "There is no open bill for this table.",
    DEMO_DISABLED: "Online payment is not set up yet. Please pay at the counter.",
    PAID_BILL_LOCKED: "Paid bills can only be changed by a manager.",
  };
  for (const k of Object.keys(map)) if (m.includes(k)) return map[k];
  return m;
}

export function downloadCsv(filename: string, rows: (string | number | null | undefined)[][]) {
  const csv = rows
    .map((r) => r.map((c) => `"${String(c ?? "").replace(/"/g, '""')}"`).join(","))
    .join("\n");
  const blob = new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  URL.revokeObjectURL(a.href);
}

// Indian number-to-words for invoices (rupees)
export function amountInWords(n: number): string {
  const a = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve",
    "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen"];
  const b = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];
  const two = (x: number) => (x < 20 ? a[x] : b[Math.floor(x / 10)] + (x % 10 ? " " + a[x % 10] : ""));
  const three = (x: number) =>
    (Math.floor(x / 100) ? a[Math.floor(x / 100)] + " Hundred" + (x % 100 ? " " : "") : "") + (x % 100 ? two(x % 100) : "");
  let num = Math.round(n);
  if (num === 0) return "Zero Rupees Only";
  const parts: string[] = [];
  const crore = Math.floor(num / 1e7); num %= 1e7;
  const lakh = Math.floor(num / 1e5); num %= 1e5;
  const thousand = Math.floor(num / 1e3); num %= 1e3;
  if (crore) parts.push(three(crore) + " Crore");
  if (lakh) parts.push(two(lakh) + " Lakh");
  if (thousand) parts.push(two(thousand) + " Thousand");
  if (num) parts.push(three(num));
  return "Rupees " + parts.join(" ") + " Only";
}
