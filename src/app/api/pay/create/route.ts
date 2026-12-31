import { serverSb } from "@/lib/server-supabase";
import { rzpConfigured, rzpCreateOrder } from "@/lib/razorpay";
import { allow, bad, clientIp, isQrToken, readJson, tooMany } from "@/lib/guard";

export async function POST(req: Request) {
  if (!rzpConfigured()) return bad("Online payments are not configured");
  const ip = clientIp(req.headers);
  if (!(await allow(`paycreate:ip:${ip}`, 20, 600))) return tooMany();
  const body = await readJson(req);
  const token = body?.token;
  if (!isQrToken(token)) return bad("Invalid table");
  const device = typeof body?.device === "string" && /^[0-9a-f]{32}$/.test(body.device) ? body.device : null;
  if (!(await allow(`paycreate:t:${token}`, 10, 600))) return tooMany();
  const db = serverSb();
  const secret = process.env.GATEWAY_SECRET!;
  const { data: bill, error } = await db.rpc("gateway_bill_for_payment", { p_secret: secret, p_token: token, p_device: device });
  if (error) return bad(error.message.includes("NO_OPEN_BILL") ? "No open bill for this table" : error.code === "TC002" ? "You can pay once all your items are served." : error.code === "TC003" ? "This table is in use by another guest." : "Could not load bill");
  const amount = Math.round(Number(bill.total) * 100);
  if (!Number.isFinite(amount) || amount < 100) return bad("Bill amount too small");
  if (amount > 10_00_000_00) return bad("Bill amount too large for online payment");
  try {
    const order = await rzpCreateOrder(amount, String(bill.bill_id).slice(0, 40), { bill_id: bill.bill_id });
    const { error: e2 } = await db.rpc("gateway_record_order", { p_secret: secret, p_bill: bill.bill_id, p_amount: Number(bill.total), p_provider_order: order.id });
    if (e2) throw new Error("Could not record payment");
    return Response.json({ key: process.env.RAZORPAY_KEY_ID, order_id: order.id, amount: order.amount });
  } catch {
    return Response.json({ error: "Could not start payment. Please try again or pay at the counter." }, { status: 502 });
  }
}
