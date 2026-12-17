// Pure input checks shared by the API routes. No imports, so they can be unit-tested directly.
export const MAX_BODY_BYTES = 16 * 1024;
export const RE_QR_TOKEN = /^[A-Za-z0-9_-]{8,64}$/;
export const RE_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const RE_RZP_ORDER = /^order_[A-Za-z0-9]{6,40}$/;
export const RE_RZP_PAYMENT = /^pay_[A-Za-z0-9]{6,40}$/;
export const RE_HEX_SIG = /^[a-f0-9]{64}$/i;

export const isQrToken = (v: unknown): v is string => typeof v === "string" && RE_QR_TOKEN.test(v);
export const isUuid = (v: unknown): v is string => typeof v === "string" && RE_UUID.test(v);
export const isRzpTriple = (o: unknown, p: unknown, s: unknown): boolean =>
  typeof o === "string" && RE_RZP_ORDER.test(o) && typeof p === "string" && RE_RZP_PAYMENT.test(p) && typeof s === "string" && RE_HEX_SIG.test(s);

// The first address in x-forwarded-for is the client, as set by Vercel's edge.
export function clientIp(headers: Headers): string {
  const xff = headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  const ip = headers.get("x-real-ip")?.trim() || xff || "unknown";
  return ip.slice(0, 64);
}

