"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import { ROLE_COOKIE } from "@/lib/spec/session";
import {
  acceptSplit,
  addDisputeMessage,
  approveAndRelease,
  createProject,
  fastForwardReview,
  fundProject,
  getDisputeThread,
  getProjectDetail,
  projectIdOfMilestone,
  raiseDispute,
  requestChanges,
  resetDemoData as resetStore,
  suggestSplit,
  syncVerification,
  SpecError,
} from "@/lib/spec/store";
import { getCurrentPersona } from "@/lib/spec/session";
import type {
  AiSummary,
  Criteria,
  Dispute,
  DisputeMessage,
  Milestone,
  MilestoneStatus,
  NewProjectInput,
  Persona,
  Provider,
  ProviderRule,
  SpecResult,
} from "@/lib/spec/types";

function fail<T>(error: unknown): SpecResult<T> {
  if (error instanceof SpecError) return { data: null, error: error.message };
  return {
    data: null,
    error: error instanceof Error ? error.message : "Something went wrong.",
  };
}

const RULES: Record<Provider, ProviderRule[]> = {
  github: ["pr_merged", "release_published"],
  figma: ["page_exists_with_version"],
};

function validateCriteria(value: unknown): Criteria {
  const raw = (value ?? {}) as Partial<Criteria>;
  const provider = raw.provider;
  if (provider !== "github" && provider !== "figma") {
    throw new SpecError("Pick a provider for every milestone.");
  }
  const rule = raw.rule;
  if (!rule || !RULES[provider].includes(rule)) {
    throw new SpecError(`"${String(rule)}" is not a ${provider} rule.`);
  }
  const params = raw.params ?? {};
  return {
    provider,
    rule,
    params: {
      branch: params.branch?.trim() || undefined,
      ciRequired: Boolean(params.ciRequired),
      titleTag: params.titleTag?.trim() || undefined,
      figmaPageName: params.figmaPageName?.trim() || undefined,
      minFrames:
        typeof params.minFrames === "number" && params.minFrames > 0
          ? Math.round(params.minFrames)
          : undefined,
    },
  };
}

function validateProject(input: NewProjectInput): NewProjectInput {
  const title = input.title?.trim() ?? "";
  if (title.length < 3) throw new SpecError("Project title needs at least 3 characters.");

  const repo = input.githubRepo?.trim() ?? "";
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) {
    throw new SpecError("GitHub repo must look like owner/repo.");
  }

  if (!Array.isArray(input.milestones) || input.milestones.length === 0) {
    throw new SpecError("Add at least one milestone.");
  }
  if (input.milestones.length > 12) throw new SpecError("Keep it to 12 milestones or fewer.");

  const milestones = input.milestones.map((m, index) => {
    const label = `Milestone ${index + 1}`;
    const milestoneTitle = m.title?.trim() ?? "";
    if (milestoneTitle.length < 3) throw new SpecError(`${label} needs a title.`);

    const amount = Number(m.amountUsd);
    if (!Number.isFinite(amount) || amount <= 0) {
      throw new SpecError(`${label} needs an amount above 0.`);
    }
    if (amount > 1_000_000) throw new SpecError(`${label} amount is too large.`);

    const hours = Number(m.reviewWindowHours);
    if (!Number.isFinite(hours) || hours < 1 || hours > 720) {
      throw new SpecError(`${label} review window must be 1 to 720 hours.`);
    }

    const criteria = validateCriteria(m.criteria);
    if (criteria.rule === "pr_merged" && !criteria.params.branch) {
      throw new SpecError(`${label} needs a target branch.`);
    }
    if (criteria.rule === "page_exists_with_version" && !criteria.params.figmaPageName) {
      throw new SpecError(`${label} needs a Figma page name.`);
    }

    return {
      title: milestoneTitle,
      amountUsd: Math.round(amount * 100) / 100,
      reviewWindowHours: Math.round(hours),
      criteria,
    };
  });

  return {
    title,
    description: input.description?.trim() ?? "",
    githubRepo: repo,
    figmaFileKey: input.figmaFileKey?.trim() ?? "",
    milestones,
  };
}

function revalidateMilestone(milestone: Pick<Milestone, "id"> | null) {
  const projectId = milestone ? projectIdOfMilestone(milestone.id) : null;
  if (projectId) revalidatePath(`/projects/${projectId}`);
}

export async function createProjectAction(
  input: NewProjectInput
): Promise<SpecResult<{ projectId: string }>> {
  try {
    const persona = await getCurrentPersona();
    if (persona.role !== "client") {
      return { data: null, error: "Switch to the client profile to create a project." };
    }
    const project = createProject(validateProject(input), persona);
    return { data: { projectId: project.id }, error: null };
  } catch (error) {
    return fail(error);
  }
}

export async function fundProjectAction(
  projectId: string
): Promise<SpecResult<{ status: string }>> {
  try {
    const persona = await getCurrentPersona();
    const project = fundProject(projectId, persona);
    revalidatePath(`/projects/${projectId}`);
    return { data: { status: project.status }, error: null };
  } catch (error) {
    return fail(error);
  }
}

