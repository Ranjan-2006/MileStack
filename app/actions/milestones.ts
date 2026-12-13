"use server";

import { revalidatePath } from "next/cache";

import {
  fetchGitHubRepositories,
  fetchPullRequestMeta,
  GITHUB_REVIEW_WINDOW_MS,
} from "@/lib/github";
import { createAdminClient } from "@/lib/supabase/admin";
import { releaseAndPayout } from "@/lib/payouts";
import { createClient } from "@/lib/supabase/server";
import {
  NOT_CONFIGURED_ERROR,
  SERVICE_ROLE_NOT_CONFIGURED_ERROR,
  isServiceRoleConfigured,
  isSupabaseConfigured,
} from "@/lib/supabase/env";
import {
  RAZORPAY_NOT_CONFIGURED_ERROR,
  isRazorpayConfigured,
} from "@/lib/razorpay";
import {
  parseFigmaFileKey,
  parseGithubPrInput,
  validateFigmaTarget,
  validateGithubTarget,
} from "@/lib/verification";
import type {
  ActionResult,
  Milestone,
  MilestoneStatus,
  VerificationType,
} from "@/lib/types";

export interface CreateMilestoneInput {
  projectId: string;
  title: string;
  amount: number;
  verificationType: VerificationType;
  githubRepoOwner?: string;
  githubRepoName?: string;
  githubPrNumber?: number;
  githubInstallationId?: number;
  figmaFileKey?: string;
  autoReleaseDays?: number;
}

async function requireUser() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return { supabase, user };
}

async function resolveGitHubInstallationId(
  userId: string,
  owner: string,
  repo: string
): Promise<number | null> {
  const admin = createAdminClient();
  const { data: mappings, error } = await admin
    .from("github_app_installations")
    .select("installation_id")
    .eq("user_id", userId)
    .is("suspended_at", null);
  if (error) return null;

  for (const mapping of mappings ?? []) {
    const installationId = Number(mapping.installation_id);
    try {
      const repositories = await fetchGitHubRepositories(installationId);
      if (
        repositories.some(
          (repository) =>
            repository.owner.toLowerCase() === owner.toLowerCase() &&
            repository.name.toLowerCase() === repo.toLowerCase()
        )
      ) {
        return installationId;
      }
    } catch {
      // Continue to the next installation.
    }
  }
  return null;
}

/** Create a milestone on a project the user belongs to (RLS-checked). */
export async function createMilestone(
  input: CreateMilestoneInput
): Promise<ActionResult<Milestone>> {
  if (!isSupabaseConfigured()) {
    return { data: null, error: NOT_CONFIGURED_ERROR };
  }

  const { supabase, user } = await requireUser();
  if (!user) return { data: null, error: "Not authenticated. Sign in first." };

  if (!input.title || input.title.trim().length < 3) {
    return { data: null, error: "Title must be at least 3 characters." };
  }
  if (!Number.isFinite(input.amount) || input.amount <= 0) {
    return { data: null, error: "Amount must be greater than 0." };
  }

  // Verification targets must be complete — an incomplete GitHub PR target
  // can never match the webhook, and a bad Figma key fails every check.
  let githubRepoOwner = input.githubRepoOwner?.trim() || null;
  let githubRepoName = input.githubRepoName?.trim() || null;
  let githubPrNumber = input.githubPrNumber || null;
  let figmaFileKey = input.figmaFileKey?.trim() || null;

  if (input.verificationType === "github_pr") {
    const parsed = githubRepoOwner ? parseGithubPrInput(githubRepoOwner) : null;
    if (parsed?.number) {
      githubRepoOwner = parsed.owner ?? githubRepoOwner;
      githubRepoName = parsed.repo ?? githubRepoName;
      githubPrNumber = parsed.number;
    }
    const problem = validateGithubTarget({
      owner: githubRepoOwner ?? "",
      repo: githubRepoName ?? "",
      prNumber: githubPrNumber,
    });
    if (problem) return { data: null, error: problem };
  }
  if (input.verificationType === "figma_approval") {
    figmaFileKey = figmaFileKey
      ? (parseFigmaFileKey(figmaFileKey) ?? figmaFileKey)
      : null;
    const problem = validateFigmaTarget(figmaFileKey ?? "");
    if (problem) return { data: null, error: problem };
  }

  const autoReleaseDays = input.autoReleaseDays ?? 7;
  const autoReleaseDeadline = new Date(
    Date.now() + autoReleaseDays * 24 * 60 * 60 * 1000
  ).toISOString();

  const { data, error } = await supabase
    .from("milestones")
    .insert({
      project_id: input.projectId,
      title: input.title.trim(),
      amount: input.amount,
      verification_type: input.verificationType,
      github_repo_owner: githubRepoOwner,
      github_repo_name: githubRepoName,
      github_pr_number: githubPrNumber,
      figma_file_key: figmaFileKey,
      auto_release_deadline: autoReleaseDeadline,
    })
    .select()
    .single();

  if (error) return { data: null, error: error.message };

  if (
    input.verificationType === "github_pr" &&
    githubRepoOwner &&
    githubRepoName
  ) {
    const installationId = await resolveGitHubInstallationId(
      user.id,
      githubRepoOwner,
      githubRepoName
    );
    if (installationId) {
      await createAdminClient()
        .from("milestones")
        .update({ github_installation_id: installationId })
        .eq("id", data.id);
    }
  }

  revalidatePath("/dashboard");
  return { data: data as Milestone, error: null };
}

