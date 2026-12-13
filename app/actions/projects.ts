"use server";

import { revalidatePath } from "next/cache";

import { createAdminClient } from "@/lib/supabase/admin";
import { fetchGitHubRepositories } from "@/lib/github";
import { createClient } from "@/lib/supabase/server";
import {
  NOT_CONFIGURED_ERROR,
  SERVICE_ROLE_NOT_CONFIGURED_ERROR,
  isServiceRoleConfigured,
  isSupabaseConfigured,
} from "@/lib/supabase/env";
import {
  parseFigmaFileKey,
  parseGithubPrInput,
  validateFigmaTarget,
  validateGithubTarget,
} from "@/lib/verification";
import type {
  ActionResult,
  Project,
  VerificationType,
} from "@/lib/types";

async function requireUser() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return { supabase, user };
}

/** List projects the signed-in user belongs to (freelancer or client). */
export async function listProjects(): Promise<ActionResult<Project[]>> {
  if (!isSupabaseConfigured()) {
    return { data: null, error: NOT_CONFIGURED_ERROR };
  }

  const { supabase, user } = await requireUser();
  if (!user) return { data: null, error: "Not authenticated. Sign in first." };

  // RLS further restricts rows to projects the user belongs to.
  const { data, error } = await supabase
    .from("projects")
    .select("*, milestones(*)")
    .order("created_at", { ascending: false });

  if (error) return { data: null, error: error.message };
  return { data: data as Project[], error: null };
}

/** Fetch a single project (and its milestones) the user belongs to. */
export async function getProject(
  projectId: string
): Promise<ActionResult<Project>> {
  if (!isSupabaseConfigured()) {
    return { data: null, error: NOT_CONFIGURED_ERROR };
  }

  const { supabase, user } = await requireUser();
  if (!user) return { data: null, error: "Not authenticated. Sign in first." };

  const { data, error } = await supabase
    .from("projects")
    .select("*, milestones(*)")
    .eq("id", projectId)
    .maybeSingle();

  if (error) return { data: null, error: error.message };
  if (!data) return { data: null, error: "Project not found or access denied." };
  return { data: data as Project, error: null };
}

/** One milestone in the contract generator's payload. */
export interface ContractMilestoneInput {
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

export interface GenerateContractInput {
  title: string;
  description?: string;
  clientEmail?: string;
  freelancerEmail?: string;
  totalAmount: number;
  milestones: ContractMilestoneInput[];
}

const VERIFICATION_TYPES: VerificationType[] = [
  "github_pr",
  "figma_approval",
  "manual_review",
];
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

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
      // Try the next installation. Public repositories can still verify without
      // an installation, and a stale installation should not block creation.
    }
  }
  return null;
}

/**
 * Project/Contract Generator — creates the project AND its milestones in one
 * round trip from /projects/new, returning the id used by the shared client
 * link (/contract/[projectId]).
 *
 * Validation mirrors (and pre-empts) the DB triggers: milestone amounts must
 * each be > 0 and must not sum past the project total; titles are 3–200 chars.
 * On a partial failure the freshly created draft is rolled back (RLS lets the
 * owner delete their own drafts), so no half-built contract is ever left behind.
 */
