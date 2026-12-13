import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Razorpay server helpers — plain REST calls + node:crypto, so no Razorpay
 * npm package is required. The browser loads the Checkout SDK separately
 * (components/contract/fund-button.tsx).
 *
 * All keys read here are server-only; nothing below ever reaches the client.
 */

export const RAZORPAY_NOT_CONFIGURED_ERROR =
  "Razorpay is not configured. Set RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET in .env.local (see .env.example).";

export const RAZORPAY_WEBHOOK_NOT_CONFIGURED_ERROR =
  "Razorpay webhooks are not configured. Set RAZORPAY_WEBHOOK_SECRET in .env.local (see .env.example).";

export function isRazorpayConfigured() {
  return Boolean(
    process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET
  );
}

export function isWebhookConfigured() {
  return Boolean(process.env.RAZORPAY_WEBHOOK_SECRET);
}

const API_BASE = "https://api.razorpay.com/v1";

/** Razorpay API error carrying the upstream HTTP status. */
export class RazorpayError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = "RazorpayError";
    this.status = status;
  }
}

function requireRazorpayTestMode() {
  if (!process.env.RAZORPAY_KEY_ID?.startsWith("rzp_test_")) {
    throw new RazorpayError(
      "MileStack demo mode requires Razorpay test-mode keys. Live charges and payouts are disabled.",
      400
    );
  }
}

async function razorpayFetch(path: string, init?: RequestInit): Promise<any> {
  const credentials = `${process.env.RAZORPAY_KEY_ID}:${process.env.RAZORPAY_KEY_SECRET}`;
  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: {
      Authorization: `Basic ${Buffer.from(credentials).toString("base64")}`,
      "Content-Type": "application/json",
      ...init?.headers,
    },
    cache: "no-store",
  });

  const body = await res.json().catch(() => null);
  if (!res.ok) {
    throw new RazorpayError(
      body?.error?.description ??
        `Razorpay request failed (HTTP ${res.status}).`,
      res.status
    );
  }
  return body;
}

/**
 * Create an order for a milestone deposit. Capture is controlled by the
 * Razorpay account settings or performed through the capture endpoint.
 * `notes` carries the milestone id so later steps resolve it server-side.
 */
export async function createRazorpayOrder(input: {
  amountPaise: number;
  receipt: string;
  notes: Record<string, string>;
}) {
  requireRazorpayTestMode();
  return razorpayFetch("/orders", {
    method: "POST",
    body: JSON.stringify({
      amount: input.amountPaise,
      currency: "INR",
      receipt: input.receipt,
      notes: input.notes,
    }),
  });
}

export async function fetchRazorpayOrder(orderId: string) {
  return razorpayFetch(`/orders/${encodeURIComponent(orderId)}`);
}

export async function fetchRazorpayPayment(paymentId: string) {
  return razorpayFetch(`/payments/${encodeURIComponent(paymentId)}`);
}

/**
 * Full-payout refund for a dispute resolved in the client's favour. There is
 * no unique_tag on the refund endpoint, so callers must check the escrow
 * transaction's `razorpay_refund_id`/status first (lib/payouts.ts does) —
 * a refund is only ever attempted once per escrow transaction.
 */
export async function createRazorpayRefund(input: {
  paymentId: string;
  amountPaise: number;
  notes: Record<string, string>;
}) {
  requireRazorpayTestMode();
  return razorpayFetch(
    `/payments/${encodeURIComponent(input.paymentId)}/refund`,
    {
      method: "POST",
      body: JSON.stringify({
        amount: input.amountPaise,
        currency: "INR",
        notes: input.notes,
      }),
    }
  );
}

/** Capture an authorized payment (fallback if auto-capture was late). */
export async function captureRazorpayPayment(
  paymentId: string,
  amountPaise: number
) {
  requireRazorpayTestMode();
  return razorpayFetch(`/payments/${encodeURIComponent(paymentId)}/capture`, {
    method: "POST",
    body: JSON.stringify({ amount: amountPaise, currency: "INR" }),
  });
}

function safeEqual(a: string, b: string) {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

/**
 * Checkout handler signature:
 * HMAC-SHA256(`${order_id}|${payment_id}`, key_secret).
 */
export function verifyCheckoutSignature(input: {
  orderId: string;
  paymentId: string;
  signature: string;
}) {
  const secret = process.env.RAZORPAY_KEY_SECRET;
  if (!secret || !input.orderId || !input.paymentId || !input.signature) {
    return false;
  }
  const expected = createHmac("sha256", secret)
    .update(`${input.orderId}|${input.paymentId}`)
    .digest("hex");
  return safeEqual(expected, input.signature);
}

/** Webhook signature: HMAC-SHA256 of the raw request body. */
export function verifyWebhookSignature(rawBody: string, signature: string | null) {
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
  if (!secret || !signature) return false;
  const expected = createHmac("sha256", secret).update(rawBody).digest("hex");
  return safeEqual(expected, signature);
}