export interface UpdateMilestoneInput {
  title?: string;
  amount?: number;
  verificationType?: VerificationType;
  githubRepoOwner?: string;
  githubRepoName?: string;
  githubPrNumber?: number;
  githubInstallationId?: number;
  figmaFileKey?: string;
}

/**
 * Edits a milestone's terms BEFORE it is funded.
 *
 * Fixes the contract-generator trap: `github_pr_number` is captured at
 * contract creation, but the PR doesn't exist yet — if the merged PR ends up
 * with a different number, automated verification would silently never fire.
 * The freelancer can correct the target here instead of recreating the whole
 * contract. RLS scopes the write; the DB guard (00003) rejects edits once
 * status leaves pending_deposit, and this action re-checks first.
 */
export async function updateMilestone(
  milestoneId: string,
  input: UpdateMilestoneInput
): Promise<ActionResult<Milestone>> {
  if (!isSupabaseConfigured()) {
    return { data: null, error: NOT_CONFIGURED_ERROR };
  }

  const { supabase, user } = await requireUser();
  if (!user) return { data: null, error: "Not authenticated. Sign in first." };

  const { data: existing, error: loadError } = await supabase
    .from("milestones")
    .select("id, status, verification_type")
    .eq("id", milestoneId)
    .maybeSingle();
  if (loadError) return { data: null, error: loadError.message };
  if (!existing) {
    return { data: null, error: "Milestone not found or access denied." };
  }
  if (existing.status !== "pending_deposit") {
    return {
      data: null,
      error:
        "This milestone is already funded — its terms are locked. Open a dispute if something needs contesting.",
    };
  }

  const verificationType = input.verificationType ?? existing.verification_type;

  let githubRepoOwner = input.githubRepoOwner?.trim() || null;
  let githubRepoName = input.githubRepoName?.trim() || null;
  let githubPrNumber = input.githubPrNumber || null;
  let figmaFileKey = input.figmaFileKey?.trim() || null;

  if (verificationType === "github_pr") {
    const parsed = githubRepoOwner ? parseGithubPrInput(githubRepoOwner) : null;
    if (parsed?.number) {
      githubRepoOwner = parsed.owner ?? githubRepoOwner;
      githubRepoName = parsed.repo ?? githubRepoName;
      githubPrNumber = parsed.number;
    }
    const problem = validateGithubTarget({
      owner: githubRepoOwner ?? "",
      repo: githubRepoName ?? "",
      prNumber: githubPrNumber,
    });
    if (problem) return { data: null, error: problem };
  }
  if (verificationType === "figma_approval") {
    figmaFileKey = figmaFileKey ? (parseFigmaFileKey(figmaFileKey) ?? figmaFileKey) : null;
    const problem = validateFigmaTarget(figmaFileKey ?? "");
    if (problem) return { data: null, error: problem };
  }

  const patch: Record<string, unknown> = { verification_type: verificationType };
  if (input.title !== undefined) {
    const title = input.title.trim();
    if (title.length < 3) {
      return { data: null, error: "Title must be at least 3 characters." };
    }
    patch.title = title;
  }
  if (input.amount !== undefined) {
    if (!Number.isFinite(input.amount) || input.amount <= 0) {
      return { data: null, error: "Amount must be greater than 0." };
    }
    patch.amount = input.amount;
  }
  if (verificationType === "github_pr") {
    patch.github_repo_owner = githubRepoOwner;
    patch.github_repo_name = githubRepoName;
    patch.github_pr_number = githubPrNumber;
    patch.figma_file_key = null;
  } else if (verificationType === "figma_approval") {
    patch.figma_file_key = figmaFileKey;
    patch.github_repo_owner = null;
    patch.github_repo_name = null;
    patch.github_pr_number = null;
  } else {
    patch.github_repo_owner = null;
    patch.github_repo_name = null;
    patch.github_pr_number = null;
    patch.figma_file_key = null;
  }

  const { data, error } = await supabase
    .from("milestones")
    .update(patch)
    .eq("id", milestoneId)
    .eq("status", "pending_deposit")
    .select()
    .maybeSingle();

  if (error) return { data: null, error: error.message };
  if (!data) {
    return {
      data: null,
      error: "Milestone was funded while editing — refresh; its terms are now locked.",
    };
  }

  if (
    verificationType === "github_pr" &&
    githubRepoOwner &&
    githubRepoName
  ) {
    const installationId = await resolveGitHubInstallationId(
      user.id,
      githubRepoOwner,
      githubRepoName
    );
    if (installationId) {
      await createAdminClient()
        .from("milestones")
        .update({ github_installation_id: installationId })
        .eq("id", milestoneId);
    } else {
      await createAdminClient()
        .from("milestones")
        .update({ github_installation_id: null })
        .eq("id", milestoneId);
    }
  } else if (verificationType !== "github_pr") {
    await createAdminClient()
      .from("milestones")
      .update({ github_installation_id: null })
      .eq("id", milestoneId);
  }

  revalidatePath("/dashboard");
  revalidatePath(`/contract/${data.project_id}`);
  return { data: data as Milestone, error: null };
}

