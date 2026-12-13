import { createAdminClient } from "@/lib/supabase/admin";
import {
  RazorpayError,
  createRazorpayRefund,
} from "@/lib/razorpay";
import type { MilestoneStatus, ProjectStatus } from "@/lib/types";

/**
 * Payout execution for a milestone release.
 *
 * Shared by three callers — the client's "Approve & Record Payout" button
 * (via the releaseMilestone server action), the /api/cron/auto-release job
 * (countdown expiry), and the dispute-resolution path later on.
 *
 * Safety properties:
 * Releases create a simulated payout ledger entry only. No payout API is
 * called; the test-mode guard prevents simulating a release against live
 * Razorpay payments.
 */

export interface PayoutResult {
  ok: boolean;
  /** Whether a payout was simulated, transferred, refunded, or skipped. */
  payout?: "simulated" | "transferred" | "refunded" | "skipped_no_payment";
  payoutReference?: string;
  refundId?: string;
  status?: MilestoneStatus;
  error?: string;
}

/** Escrow transactions for a milestone, newest first. */
async function latestEscrowTx(supabase: ReturnType<typeof createAdminClient>, milestoneId: string) {
  const { data, error } = await supabase
    .from("escrow_transactions")
    .select("id, razorpay_payment_id, razorpay_transfer_id, simulated_payout_id, razorpay_refund_id, status, amount")
    .eq("milestone_id", milestoneId)
    .order("created_at", { ascending: false })
    .limit(1);
  if (error) throw new Error(error.message);
  return data?.[0] ?? null;
}

/**
 * After a dispute resolves, the project leaves the frozen "disputed" state:
 * completed when every milestone is released, otherwise back to active.
 * Status-guarded on disputed so normal project flows are never touched.
 */
async function unfreezeProject(
  supabase: ReturnType<typeof createAdminClient>,
  projectId: string
) {
  const { data: project } = await supabase
    .from("projects")
    .select("status")
    .eq("id", projectId)
    .maybeSingle();
  if (project?.status !== "disputed") return;

  const { data: remaining } = await supabase
    .from("milestones")
    .select("id")
    .eq("project_id", projectId)
    .neq("status", "released")
    .limit(1);
  const next: ProjectStatus = (remaining ?? []).length === 0 ? "completed" : "active";

  await supabase
    .from("projects")
    .update({ status: next })
    .eq("id", projectId)
    .eq("status", "disputed");
}

/** Mirror of release_due_milestones(): complete when everything is released. */
async function markProjectCompleted(
  supabase: ReturnType<typeof createAdminClient>,
  projectId: string
) {
  const { data: remaining } = await supabase
    .from("milestones")
    .select("id")
    .eq("project_id", projectId)
    .neq("status", "released")
    .limit(1);
  if ((remaining ?? []).length === 0) {
    await supabase
      .from("projects")
      .update({ status: "completed" satisfies ProjectStatus })
      .eq("id", projectId)
      .neq("status", "completed");
  }
}

/**
 * Releases a milestone and records a simulated payout for the freelancer.
 * Returns ok=true when the milestone ends up released (or already was).
 *
 * `fromStatus` selects the legal pre-state: ready_for_review for the normal
 * approve/cron paths, disputed when an admin resolves a dispute in the
 * freelancer's favour (the DB trigger froze the milestone on dispute open).
 */
