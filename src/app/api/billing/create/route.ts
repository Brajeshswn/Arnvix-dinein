import { serverSb } from "@/lib/server-supabase";
import { rzpConfigured, rzpCreateOrder } from "@/lib/razorpay";

// Starts a Razorpay order for a pending subscription invoice. The caller must be the restaurant's owner or manager.
export async function POST(req: Request) {
  if (!rzpConfigured()) return Response.json({ error: "Online payments are not configured" }, { status: 400 });
  const token = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  const { invoice_id } = await req.json().catch(() => ({}));
  if (!token || typeof invoice_id !== "string" || invoice_id.length > 40) return Response.json({ error: "Bad request" }, { status: 400 });
  const db = serverSb();
  const { data: { user } } = await db.auth.getUser(token);
  if (!user) return Response.json({ error: "Please sign in again" }, { status: 401 });
  const secret = process.env.GATEWAY_SECRET!;
  const { data: inv, error } = await db.rpc("gateway_sub_invoice", { p_secret: secret, p_invoice: invoice_id, p_user: user.id });
  if (error) return Response.json({ error: "Invoice not found" }, { status: 400 });
  try {
    const order = await rzpCreateOrder(Math.round(Number(inv.total) * 100), `sub_${String(invoice_id).slice(0, 30)}`, { kind: "subscription", invoice_id });
    const { error: e2 } = await db.rpc("gateway_sub_record_order", { p_secret: secret, p_invoice: invoice_id, p_order: order.id });
    if (e2) throw new Error("Could not record payment");
    return Response.json({ key: process.env.RAZORPAY_KEY_ID, order_id: order.id, amount: order.amount, email: inv.email, phone: inv.phone });
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 502 });
  }
}