/**
 * Freelancer submits work: funded_in_escrow -> ready_for_review, stamping
 * submitted_at and (re)starting the auto-release window.
 *
 * Only manual_review milestones may be submitted by hand — GitHub PR and
 * Figma milestones flip through their automated checks (checkGithubPr /
 * /api/verify/figma), and the DB guard rejects anything else, so work can
 * never be certified past the verification the client funded.
 */
export async function submitMilestoneForReview(
  milestoneId: string
): Promise<ActionResult<Milestone>> {
  if (!isSupabaseConfigured()) {
    return { data: null, error: NOT_CONFIGURED_ERROR };
  }

  const { supabase, user } = await requireUser();
  if (!user) return { data: null, error: "Not authenticated. Sign in first." };

  const { data: existing, error: loadError } = await supabase
    .from("milestones")
    .select("id, status, verification_type")
    .eq("id", milestoneId)
    .maybeSingle();
  if (loadError) return { data: null, error: loadError.message };
  if (!existing) {
    return { data: null, error: "Milestone not found or access denied." };
  }
  if (existing.verification_type !== "manual_review") {
    return {
      data: null,
      error:
        "This milestone verifies automatically — it submits for review when the pull request merges or the Figma check passes.",
    };
  }

  const autoReleaseDeadline = new Date(
    Date.now() + 7 * 24 * 60 * 60 * 1000
  ).toISOString();

  const { data, error } = await supabase
    .from("milestones")
    .update({
      status: "ready_for_review",
      submitted_at: new Date().toISOString(),
      auto_release_deadline: autoReleaseDeadline,
    })
    .eq("id", milestoneId)
    .in("status", ["funded_in_escrow"])
    .select()
    .maybeSingle();

  if (error) return { data: null, error: error.message };
  if (!data) {
    return {
      data: null,
      error: "Milestone not found, not funded in escrow, or access denied.",
    };
  }

  revalidatePath("/dashboard");
  return { data: data as Milestone, error: null };
}

