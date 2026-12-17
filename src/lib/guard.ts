// Server-side input checks and rate limiting for the website's API routes.
// Pure helpers are exported separately so they can be unit-tested without a server.
import { serverSb } from "@/lib/server-supabase";

import { MAX_BODY_BYTES } from "@/lib/validate";
export * from "@/lib/validate";

// Reads a JSON body with a size cap. Returns null for oversize or malformed bodies.
export async function readJson(req: Request, maxBytes = MAX_BODY_BYTES): Promise<Record<string, unknown> | null> {
  const len = Number(req.headers.get("content-length") ?? 0);
  if (len > maxBytes) return null;
  const raw = await req.text().catch(() => "");
  if (raw.length > maxBytes) return null;
  try {
    const j = JSON.parse(raw);
    return j && typeof j === "object" && !Array.isArray(j) ? (j as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

export const bad = (msg = "Bad request", status = 400) => Response.json({ error: msg }, { status });
export const tooMany = () =>
  Response.json({ error: "Too many requests. Please wait a minute and try again." }, { status: 429, headers: { "Retry-After": "60" } });

// Counts a hit in the database (shared across all server instances). Returns false when over the limit.
// If the limiter itself is unreachable we let the request through rather than block real payments.
export async function allow(key: string, max: number, windowSecs: number): Promise<boolean> {
  const secret = process.env.GATEWAY_SECRET;
  if (!secret) return true;
  const { error } = await serverSb().rpc("gateway_rate_limit", { p_secret: secret, p_key: key, p_max: max, p_window_secs: windowSecs });
  if (!error) return true;
  return !/Too many requests|RATE_LIMITED/.test(error.message ?? "");
}
