import { refundDuplicatePayment } from "@/lib/payouts";
import { createAdminClient } from "@/lib/supabase/admin";
import type { MilestoneStatus } from "@/lib/types";

/**
 * Marks a milestone as funded after a Razorpay payment succeeded.
 *
 * Used by BOTH the Checkout verify route (payer may be anonymous on the
 * public contract link, so RLS cannot govern this write) and the webhook.
 * Requires SUPABASE_SERVICE_ROLE_KEY — see isServiceRoleConfigured().
 *
 * Idempotent: safe to call repeatedly for the same order (unique
 * escrow_transactions.razorpay_order_id + status-guarded milestone update),
 * so a webhook retry or a double submit can never double-fund.
 *
 * A second CAPTURED payment (a different order for an already-funded
 * milestone) is not escrow for anything. The function sends it back to the
 * payer through refundDuplicatePayment, and only flags it for an admin when
 * that refund fails.
 */
export interface FundResult {
  ok: boolean;
  status?: MilestoneStatus;
  error?: string;
  duplicatePayment?: boolean;
  /** True when the extra captured payment was returned to the payer. */
  duplicateRefunded?: boolean;
}

export async function markMilestoneFunded(input: {
  milestoneId: string;
  razorpayOrderId: string;
  razorpayPaymentId: string;
  amountPaise: number;
}): Promise<FundResult> {
  const supabase = createAdminClient();
  const { data, error } = await supabase.rpc("mark_milestone_funded", {
    p_milestone_id: input.milestoneId,
    p_razorpay_order_id: input.razorpayOrderId,
    p_razorpay_payment_id: input.razorpayPaymentId,
    p_amount_paise: input.amountPaise,
  });

  if (error) return { ok: false, error: error.message };
  if (!data || typeof data.ok !== "boolean") {
    return { ok: false, error: "Funding confirmation returned an invalid response." };
  }

  if (data.duplicatePayment === true) {
    // The milestone is already funded by another payment. Return the extra
    // capture to the payer; if that fails, the row is flagged for an admin.
    const refund = await refundDuplicatePayment({
      milestoneId: input.milestoneId,
      razorpayOrderId: input.razorpayOrderId,
      razorpayPaymentId: input.razorpayPaymentId,
      amountPaise: input.amountPaise,
    });

    return {
      ok: false,
      duplicatePayment: true,
      duplicateRefunded: refund.refunded,
      error: refund.refunded
        ? "This milestone was already funded. The extra payment was refunded to the payer."
        : `This milestone was already funded. The extra payment could not be refunded automatically (${refund.error ?? "unknown error"}) — an admin will reconcile it.`,
    };
  }

  return {
    ok: data.ok,
    status: data.status as MilestoneStatus | undefined,
    error: typeof data.error === "string" ? data.error : undefined,
    duplicatePayment: false,
  };
}
