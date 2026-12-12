/** Domain types mirroring supabase/migrations/00001_initial_schema.sql */

export type UserRole = "freelancer" | "client";
export type ProjectStatus = "draft" | "active" | "completed" | "disputed";
export type MilestoneStatus =
  | "pending_deposit"
  | "funded_in_escrow"
  | "ready_for_review"
  | "released"
  | "disputed"
  /** Client-won dispute outcome: the escrow payment was returned. */
  | "refunded";
export type VerificationType = "github_pr" | "figma_approval" | "manual_review";
/** `refunding` = a refund was claimed and is in flight (migration 00005). */
export type EscrowStatus = "locked" | "refunding" | "released" | "refunded";
export type DisputeStatus =
  | "open"
  | "resolved_freelancer"
  | "resolved_client";

export interface Profile {
  id: string;
  email: string;
  role: UserRole;
  full_name: string | null;
  github_username: string | null;
  upi_id: string | null;
  created_at: string;
}

export interface Project {
  id: string;
  title: string;
  description: string | null;
  freelancer_id: string;
  client_email: string | null;
  client_id: string | null;
  total_amount: number;
  status: ProjectStatus;
  created_at: string;
  milestones?: Milestone[];
}

export interface Milestone {
  id: string;
  project_id: string;
  title: string;
  amount: number;
  status: MilestoneStatus;
  verification_type: VerificationType;
  github_repo_owner: string | null;
  github_repo_name: string | null;
  github_pr_number: number | null;
  github_installation_id: number | null;
  figma_file_key: string | null;
  submitted_at: string | null;
  auto_release_deadline: string | null;
  created_at: string;
}

export interface EscrowTransaction {
  id: string;
  milestone_id: string;
  razorpay_order_id: string;
  razorpay_payment_id: string | null;
  razorpay_transfer_id: string | null;
  amount: number;
  status: EscrowStatus;
  created_at: string;
}

/**
 * A second captured payment for an already-funded milestone. Refunded
 * automatically, or flagged `needs_review` for an admin.
 */
export interface DuplicatePayment {
  id: string;
  milestone_id: string;
  razorpay_order_id: string;
  razorpay_payment_id: string;
  amount_paise: number;
  status: "pending" | "refunded" | "needs_review";
  razorpay_refund_id: string | null;
  note: string | null;
  created_at: string;
}

export interface Dispute {
  id: string;
  milestone_id: string;
  raised_by_id: string;
  reason: string;
  evidence_url: string | null;
  status: DisputeStatus;
  created_at: string;
}

export type ActionResult<T> = { data: T | null; error: string | null };
