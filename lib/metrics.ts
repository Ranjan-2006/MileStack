import { createClient } from "@/lib/supabase/server";
import type { Milestone, Project } from "@/lib/types";

export interface Metric {
  label: string;
  /** Pre-formatted display value, e.g. "₹80,000" or "3". */
  value: string;
  hint?: string;
}

function inr(n: number) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(n);
}

export interface FreelancerOverview {
  projects: Project[];
  milestones: Milestone[];
  payouts: FreelancerPayout[];
  metrics: Metric[];
}

export interface FreelancerPayout {
  id: string;
  milestoneId: string;
  milestoneTitle: string;
  amount: number;
  reference: string;
  createdAt: string | null;
}

/**
 * Everything a freelancer sees: the projects they own, their milestones, and
 * headline metrics. RLS scopes the queries to the signed-in user regardless.
 */
export async function getFreelancerOverview(): Promise<FreelancerOverview> {
  const supabase = await createClient();
  const { data: { user }, error: userError } = await supabase.auth.getUser();
  if (userError) throw new Error(`Could not load the signed-in user: ${userError.message}`);
  if (!user) throw new Error("Not authenticated. Sign in to view projects.");

  const { data: projects, error: projectsError } = await supabase
    .from("projects")
    .select("*, milestones(*)")
    .eq("freelancer_id", user.id)
    .order("created_at", { ascending: false });
  if (projectsError) throw new Error(`Could not load freelancer projects: ${projectsError.message}`);

  const projectList = (projects ?? []) as Project[];
  const projectIds = projectList.map((p) => p.id);

  // Only milestones from projects this user FREELANCES (they could also be
  // the client on other projects — those belong on the client dashboard).
  const { data: milestones, error: milestonesError } = projectIds.length
    ? await supabase
        .from("milestones")
        .select("*")
        .in("project_id", projectIds)
        .order("created_at")
    : { data: [], error: null };
  if (milestonesError) throw new Error(`Could not load project milestones: ${milestonesError.message}`);

  const allMilestones = (milestones ?? []) as Milestone[];
  const milestoneIds = allMilestones.map((milestone) => milestone.id);
  const { data: escrowTransactions, error: escrowError } = milestoneIds.length
    ? await supabase
        .from("escrow_transactions")
        .select(
          "id, milestone_id, simulated_payout_id, amount, simulated_payout_at"
        )
        .in("milestone_id", milestoneIds)
        .not("simulated_payout_id", "is", null)
        .order("simulated_payout_at", { ascending: false })
    : { data: [], error: null };
  if (escrowError) {
    throw new Error(`Could not load freelancer payouts: ${escrowError.message}`);
  }

  const milestoneById = new Map(
    allMilestones.map((milestone) => [milestone.id, milestone])
  );
  const payouts = (escrowTransactions ?? [])
    .flatMap((transaction) => {
      const milestone = milestoneById.get(transaction.milestone_id);
      const reference = transaction.simulated_payout_id;
      if (!milestone || !reference) return [];
      return [{
        id: transaction.id,
        milestoneId: milestone.id,
        milestoneTitle: milestone.title,
        amount: Number(transaction.amount),
        reference,
        createdAt: transaction.simulated_payout_at,
      }];
    })
    .slice(0, 10);

  const locked = sum(allMilestones.filter((m) => m.status === "funded_in_escrow"));
  const released = sum(allMilestones.filter((m) => m.status === "released"));
  const pendingReview = allMilestones.filter((m) => m.status === "ready_for_review");
  const awaitingDeposit = allMilestones.filter((m) => m.status === "pending_deposit");

  const metrics: Metric[] = [
    {
      label: "Total locked in escrow",
      value: inr(locked),
      hint: "Funded, not yet released",
    },
    {
      label: "Milestones pending review",
      value: String(pendingReview.length),
      hint: "Waiting on client approval",
    },
    {
      label: "Awaiting deposit",
      value: String(awaitingDeposit.length),
      hint: "Not yet funded",
    },
    {
      label: "Released in app",
      value: inr(released),
      hint: "Demo payouts are records only; no money sent",
    },
  ];

  return {
    projects: projectList,
    milestones: allMilestones,
    payouts,
    metrics,
  };
}

export interface ClientOverview {
  projects: Project[];
  invites: Project[];
  milestones: Milestone[];
  metrics: Metric[];
}

/** Everything a client sees across the projects they were invited to. */
export async function getClientOverview(): Promise<ClientOverview> {
  const supabase = await createClient();
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();
  if (userError) throw new Error(`Could not load the signed-in user: ${userError.message}`);
  if (!user) throw new Error("Not authenticated. Sign in to view projects.");

  const [projectResult, milestoneResult, inviteResult] = await Promise.all([
    supabase
      .from("projects")
      .select("*, milestones(*)")
      .eq("client_id", user.id)
      .order("created_at", { ascending: false }),
    supabase.from("milestones").select("*").order("created_at"),
    supabase
      .from("projects")
      .select("*")
      .is("client_id", null)
      .eq("client_email", user.email ?? "")
      .order("created_at", { ascending: false }),
  ]);
  if (projectResult.error) throw new Error(`Could not load client projects: ${projectResult.error.message}`);
  if (milestoneResult.error) throw new Error(`Could not load project milestones: ${milestoneResult.error.message}`);
  if (inviteResult.error) throw new Error(`Could not load project invitations: ${inviteResult.error.message}`);

  const projects = projectResult.data ?? [];
  const projectIds = new Set((projects as Project[]).map((p) => p.id));
  const allMilestones = ((milestoneResult.data ?? []) as Milestone[]).filter((m) =>
    projectIds.has(m.project_id)
  );

  const locked = sum(allMilestones.filter((m) => m.status === "funded_in_escrow"));
  const released = sum(allMilestones.filter((m) => m.status === "released"));
  const needsReview = allMilestones.filter((m) => m.status === "ready_for_review");
  const committed = (projects as Project[]).reduce(
    (acc, p) => acc + Number(p.total_amount ?? 0),
    0
  );

  const metrics: Metric[] = [
    {
      label: "Total committed",
      value: inr(committed),
      hint: "Across all projects",
    },
    {
      label: "Held in escrow",
      value: inr(locked),
      hint: "Funded, not yet released",
    },
    {
      label: "Needs your review",
      value: String(needsReview.length),
      hint: "Approve to release funds",
    },
    {
      label: "Released in app",
      value: inr(released),
      hint: "Demo payouts are records only; no money sent",
    },
  ];

  return {
    projects: projects as Project[],
    invites: (inviteResult.data ?? []) as Project[],
    milestones: allMilestones,
    metrics,
  };
}

function sum<T extends { amount: number }>(rows: T[]): number {
  return rows.reduce((acc, r) => acc + Number(r.amount ?? 0), 0);
}
