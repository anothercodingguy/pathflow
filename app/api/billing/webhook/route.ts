import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import crypto from "crypto";

const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET;

/** Razorpay signs the raw body with HMAC-SHA256 and sends the result as hex. */
function isValidSignature(rawBody: string, signature: string | null, secret: string): boolean {
  if (!signature) return false;
  const expected = crypto.createHmac("sha256", secret).update(rawBody).digest();
  const received = Buffer.from(signature, "hex");
  // timingSafeEqual throws on different lengths, so check the length first
  return received.length === expected.length && crypto.timingSafeEqual(received, expected);
}

export async function POST(request: Request) {
  try {
    // Without a private secret nothing can be verified, so refuse everything.
    // "demo" covers the old default value, which is public in this repository.
    if (!webhookSecret || webhookSecret.includes("demo")) {
      console.error("[Razorpay Webhook] RAZORPAY_WEBHOOK_SECRET is not configured; request refused.");
      return NextResponse.json({ success: false, error: "Webhook is not configured" }, { status: 503 });
    }

    const rawBody = await request.text();
    if (!isValidSignature(rawBody, request.headers.get("x-razorpay-signature"), webhookSecret)) {
      return NextResponse.json({ success: false, error: "Invalid signature" }, { status: 400 });
    }

    const payload = JSON.parse(rawBody);
    const event = payload.event;
    const paymentEntity = payload?.payload?.payment?.entity;
    const orderId = paymentEntity?.order_id || payload?.payload?.order?.entity?.id;

    if (!orderId) {
      return NextResponse.json({ success: true, message: "Ignored event without order_id" });
    }

    const order = await prisma.order.findUnique({
      where: { merchantOrderId: orderId },
      include: { user: true },
    });

    if (!order) {
      return NextResponse.json({ success: false, error: "Order not found" }, { status: 404 });
    }

    if (order.status === "SUCCESS") {
      return NextResponse.json({ success: true, message: "Order already processed" });
    }

    if (event === "payment.captured" || event === "order.paid") {
      const now = new Date();
      const expiresAt = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);

      await prisma.$transaction([
        prisma.order.update({
          where: { id: order.id },
          data: {
            status: "SUCCESS",
            paidAt: now,
            paymentDetails: JSON.stringify(paymentEntity || {}),
          },
        }),
        prisma.user.update({
          where: { id: order.userId },
          data: {
            plan: order.plan,
            planStatus: "ACTIVE",
            planStartedAt: now,
            planExpiresAt: expiresAt,
          },
        }),
        prisma.subscription.create({
          data: {
            userId: order.userId,
            plan: order.plan,
            status: "ACTIVE",
            billingCycle: "MONTHLY",
            amount: order.amount,
            currency: order.currency,
            merchantOrderId: order.merchantOrderId,
            startDate: now,
            endDate: expiresAt,
          },
        }),
      ]);
    } else if (event === "payment.failed") {
      await prisma.order.update({
        where: { id: order.id },
        data: {
          status: "FAILED",
          errorMessage: paymentEntity?.error_description || "Payment failed via webhook",
        },
      });
    }

    return NextResponse.json({ success: true });
  } catch (error: any) {
    console.error("[Razorpay Webhook Error]:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