export async function releaseAndPayout(
  milestoneId: string,
  options: { fromStatus?: Extract<MilestoneStatus, "ready_for_review" | "disputed"> } = {}
): Promise<PayoutResult> {
  const fromStatus = options.fromStatus ?? "ready_for_review";
  const supabase = createAdminClient();

  const { data: milestone, error: loadError } = await supabase
    .from("milestones")
    .select("id, project_id, status")
    .eq("id", milestoneId)
    .maybeSingle();

  if (loadError) return { ok: false, error: loadError.message };
  if (!milestone) return { ok: false, error: "Milestone not found." };

  // Already released after a recorded payout is an idempotent success.
  if (milestone.status === "released") {
    const escrow = await latestEscrowTx(supabase, milestone.id);
    if (escrow?.simulated_payout_id) {
      return {
        ok: true,
        status: "released",
        payout: "simulated",
        payoutReference: escrow.simulated_payout_id,
      };
    }
    if (!escrow?.razorpay_transfer_id) {
      return {
        ok: false,
        error:
          "This milestone is marked released without a recorded payout. Reconcile it before retrying.",
      };
    }
    return {
      ok: true,
      status: "released",
      payout: "transferred",
      payoutReference: escrow.razorpay_transfer_id,
    };
  }
  if (milestone.status !== fromStatus) {
    return {
      ok: false,
      error: `Milestone is "${milestone.status}" — only work that is ${fromStatus.replace("_", " ")} can be released.`,
    };
  }

  const escrow = await latestEscrowTx(supabase, milestone.id);

  // Never report a release when there is no captured payment to transfer.
  if (!escrow?.razorpay_payment_id) {
    return {
      ok: false,
      error:
        "No captured Razorpay payment is recorded for this milestone. It cannot be released.",
    };
  }

  if (escrow.razorpay_transfer_id) {
    // A provider transfer from an earlier deployment already exists.
    const finalized = await finalizeRelease(
      supabase,
      milestone.id,
      milestone.project_id,
      fromStatus
    );
    if (!finalized.ok) return { ok: false, error: finalized.error };
    return {
      ok: true,
      status: "released",
      payout: "transferred",
      payoutReference: escrow.razorpay_transfer_id,
    };
  }

  if (escrow.simulated_payout_id) {
    const finalized = await finalizeRelease(
      supabase,
      milestone.id,
      milestone.project_id,
      fromStatus
    );
    if (!finalized.ok) return { ok: false, error: finalized.error };
    return {
      ok: true,
      status: "released",
      payout: "simulated",
      payoutReference: escrow.simulated_payout_id,
    };
  }

  if (process.env.PAYOUT_MODE !== "simulated") {
    return {
      ok: false,
      error: "Payout mode must be set to simulated. Provider payouts are disabled.",
    };
  }
  if (!process.env.RAZORPAY_KEY_ID?.startsWith("rzp_test_")) {
    return {
      ok: false,
      error:
        "Simulated payouts require a Razorpay test-mode key. Live payments cannot be released in simulation mode.",
    };
  }

  const payoutReference = `sim_${milestone.id}`;
  const { data: recorded, error: recordError } = await supabase
    .from("escrow_transactions")
    .update({
      simulated_payout_id: payoutReference,
      simulated_payout_at: new Date().toISOString(),
      status: "released" as const,
    })
    .eq("id", escrow.id)
    .eq("status", "locked")
    .is("razorpay_transfer_id", null)
    .is("simulated_payout_id", null)
    .select("id")
    .maybeSingle();

  if (recordError) return { ok: false, error: recordError.message };

  if (!recorded) {
    const latest = await latestEscrowTx(supabase, milestone.id);
    if (latest?.razorpay_transfer_id) {
      const finalized = await finalizeRelease(
        supabase,
        milestone.id,
        milestone.project_id,
        fromStatus
      );
      if (!finalized.ok) return { ok: false, error: finalized.error };
      return {
        ok: true,
        status: "released",
        payout: "transferred",
        payoutReference: latest.razorpay_transfer_id,
      };
    }
    if (latest?.simulated_payout_id !== payoutReference) {
      return {
        ok: false,
        error: "Could not record the simulated payout; refresh and retry.",
      };
    }
  }

  const finalized = await finalizeRelease(
    supabase,
    milestone.id,
    milestone.project_id,
    fromStatus
  );
  if (!finalized.ok) return { ok: false, error: finalized.error };

  return {
    ok: true,
    status: "released",
    payout: "simulated",
    payoutReference,
  };
}