/**
 * Client approves work: ready_for_review -> released, executing the Razorpay
 * Route transfer to the freelancer's UPI.
 *
 * With payout env (service role + Razorpay keys) the shared executor runs:
 * transfer first (unique_tag-idempotent), then status-guarded release — a
 * failed payout leaves the milestone in review for the cron to retry.
 * Without that env (local dev), falls back to the plain RLS release so the
 * escrow state machine still works end-to-end minus the money movement.
 *
 * Caller check: only the project's client may release. The payout executor
 * uses the service role, which bypasses RLS, so the membership test must
 * happen here first — otherwise any signed-in user who learns a milestone
 * id could move escrow money.
 */
export async function releaseMilestone(
  milestoneId: string
): Promise<ActionResult<Milestone>> {
  if (!isSupabaseConfigured()) {
    return { data: null, error: NOT_CONFIGURED_ERROR };
  }

  const { supabase, user } = await requireUser();
  if (!user) return { data: null, error: "Not authenticated. Sign in first." };

  // RLS hides milestones the caller cannot see, so a missing row means
  // "not found or not yours" — never reveal which.
  const { data: milestone, error: loadError } = await supabase
    .from("milestones")
    .select("id, project_id")
    .eq("id", milestoneId)
    .maybeSingle();
  if (loadError) return { data: null, error: loadError.message };
  if (!milestone) {
    return { data: null, error: "Milestone not found or access denied." };
  }

  const { data: project, error: projectError } = await supabase
    .from("projects")
    .select("client_id")
    .eq("id", milestone.project_id)
    .maybeSingle();
  if (projectError) return { data: null, error: projectError.message };
  if (!project) {
    return { data: null, error: "Project not found or access denied." };
  }

  if (project.client_id !== user.id) {
    return {
      data: null,
      error:
        "Only the client on this project can release funds. Freelancers cannot release their own milestones.",
    };
  }

  if (!isServiceRoleConfigured()) {
    return { data: null, error: SERVICE_ROLE_NOT_CONFIGURED_ERROR };
  }
  if (!isRazorpayConfigured()) {
    return { data: null, error: RAZORPAY_NOT_CONFIGURED_ERROR };
  }

  const result = await releaseAndPayout(milestoneId);
  if (!result.ok) return { data: null, error: result.error ?? "Payout failed." };

  revalidatePath("/dashboard");
  return {
    data: { id: milestoneId, status: result.status } as Milestone,
    error: null,
  };
}

/**
 * Manual "Check PR" — fixes the silent webhook dead-end.
 *
 * When no GitHub webhook is configured (or a delivery was missed), a merged
 * PR would leave the milestone funded forever. Any project member can ask the
 * server to check the PR's real state via the GitHub REST API; if it is
 * merged, the milestone performs the same transition the webhook would have
 * (funded_in_escrow → ready_for_review + 7-day timer), written with the
 * service role because the DB guard reserves verified-work flips for trusted
 * server paths. RLS scopes the read; the write is status-guarded, so a
 * webhook race or double click can never double-apply.
 */