export async function generateContract(
  input: GenerateContractInput
): Promise<ActionResult<Project>> {
  if (!isSupabaseConfigured()) {
    return { data: null, error: NOT_CONFIGURED_ERROR };
  }
  if (!input || typeof input !== "object") {
    return { data: null, error: "Project details are required." };
  }

  const { supabase, user } = await requireUser();
  if (!user) return { data: null, error: "Not authenticated. Sign in first." };

  const { data: profile, error: profileError } = await supabase
    .from("users")
    .select("role")
    .eq("id", user.id)
    .maybeSingle();
  if (profileError) return { data: null, error: profileError.message };

  const role =
    profile?.role === "client" || profile?.role === "freelancer"
      ? profile.role
      : user.user_metadata?.role === "client" || user.user_metadata?.role === "freelancer"
        ? user.user_metadata.role
        : null;
  if (!role) return { data: null, error: "Your account role is not set. Contact support for help." };

  const title = typeof input.title === "string" ? input.title.trim() : "";
  if (title.length < 3 || title.length > 200) {
    return { data: null, error: "Title must be 3–200 characters." };
  }
  if (!Number.isFinite(input.totalAmount) || input.totalAmount <= 0) {
    return { data: null, error: "Total amount must be greater than 0." };
  }
  if (!Array.isArray(input.milestones) || input.milestones.length === 0) {
    return { data: null, error: "Add at least one milestone." };
  }
  const description =
    typeof input.description === "string" ? input.description.trim() : "";
  const clientEmail =
    typeof input.clientEmail === "string"
      ? input.clientEmail.trim().toLowerCase()
      : "";
  const freelancerEmail =
    typeof input.freelancerEmail === "string"
      ? input.freelancerEmail.trim().toLowerCase()
      : "";

  if (role === "client") {
    if (!isServiceRoleConfigured()) {
      return { data: null, error: SERVICE_ROLE_NOT_CONFIGURED_ERROR };
    }
    if (!EMAIL_RE.test(freelancerEmail)) {
      return { data: null, error: "Enter the registered freelancer's email address." };
    }
  } else if (clientEmail && !EMAIL_RE.test(clientEmail)) {
    return { data: null, error: "Enter a valid client email, or leave it blank." };
  }

  const milestones = input.milestones.map((m) => ({
    ...m,
    title: typeof m.title === "string" ? m.title.trim() : "",
    amount: Number(m.amount),
    verificationType: VERIFICATION_TYPES.includes(m.verificationType)
      ? m.verificationType
      : ("manual_review" as VerificationType),
  }));

  for (const m of milestones) {
    if (m.title.length < 3 || m.title.length > 200) {
      return {
        data: null,
        error: `Every milestone title must be 3–200 characters ("${m.title || "untitled"}" is not).`,
      };
    }
    if (!Number.isFinite(m.amount) || m.amount <= 0) {
      return {
        data: null,
        error: `Milestone "${m.title}" needs an amount greater than 0.`,
      };
    }

    // A github_pr milestone with empty/incomplete targets can never verify —
    // the webhook matches on owner + repo + PR number. Reject early with a
    // clear message instead of creating a contract that silently never pays.
    if (m.verificationType === "github_pr") {
      const parsed = parseGithubPrInput(m.githubRepoOwner ?? "");
      // A pasted PR URL in the owner field fills in the rest.
      if (parsed?.number) {
        m.githubRepoOwner = parsed.owner;
        m.githubRepoName = parsed.repo ?? m.githubRepoName;
        m.githubPrNumber = parsed.number;
      }
      const problem = validateGithubTarget({
        owner: m.githubRepoOwner ?? "",
        repo: m.githubRepoName ?? "",
        prNumber: m.githubPrNumber,
      });
      if (problem) return { data: null, error: `Milestone "${m.title}": ${problem}` };
    }

    if (m.verificationType === "figma_approval") {
      // Accept a pasted Figma URL and store just the key.
      const key = parseFigmaFileKey(m.figmaFileKey ?? "") ?? (m.figmaFileKey ?? "").trim();
      m.figmaFileKey = key || undefined;
      const problem = validateFigmaTarget(key);
      if (problem) return { data: null, error: `Milestone "${m.title}": ${problem}` };
    }
  }

  const sum = milestones.reduce((acc, m) => acc + m.amount, 0);
  if (sum > input.totalAmount + 1e-9) {
    return {
      data: null,
      error: `Milestones add up to ₹${sum.toFixed(2)}, which exceeds the total budget of ₹${input.totalAmount.toFixed(2)}.`,
    };
  }

  let writer = supabase;
  let clientId: string | null = null;
  let freelancerId = user.id;
  let invitedClientEmail: string | null = clientEmail || null;

  if (role === "client") {
    const admin = createAdminClient();
    const { data: freelancer, error: freelancerError } = await admin
      .from("users")
      .select("id, role")
      .eq("email", freelancerEmail)
      .maybeSingle();
    if (freelancerError) return { data: null, error: freelancerError.message };
    if (!freelancer || freelancer.role !== "freelancer") {
      return {
        data: null,
        error: "No registered freelancer account was found for that email.",
      };
    }
    if (freelancer.id === user.id) {
      return { data: null, error: "You cannot assign a project to yourself." };
    }
    writer = admin;
    clientId = user.id;
    freelancerId = freelancer.id;
    invitedClientEmail = null;
  }

  // Create the contract (draft until its first milestone is funded).
  const { data: project, error: projectError } = await writer
    .from("projects")
    .insert({
      title,
      description: description || null,
      client_id: clientId,
      client_email: invitedClientEmail,
      total_amount: input.totalAmount,
      freelancer_id: freelancerId,
      status: "draft",
    })
    .select()
    .single();

  if (projectError) return { data: null, error: projectError.message };

  // A multi-row insert keeps the milestone set together; remove the new draft
  // if the database rejects any part of it.
  const autoReleaseDeadline = new Date(
    Date.now() + 7 * 24 * 60 * 60 * 1000
  ).toISOString();
  const { data: createdMilestones, error: milestoneError } = await writer
    .from("milestones")
    .insert(
      milestones.map((m) => ({
        project_id: project.id,
        title: m.title,
        amount: m.amount,
        verification_type: m.verificationType,
        github_repo_owner: m.githubRepoOwner || null,
        github_repo_name: m.githubRepoName || null,
        github_pr_number: m.githubPrNumber || null,
        figma_file_key: m.figmaFileKey || null,
        auto_release_deadline: autoReleaseDeadline,
      }))
    )
    .select("id, verification_type, github_repo_owner, github_repo_name");

  if (milestoneError) {
    const { error: rollbackError } = await writer
      .from("projects")
      .delete()
      .eq("id", project.id);
    const rollbackMessage = rollbackError
      ? ` The incomplete project could not be removed: ${rollbackError.message}`
      : "";
    return {
      data: null,
      error: `Could not save the project milestones: ${milestoneError.message}.${rollbackMessage}`,
    };
  }

  // The selected repo is only presentation/user intent. Verify it against
  // installations mapped to the signed-in creator, then let the trusted
  // service-role path attach the installation ID. Milestone writes by a user
  // session intentionally never include this server-managed column.
  const admin = createAdminClient();
  for (const milestone of createdMilestones ?? []) {
    if (
      milestone.verification_type !== "github_pr" ||
      !milestone.github_repo_owner ||
      !milestone.github_repo_name
    ) {
      continue;
    }
    const installationId = await resolveGitHubInstallationId(
      user.id,
      milestone.github_repo_owner,
      milestone.github_repo_name
    );
    if (installationId) {
      await admin
        .from("milestones")
        .update({ github_installation_id: installationId })
        .eq("id", milestone.id);
    }
  }

  revalidatePath("/dashboard/client");
  revalidatePath("/dashboard/freelancer");
  revalidatePath(`/contract/${project.id}`);
  return { data: project as Project, error: null };
}