/** Status-guarded release + project completion/unfreeze. */
async function finalizeRelease(
  supabase: ReturnType<typeof createAdminClient>,
  milestoneId: string,
  projectId: string,
  fromStatus: MilestoneStatus = "ready_for_review"
): Promise<{ ok: boolean; error?: string }> {
  const { data: updated, error: updateError } = await supabase
    .from("milestones")
    .update({ status: "released" satisfies MilestoneStatus })
    .eq("id", milestoneId)
    .eq("status", fromStatus)
    .select("id")
    .maybeSingle();
  if (updateError) return { ok: false, error: updateError.message };

  if (!updated) {
    const { data: current, error: loadError } = await supabase
      .from("milestones")
      .select("status")
      .eq("id", milestoneId)
      .maybeSingle();
    if (loadError) return { ok: false, error: loadError.message };
    if (current?.status !== "released") {
      return {
        ok: false,
        error: "Milestone status changed before the payout could be finalized.",
      };
    }
  }

  if (fromStatus === "disputed") {
    await unfreezeProject(supabase, projectId);
    return { ok: true };
  }

  const { data: remaining } = await supabase
    .from("milestones")
    .select("id")
    .eq("project_id", projectId)
    .neq("status", "released")
    .limit(1);
  if ((remaining ?? []).length === 0) {
    await supabase
      .from("projects")
      .update({ status: "completed" satisfies ProjectStatus })
      .eq("id", projectId)
      .neq("status", "completed");
  }
  return { ok: true };
}

/**
 * Dispute resolved in the client's favour: refund the captured escrow
 * payment to the client and mark the milestone refunded.
 *
 * Mirrors releaseAndPayout's safety properties:
 *  - Refund attempted exactly once per escrow transaction. Razorpay's refund
 *    endpoint has no idempotency key, so the escrow row is CLAIMED first with
 *    a status-guarded update (locked -> refunding): only one caller wins, a
 *    double click or parallel admin stops before the API call, and a claim
 *    left by a crash fails closed instead of refunding twice. The resulting
 *    razorpay_refund_id is persisted for audit.
 *  - Money first, bookkeeping second: if the refund API fails, the milestone
 *    stays disputed and the admin can retry — nothing is half-resolved.
 *  - If no captured payment exists (legacy rows), the state machine simply
 *    completes without money movement.
 */