export async function approveMilestoneAction(
  milestoneId: string
): Promise<SpecResult<{ status: MilestoneStatus }>> {
  try {
    const persona = await getCurrentPersona();
    const milestone = approveAndRelease(milestoneId, persona);
    revalidateMilestone(milestone);
    return { data: { status: milestone.status }, error: null };
  } catch (error) {
    return fail(error);
  }
}

export async function requestChangesAction(
  milestoneId: string,
  note: string
): Promise<SpecResult<{ status: MilestoneStatus }>> {
  try {
    const persona = await getCurrentPersona();
    const milestone = requestChanges(milestoneId, persona, note);
    revalidateMilestone(milestone);
    return { data: { status: milestone.status }, error: null };
  } catch (error) {
    return fail(error);
  }
}

export async function syncVerificationAction(
  milestoneId: string
): Promise<SpecResult<{ status: MilestoneStatus }>> {
  try {
    const persona = await getCurrentPersona();
    const milestone = syncVerification(milestoneId, persona);
    revalidateMilestone(milestone);
    return { data: { status: milestone.status }, error: null };
  } catch (error) {
    return fail(error);
  }
}

export async function fastForwardAction(
  milestoneId: string
): Promise<SpecResult<{ status: MilestoneStatus }>> {
  try {
    const persona = await getCurrentPersona();
    const milestone = fastForwardReview(milestoneId, persona);
    revalidateMilestone(milestone);
    return { data: { status: milestone.status }, error: null };
  } catch (error) {
    return fail(error);
  }
}

export async function raiseDisputeAction(
  milestoneId: string,
  reason: string
): Promise<SpecResult<{ disputeId: string }>> {
  try {
    if (reason.trim().length < 10) {
      return { data: null, error: "Describe the problem in at least 10 characters." };
    }
    const persona = await getCurrentPersona();
    const dispute = raiseDispute(milestoneId, persona, reason.trim());
    revalidateMilestone({ id: milestoneId });
    return { data: { disputeId: dispute.id }, error: null };
  } catch (error) {
    return fail(error);
  }
}

export interface DisputeThreadPayload {
  dispute: Dispute;
  messages: DisputeMessage[];
  people: Record<string, Persona>;
}

export async function loadDisputeAction(
  milestoneId: string
): Promise<{ data: DisputeThreadPayload | null; error: string | null }> {
  try {
    const thread = getDisputeThread(milestoneId);
    if (!thread) return { data: null, error: null };

    const detail = getProjectDetail(
      projectIdOfMilestone(milestoneId) ?? ""
    );
    const people: Record<string, Persona> = {};
    if (detail) {
      people[detail.client.id] = detail.client;
      people[detail.freelancer.id] = detail.freelancer;
    }
    return { data: { ...thread, people }, error: null };
  } catch (error) {
    return fail(error);
  }
}

export async function sendDisputeMessageAction(
  disputeId: string,
  message: string,
  attachmentUrl?: string
): Promise<SpecResult<{ id: string; createdAt: string }>> {
  try {
    if (message.trim().length < 2) {
      return { data: null, error: "Write a message first." };
    }
    const persona = await getCurrentPersona();
    const row = addDisputeMessage(disputeId, persona, message.trim(), attachmentUrl);
    return { data: { id: row.id, createdAt: row.createdAt }, error: null };
  } catch (error) {
    return fail(error);
  }
}

export async function mediatorAction(
  disputeId: string
): Promise<SpecResult<AiSummary>> {
  try {
    const suggestion = await suggestSplit(disputeId);
    return { data: suggestion, error: null };
  } catch (error) {
    return fail(error);
  }
}

export async function acceptSplitAction(
  disputeId: string,
  freelancerPct: number,
  milestoneId: string
): Promise<SpecResult<{ status: string; finalFreelancerPct: number }>> {
  try {
    const persona = await getCurrentPersona();
    const dispute = acceptSplit(disputeId, freelancerPct, persona);
    revalidateMilestone({ id: milestoneId });
    return {
      data: {
        status: dispute.status,
        finalFreelancerPct: dispute.finalFreelancerPct ?? freelancerPct,
      },
      error: null,
    };
  } catch (error) {
    return fail(error);
  }
}

export async function setDemoRoleAction(formData: FormData): Promise<void> {
  const role = formData.get("role") === "freelancer" ? "freelancer" : "client";
  (await cookies()).set(ROLE_COOKIE, role, {
    path: "/",
    sameSite: "lax",
    maxAge: 60 * 60 * 24 * 30,
  });
  revalidatePath("/", "layout");
}

export async function resetDemoDataAction(): Promise<void> {
  resetStore();
  (await cookies()).set(ROLE_COOKIE, "client", {
    path: "/",
    sameSite: "lax",
    maxAge: 60 * 60 * 24 * 30,
  });
  revalidatePath("/", "layout");
  redirect("/projects/proj_atlas");
}