/**
 * Client accepts an invite: attaches their user id to the project when the
 * project's client_email matches their auth email (RLS-checked).
 */
export async function acceptProjectInvite(
  projectId: string
): Promise<ActionResult<Project>> {
  if (!isSupabaseConfigured()) {
    return { data: null, error: NOT_CONFIGURED_ERROR };
  }

  const { supabase, user } = await requireUser();
  if (!user) return { data: null, error: "Not authenticated. Sign in first." };

  const { data: profile, error: profileError } = await supabase
    .from("users")
    .select("role")
    .eq("id", user.id)
    .maybeSingle();
  if (profileError) return { data: null, error: profileError.message };
  if (profile?.role !== "client") {
    return { data: null, error: "Only client accounts can accept project invitations." };
  }

  const { data, error } = await supabase
    .from("projects")
    .update({ client_id: user.id, status: "active" })
    .eq("id", projectId)
    .eq("client_email", user.email ?? "")
    .is("client_id", null)
    .select()
    .maybeSingle();

  if (error) return { data: null, error: error.message };
  if (!data) {
    return {
      data: null,
      error: "Invite not found, already accepted, or email mismatch.",
    };
  }

  revalidatePath("/dashboard");
  revalidatePath("/dashboard/client");
  revalidatePath("/dashboard/freelancer");
  return { data: data as Project, error: null };
}