export async function refundDispute(milestoneId: string): Promise<PayoutResult> {
  const supabase = createAdminClient();

  const { data: milestone, error: loadError } = await supabase
    .from("milestones")
    .select("id, project_id, status")
    .eq("id", milestoneId)
    .maybeSingle();

  if (loadError) return { ok: false, error: loadError.message };
  if (!milestone) return { ok: false, error: "Milestone not found." };

  // Idempotent: a retry after success (or a webhook/cron race) is a no-op.
  if (milestone.status === "refunded") {
    return { ok: true, status: "refunded" };
  }
  if (milestone.status !== "disputed") {
    return {
      ok: false,
      error: `Milestone is "${milestone.status}" — only a disputed milestone can be refunded.`,
    };
  }

  const escrow = await latestEscrowTx(supabase, milestone.id);

  // No captured payment on record — resolve the state machine without money.
  if (!escrow?.razorpay_payment_id) {
    const { data: updated, error: updateError } = await supabase
      .from("milestones")
      .update({ status: "refunded" satisfies MilestoneStatus })
      .eq("id", milestone.id)
      .eq("status", "disputed")
      .select("status")
      .maybeSingle();
    if (updateError) return { ok: false, error: updateError.message };
    await unfreezeProject(supabase, milestone.project_id);
    return updated
      ? { ok: true, status: "refunded", payout: "skipped_no_payment" }
      : { ok: false, error: "Milestone was resolved concurrently." };
  }

  // Already refunded earlier (retry path) — finish the bookkeeping.
  if (escrow.status === "refunded" || escrow.razorpay_refund_id) {
    await finalizeRefund(supabase, milestone.id, milestone.project_id);
    return {
      ok: true,
      status: "refunded",
      payout: "refunded",
      refundId: escrow.razorpay_refund_id ?? undefined,
    };
  }

  // The transfer already paid the freelancer — refunding would double-refund
  // a payment that Route split. Block it; support handles these manually.
  if (escrow.razorpay_transfer_id) {
    return {
      ok: false,
      error:
        "Funds were already transferred to the freelancer for this milestone — a Razorpay refund would claw back money the freelancer received. Resolve this case with Razorpay support instead.",
    };
  }

  // Claim the escrow row BEFORE the API call. The status guard makes the
  // claim atomic: a second click, a parallel admin or a retried request gets
  // zero rows back here and never reaches Razorpay, so one payment can never
  // be refunded twice.
  const { data: claim, error: claimError } = await supabase
    .from("escrow_transactions")
    .update({ status: "refunding" as const })
    .eq("id", escrow.id)
    .eq("status", "locked")
    .select("id")
    .maybeSingle();

  if (claimError) return { ok: false, error: claimError.message };
  if (!claim) {
    return {
      ok: false,
      error:
        "A refund for this milestone is already in progress or done — refresh the dispute to see its current state before retrying.",
    };
  }

  try {
    const refund = await createRazorpayRefund({
      paymentId: escrow.razorpay_payment_id,
      amountPaise: Math.round(Number(escrow.amount) * 100),
      notes: { milestone_id: milestone.id, dispute_refund: "true" },
    });

    await supabase
      .from("escrow_transactions")
      .update({
        status: "refunded" as const,
        razorpay_refund_id: refund.id as string,
      })
      .eq("id", escrow.id)
      .eq("status", "refunding");

    await finalizeRefund(supabase, milestone.id, milestone.project_id);

    return {
      ok: true,
      status: "refunded",
      payout: "refunded",
      refundId: refund.id as string,
    };
  } catch (err) {
    // Give the claim back so the admin can retry; the milestone stays
    // disputed, so nothing is half-resolved.
    await supabase
      .from("escrow_transactions")
      .update({ status: "locked" as const })
      .eq("id", escrow.id)
      .eq("status", "refunding");

    if (err instanceof RazorpayError) {
      return {
        ok: false,
        error: `Refund failed: ${err.message} (milestone stays disputed — retrying is safe).`,
      };
    }
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Refund failed.",
    };
  }
}

/* ------------------------------------------------------------------ *
 * Extra captured payments
 * ------------------------------------------------------------------ */

export interface DuplicateRefundResult {
  ok: boolean;
  refunded: boolean;
  refundId?: string;
  error?: string;
}

/**
 * A claim older than this is treated as abandoned (the process died between
 * recording the row and finishing the refund) and may be retried.
 */
const STALE_REFUND_MS = 5 * 60 * 1000;

/** Calls Razorpay for one recorded duplicate row and stores the outcome. */
async function attemptDuplicateRefund(
  supabase: ReturnType<typeof createAdminClient>,
  rowId: string,
  input: { milestoneId: string; razorpayPaymentId: string; amountPaise: number }
): Promise<DuplicateRefundResult> {
  try {
    const refund = await createRazorpayRefund({
      paymentId: input.razorpayPaymentId,
      amountPaise: input.amountPaise,
      notes: { milestone_id: input.milestoneId, duplicate_payment: "true" },
    });

    await supabase
      .from("duplicate_payments")
      .update({
        status: "refunded" as const,
        razorpay_refund_id: refund.id as string,
        note: "Extra captured payment refunded to the payer automatically.",
      })
      .eq("id", rowId)
      .eq("status", "pending");

    return { ok: true, refunded: true, refundId: refund.id as string };
  } catch (err) {
    const message =
      err instanceof RazorpayError
        ? err.message
        : err instanceof Error
          ? err.message
          : "Refund failed.";

    // Flag it for an admin: the money is still with us, so it must be seen.
    await supabase
      .from("duplicate_payments")
      .update({
        status: "needs_review" as const,
        note: `Automatic refund failed: ${message}`.slice(0, 500),
      })
      .eq("id", rowId)
      .eq("status", "pending");

    return { ok: false, refunded: false, error: message };
  }
}

