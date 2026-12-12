import { NextResponse } from "next/server";

import { markMilestoneFunded } from "@/lib/escrow";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  SERVICE_ROLE_NOT_CONFIGURED_ERROR,
  isServiceRoleConfigured,
  isSupabaseConfigured,
  NOT_CONFIGURED_ERROR,
} from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";
import {
  RAZORPAY_NOT_CONFIGURED_ERROR,
  RazorpayError,
  captureRazorpayPayment,
  fetchRazorpayOrder,
  fetchRazorpayPayment,
  isRazorpayConfigured,
  verifyCheckoutSignature,
} from "@/lib/razorpay";

export const runtime = "nodejs";

/**
 * POST /api/razorpay/verify — called by the Checkout handler in the browser
 * after a payment succeeds. Verifies the HMAC signature Razorpay handed the
 * client, then re-fetches the payment server-side (never trusts the client's
 * claim) before flipping the milestone to funded_in_escrow. The webhook stays
 * the authoritative fallback; markMilestoneFunded is idempotent so both paths
 * can safely run.
 *
 * Body: { orderId, paymentId, signature }
 */
export async function POST(request: Request) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ error: NOT_CONFIGURED_ERROR }, { status: 503 });
  }
  if (!isServiceRoleConfigured()) {
    return NextResponse.json(
      { error: SERVICE_ROLE_NOT_CONFIGURED_ERROR },
      { status: 503 }
    );
  }
  if (!isRazorpayConfigured()) {
    return NextResponse.json(
      { error: RAZORPAY_NOT_CONFIGURED_ERROR },
      { status: 503 }
    );
  }

  const authClient = await createClient();
  const {
    data: { user },
    error: authError,
  } = await authClient.auth.getUser();
  if (authError) {
    return NextResponse.json(
      { error: "Could not verify your sign-in." },
      { status: 401 }
    );
  }
  if (!user) {
    return NextResponse.json(
      { error: "Sign in with the client account that created this order." },
      { status: 401 }
    );
  }
  const { data: profile, error: profileError } = await authClient
    .from("users")
    .select("role")
    .eq("id", user.id)
    .maybeSingle();
  if (profileError) {
    return NextResponse.json({ error: profileError.message }, { status: 500 });
  }
  if (profile?.role !== "client") {
    return NextResponse.json(
      { error: "Only a client account can confirm milestone funding." },
      { status: 403 }
    );
  }

  const body = await request.json().catch(() => null);
  const orderId = typeof body?.orderId === "string" ? body.orderId : "";
  const paymentId = typeof body?.paymentId === "string" ? body.paymentId : "";
  const signature = typeof body?.signature === "string" ? body.signature : "";

  if (!orderId || !paymentId || !signature) {
    return NextResponse.json(
      { error: "Missing orderId / paymentId / signature." },
      { status: 400 }
    );
  }

  // 1) Signature check — proves Razorpay issued this handler response.
  if (!verifyCheckoutSignature({ orderId, paymentId, signature })) {
    return NextResponse.json(
      { error: "Signature verification failed." },
      { status: 400 }
    );
  }

  try {
    // 2) Server-side truth: the payment exists and belongs to this order.
    let payment = await fetchRazorpayPayment(paymentId);
    if (payment.order_id !== orderId) {
      return NextResponse.json(
        { error: "Payment does not belong to this order." },
        { status: 400 }
      );
    }

    // 3) Resolve the milestone from the Razorpay order — not from the client.
    const order = await fetchRazorpayOrder(orderId);
    if (order.id !== orderId || order.currency !== "INR") {
      return NextResponse.json(
        { error: "Order does not match this INR milestone payment." },
        { status: 400 }
      );
    }
    if (order.notes?.client_id !== user.id) {
      return NextResponse.json(
        { error: "This payment order belongs to a different client account." },
        { status: 403 }
      );
    }
    const projectId = order.notes?.project_id as string | undefined;
    if (!projectId) {
      return NextResponse.json(
        { error: "Order has no project attached." },
        { status: 400 }
      );
    }
    const adminClient = createAdminClient();
    const { data: project, error: projectError } = await adminClient
      .from("projects")
      .select("client_id")
      .eq("id", projectId)
      .maybeSingle();
    if (projectError) {
      return NextResponse.json({ error: projectError.message }, { status: 500 });
    }
    if (project?.client_id !== user.id) {
      return NextResponse.json(
        { error: "This project is not assigned to your client account." },
        { status: 403 }
      );
    }
    const milestoneId = order?.notes?.milestone_id as string | undefined;
    if (!milestoneId) {
      return NextResponse.json(
        { error: "Order has no milestone attached." },
        { status: 400 }
      );
    }

    const orderAmountPaise = Number(order.amount);
    const paymentAmountPaise = Number(payment.amount);
    if (
      !Number.isSafeInteger(orderAmountPaise) ||
      orderAmountPaise <= 0 ||
      payment.currency !== "INR" ||
      paymentAmountPaise !== orderAmountPaise
    ) {
      return NextResponse.json(
        { error: "Payment amount does not match the Razorpay order." },
        { status: 400 }
      );
    }

    // If the Razorpay account is not set to auto-capture, capture the
    // authorized payment explicitly, then re-read its server-side status.
    if (payment.captured !== true && payment.status === "authorized") {
      await captureRazorpayPayment(paymentId, orderAmountPaise);
      payment = await fetchRazorpayPayment(paymentId);
    }
    if (payment.captured !== true) {
      return NextResponse.json(
        { error: "Razorpay has not captured this payment yet." },
        { status: 409 }
      );
    }

    const result = await markMilestoneFunded({
      milestoneId,
      razorpayOrderId: orderId,
      razorpayPaymentId: paymentId,
      amountPaise: paymentAmountPaise,
    });

    if (!result.ok) {
      // A duplicate capture is reported with whether the money went back.
      return NextResponse.json(
        {
          error: result.error,
          duplicatePayment: result.duplicatePayment,
          duplicateRefunded: result.duplicateRefunded,
        },
        { status: result.duplicatePayment ? 409 : 400 }
      );
    }

    // Hand back the payment IDs for the client dashboard confirmation.
    return NextResponse.json({
      ok: true,
      status: result.status,
      paymentId,
      orderId,
      amountPaise: Number(payment.amount),
    });
  } catch (err) {
    if (err instanceof RazorpayError) {
      return NextResponse.json({ error: err.message }, { status: 502 });
    }
    console.error("[razorpay/verify] unexpected error:", err);
    return NextResponse.json(
      { error: "Could not verify the payment. Try again." },
      { status: 500 }
    );
  }
}
