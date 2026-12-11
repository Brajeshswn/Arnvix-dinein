import { serverSb } from "@/lib/server-supabase";
import { rzpConfigured, rzpCreateOrder } from "@/lib/razorpay";

export async function POST(req: Request) {
  if (!rzpConfigured()) return Response.json({ error: "Online payments are not configured" }, { status: 400 });
  const { token } = await req.json().catch(() => ({}));
  if (typeof token !== "string" || token.length > 64) return Response.json({ error: "Invalid table" }, { status: 400 });
  const db = serverSb();
  const secret = process.env.GATEWAY_SECRET!;
  const { data: bill, error } = await db.rpc("gateway_bill_for_payment", { p_secret: secret, p_token: token });
  if (error) return Response.json({ error: error.message.includes("NO_OPEN_BILL") ? "No open bill for this table" : "Could not load bill" }, { status: 400 });
  const amount = Math.round(Number(bill.total) * 100);
  if (amount < 100) return Response.json({ error: "Bill amount too small" }, { status: 400 });
  try {
    const order = await rzpCreateOrder(amount, String(bill.bill_id).slice(0, 40), { bill_id: bill.bill_id });
    const { error: e2 } = await db.rpc("gateway_record_order", { p_secret: secret, p_bill: bill.bill_id, p_amount: Number(bill.total), p_provider_order: order.id });
    if (e2) throw new Error("Could not record payment");
    return Response.json({ key: process.env.RAZORPAY_KEY_ID, order_id: order.id, amount: order.amount });
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 502 });
  }
}
