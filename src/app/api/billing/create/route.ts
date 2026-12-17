import { serverSb } from "@/lib/server-supabase";
import { rzpConfigured, rzpCreateOrder } from "@/lib/razorpay";
import { allow, bad, clientIp, isUuid, readJson, tooMany } from "@/lib/guard";

// Starts a Razorpay order for a pending subscription invoice. The caller must be the restaurant's owner or manager.
export async function POST(req: Request) {
  if (!rzpConfigured()) return bad("Online payments are not configured");
  if (!(await allow(`billcreate:ip:${clientIp(req.headers)}`, 30, 3600))) return tooMany();
  const token = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  const body = await readJson(req);
  const invoice_id = body?.invoice_id;
  if (!token || token.length > 4096 || !isUuid(invoice_id)) return bad();
  const db = serverSb();
  const { data: { user } } = await db.auth.getUser(token);
  if (!user) return Response.json({ error: "Please sign in again" }, { status: 401 });
  if (!(await allow(`billcreate:u:${user.id}`, 10, 3600))) return tooMany();
  const secret = process.env.GATEWAY_SECRET!;
  const { data: inv, error } = await db.rpc("gateway_sub_invoice", { p_secret: secret, p_invoice: invoice_id, p_user: user.id });
  if (error) return bad("Invoice not found");
  try {
    const order = await rzpCreateOrder(Math.round(Number(inv.total) * 100), `sub_${invoice_id.slice(0, 30)}`, { kind: "subscription", invoice_id });
    const { error: e2 } = await db.rpc("gateway_sub_record_order", { p_secret: secret, p_invoice: invoice_id, p_order: order.id });
    if (e2) throw new Error("Could not record payment");
    return Response.json({ key: process.env.RAZORPAY_KEY_ID, order_id: order.id, amount: order.amount, email: inv.email, phone: inv.phone });
  } catch {
    return Response.json({ error: "Could not start payment. Please try again." }, { status: 502 });
  }
}