export interface GithubCheckResult {
  merged: boolean;
  state: string;
  title: string;
  url: string;
  prNumber: number;
  /** Present when the merge was just detected and the timer started. */
  autoReleaseDeadline?: string;
}

export async function checkGithubPr(
  milestoneId: string
): Promise<ActionResult<GithubCheckResult>> {
  if (!isSupabaseConfigured()) {
    return { data: null, error: NOT_CONFIGURED_ERROR };
  }

  const { supabase, user } = await requireUser();
  if (!user) return { data: null, error: "Not authenticated. Sign in first." };

  const { data: milestone, error: loadError } = await supabase
    .from("milestones")
    .select(
      "id, project_id, status, verification_type, github_repo_owner, github_repo_name, github_pr_number, github_installation_id"
    )
    .eq("id", milestoneId)
    .maybeSingle();
  if (loadError) return { data: null, error: loadError.message };
  if (!milestone) {
    return { data: null, error: "Milestone not found or access denied." };
  }
  if (
    milestone.verification_type !== "github_pr" ||
    !milestone.github_repo_owner ||
    !milestone.github_repo_name ||
    !milestone.github_pr_number
  ) {
    return {
      data: null,
      error: "This milestone is not set up for GitHub PR verification.",
    };
  }
  if (milestone.status !== "funded_in_escrow") {
    return {
      data: null,
      error: `Only a funded milestone can be checked (this one is "${milestone.status}").`,
    };
  }

  let meta;
  try {
    meta = await fetchPullRequestMeta({
      owner: milestone.github_repo_owner,
      repo: milestone.github_repo_name,
      number: milestone.github_pr_number,
      installationId: milestone.github_installation_id,
    });
  } catch (error) {
    return {
      data: null,
      error:
        error instanceof Error
          ? error.message
          : "GitHub App authentication failed.",
    };
  }
  if (!meta) {
    return {
      data: null,
      error:
        "GitHub could not read this pull request. Check the repository and PR, ensure the GitHub App is installed with Pull requests: read access, or use a token for a private repo without an installation ID.",
    };
  }

  const result: GithubCheckResult = {
    merged: meta.merged,
    state: meta.state,
    title: meta.title,
    url: meta.url,
    prNumber: meta.number,
  };

  if (!meta.merged) {
    return { data: result, error: null };
  }

  // Merged — apply the same transition the webhook performs. Trusted path:
  // the DB guard only lets verified work flip without a member session.
  if (!isServiceRoleConfigured()) {
    return { data: null, error: SERVICE_ROLE_NOT_CONFIGURED_ERROR };
  }
  const admin = createAdminClient();
  const deadline = new Date(Date.now() + GITHUB_REVIEW_WINDOW_MS).toISOString();
  const { data: updated, error: updateError } = await admin
    .from("milestones")
    .update({
      status: "ready_for_review" satisfies MilestoneStatus,
      submitted_at: new Date().toISOString(),
      auto_release_deadline: deadline,
    })
    .eq("id", milestone.id)
    .eq("status", "funded_in_escrow")
    .select("id")
    .maybeSingle();
  if (updateError) return { data: null, error: updateError.message };

  if (updated) {
    result.autoReleaseDeadline = deadline;
    revalidatePath("/dashboard");
    revalidatePath(`/contract/${milestone.project_id}`);
  }

  return { data: result, error: null };
}

/** List milestones for a project the user belongs to (RLS-checked). */
export async function listMilestones(
  projectId: string
): Promise<ActionResult<Milestone[]>> {
  if (!isSupabaseConfigured()) {
    return { data: null, error: NOT_CONFIGURED_ERROR };
  }

  const { supabase, user } = await requireUser();
  if (!user) return { data: null, error: "Not authenticated. Sign in first." };

  const { data, error } = await supabase
    .from("milestones")
    .select("*")
    .eq("project_id", projectId)
    .order("created_at", { ascending: true });

  if (error) return { data: null, error: error.message };
  return { data: data as Milestone[], error: null };
}
