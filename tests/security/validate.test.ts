// Unit tests for the API input checks and Razorpay signature checks. Run: node --test --experimental-strip-types
import { test } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { isQrToken, isUuid, isRzpTriple, clientIp, RE_HEX_SIG } from "./validate.ts";

test("QR token: accepts real tokens, rejects junk", () => {
  assert.equal(isQrToken("9c4cfadeebe41f695a"), true);
  for (const bad of ["", "short", "x".repeat(65), "abc'; drop table--", "../../etc/passwd", null, 123, { a: 1 }]) assert.equal(isQrToken(bad), false, String(bad));
});

test("UUID check", () => {
  assert.equal(isUuid("2b3092c1-e9d6-4126-8c87-21be958dd255"), true);
  for (const bad of ["2b3092c1", "2b3092c1-e9d6-4126-8c87-21be958dd255x", "' or 1=1 --", undefined]) assert.equal(isUuid(bad), false, String(bad));
});

test("Razorpay id + signature shapes", () => {
  const sig = "a".repeat(64);
  assert.equal(isRzpTriple("order_N5Xr3kH0vS1y2A", "pay_N5Xr4aB9cD2e3F", sig), true);
  assert.equal(isRzpTriple("o", "p", "s"), false);
  assert.equal(isRzpTriple("order_N5Xr3kH0vS1y2A", "pay_N5Xr4aB9cD2e3F", "zz"), false);
  assert.equal(isRzpTriple("order_x;drop", "pay_N5Xr4aB9cD2e3F", sig), false);
  assert.equal(RE_HEX_SIG.test("G".repeat(64)), false);
});

test("client IP comes from Vercel headers and is length-capped", () => {
  assert.equal(clientIp(new Headers({ "x-real-ip": "1.2.3.4", "x-forwarded-for": "9.9.9.9" })), "1.2.3.4");
  assert.equal(clientIp(new Headers({ "x-forwarded-for": "5.6.7.8, 10.0.0.1" })), "5.6.7.8");
  assert.equal(clientIp(new Headers()), "unknown");
  assert.equal(clientIp(new Headers({ "x-real-ip": "1".repeat(500) })).length, 64);
});

test("payment signature: valid passes, tampered fails, wrong length fails", async () => {
  process.env.RAZORPAY_KEY_SECRET = "test_secret";
  process.env.RAZORPAY_WEBHOOK_SECRET = "hook_secret";
  const { verifyPaymentSignature, verifyWebhookSignature } = await import("./razorpay.ts");
  const good = crypto.createHmac("sha256", "test_secret").update("order_A|pay_B").digest("hex");
  assert.equal(verifyPaymentSignature("order_A", "pay_B", good), true);
  assert.equal(verifyPaymentSignature("order_A", "pay_C", good), false, "swapped payment id must fail");
  assert.equal(verifyPaymentSignature("order_A", "pay_B", good.slice(0, 10)), false);
  const body = JSON.stringify({ event: "payment.captured" });
  const hs = crypto.createHmac("sha256", "hook_secret").update(body).digest("hex");
  assert.equal(verifyWebhookSignature(body, hs), true);
  assert.equal(verifyWebhookSignature(body + " ", hs), false, "edited body must fail");
  delete process.env.RAZORPAY_WEBHOOK_SECRET;
  assert.equal(verifyWebhookSignature(body, hs), false, "no secret configured must fail closed");
});