/**
 * A second captured payment for a milestone that was already funded.
 *
 * The money is not escrow for anything, so it goes straight back to the
 * payer. A row in duplicate_payments is written FIRST (unique per payment
 * id), so a webhook replay or a parallel verify call can never refund the
 * same capture twice. A refund that fails leaves the row at needs_review,
 * where an admin can see it and reconcile it in the Razorpay dashboard.
 *
 * A crash between recording the row and finishing the refund leaves it at
 * 'pending'. Each attempt stamps refund_claimed_at: a fresh stamp means an
 * attempt is still running (no second refund), and a stale one is reclaimed
 * and retried. A retry never reports success for money that did not move.
 */
export async function refundDuplicatePayment(input: {
  milestoneId: string;
  razorpayOrderId: string;
  razorpayPaymentId: string;
  amountPaise: number;
}): Promise<DuplicateRefundResult> {
  const supabase = createAdminClient();
  const amountPaise = Math.round(input.amountPaise);

  const { data: claimed, error: insertError } = await supabase
    .from("duplicate_payments")
    .upsert(
      {
        milestone_id: input.milestoneId,
        razorpay_order_id: input.razorpayOrderId,
        razorpay_payment_id: input.razorpayPaymentId,
        amount_paise: amountPaise,
        status: "pending" as const,
        refund_claimed_at: new Date().toISOString(),
      },
      { onConflict: "razorpay_payment_id", ignoreDuplicates: true }
    )
    .select("id")
    .maybeSingle();

  if (insertError) {
    return { ok: false, refunded: false, error: insertError.message };
  }

  // Already recorded (webhook replay / double verify): read the stored
  // outcome instead of starting a blind second refund.
  if (!claimed) {
    const { data: existing, error: loadError } = await supabase
      .from("duplicate_payments")
      .select("id, status, razorpay_refund_id, refund_claimed_at")
      .eq("razorpay_payment_id", input.razorpayPaymentId)
      .maybeSingle();

    if (loadError) return { ok: false, refunded: false, error: loadError.message };
    if (!existing) {
      return {
        ok: false,
        refunded: false,
        error: "Could not record the extra payment — try again.",
      };
    }

    if (existing.status === "refunded") {
      return {
        ok: true,
        refunded: true,
        refundId: existing.razorpay_refund_id ?? undefined,
      };
    }

    if (existing.status === "needs_review") {
      return {
        ok: false,
        refunded: false,
        error:
          "The extra payment is flagged for admin review — it was not refunded automatically.",
      };
    }

    // Still pending. Reclaim it only when the lease is stale (the earlier
    // attempt died); the guard lets exactly one retry win.
    const cutoff = new Date(Date.now() - STALE_REFUND_MS).toISOString();
    const { data: reclaimed, error: reclaimError } = await supabase
      .from("duplicate_payments")
      .update({ refund_claimed_at: new Date().toISOString() })
      .eq("id", existing.id)
      .eq("status", "pending")
      .lt("refund_claimed_at", cutoff)
      .select("id")
      .maybeSingle();

    if (reclaimError) {
      return { ok: false, refunded: false, error: reclaimError.message };
    }
    if (!reclaimed) {
      return {
        ok: false,
        refunded: false,
        error: "A refund for the extra payment is already in progress.",
      };
    }

    // The earlier attempt was abandoned — retry it for real.
    return attemptDuplicateRefund(supabase, reclaimed.id, {
      milestoneId: input.milestoneId,
      razorpayPaymentId: input.razorpayPaymentId,
      amountPaise,
    });
  }

  // A fresh row: this call owns the claim, so refund it now.
  return attemptDuplicateRefund(supabase, claimed.id, {
    milestoneId: input.milestoneId,
    razorpayPaymentId: input.razorpayPaymentId,
    amountPaise,
  });
}

/** Status-guarded refund completion + project unfreeze. */
async function finalizeRefund(
  supabase: ReturnType<typeof createAdminClient>,
  milestoneId: string,
  projectId: string
) {
  await supabase
    .from("milestones")
    .update({ status: "refunded" satisfies MilestoneStatus })
    .eq("id", milestoneId)
    .eq("status", "disputed");

  await unfreezeProject(supabase, projectId);
}
