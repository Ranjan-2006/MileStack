import { randomBytes, randomUUID } from "node:crypto";

import type {
  AiSummary,
  Criteria,
  Dispute,
  DisputeMessage,
  EvidenceSnapshot,
  Milestone,
  NewProjectInput,
  Persona,
  Project,
  ProjectDetail,
  Role,
} from "@/lib/spec/types";

/**
 * Demo data store.
 *
 * The hackathon build runs without Supabase or Stripe credentials, so this
 * module is the source of truth for the escrow flow. It keeps state in one
 * process-wide object and applies the same rules the Postgres model enforces:
 * every transition is status-guarded and repeat calls are idempotent.
 *
 * When the real tables are live (supabase/migrations/00004_spec_model.sql),
 * replace the bodies below with Supabase queries — the exported signatures are
 * what the pages and server actions call.
 */

export class SpecError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.name = "SpecError";
    this.status = status;
  }
}

interface Db {
  projects: Project[];
  milestones: Milestone[];
  disputes: Dispute[];
  messages: DisputeMessage[];
}

const CLIENTS = {
  priya: {
    id: "user_priya",
    name: "Priya Nair",
    email: "priya@northwind.studio",
    role: "client" as Role,
  },
  arjun: {
    id: "user_arjun",
    name: "Arjun Rao",
    email: "arjun@rao.dev",
    role: "freelancer" as Role,
  },
};

export function getClientPersona(): Persona {
  return CLIENTS.priya;
}

export function getFreelancerPersona(): Persona {
  return CLIENTS.arjun;
}

const GLOBAL_KEY = "__milestackSpecDb";

function hoursFromNow(hours: number) {
  return new Date(Date.now() + hours * 60 * 60 * 1000).toISOString();
}

function daysFromNow(days: number) {
  return hoursFromNow(days * 24);
}

function seed(): Db {
  const projects: Project[] = [
    {
      id: "proj_nova",
      clientId: CLIENTS.priya.id,
      freelancerId: CLIENTS.arjun.id,
      title: "Nova marketing site",
      description:
        "A three-page marketing site in Next.js with a Figma design system. Each milestone is released when its automated check passes.",
      githubRepo: "arjunrao/nova-site",
      figmaFileKey: "N0V4designSystemKey",
      totalAmountCents: 450_000,
      status: "DRAFT",
      createdAt: daysFromNow(-2),
    },
    {
      id: "proj_atlas",
      clientId: CLIENTS.priya.id,
      freelancerId: CLIENTS.arjun.id,
      title: "Atlas dashboard rebuild",
      description:
        "Rebuild the analytics dashboard: design audit, app shell, billing settings and analytics widgets.",
      githubRepo: "arjunrao/atlas-app",
      figmaFileKey: "ATL4sDashboardKey",
      totalAmountCents: 780_000,
      status: "DISPUTED",
      createdAt: daysFromNow(-12),
    },
  ];

  const milestones: Milestone[] = [
    // Nova — DRAFT project, nothing funded yet.
    {
      id: "ms_nova_1",
      projectId: "proj_nova",
      title: "Home page build",
      orderIndex: 1,
      amountCents: 150_000,
      deadline: daysFromNow(14),
      reviewWindowHours: 72,
      criteria: {
        provider: "github",
        rule: "pr_merged",
        params: { branch: "main", ciRequired: true },
      },
      status: "DRAFT",
      submittedAt: null,
      autoReleaseAt: null,
      evidenceSnapshot: null,
      stripeTransferId: null,
      resolutionFreelancerPct: null,
    },
    {
      id: "ms_nova_2",
      projectId: "proj_nova",
      title: "Design system page",
      orderIndex: 2,
      amountCents: 180_000,
      deadline: daysFromNow(21),
      reviewWindowHours: 72,
      criteria: {
        provider: "figma",
        rule: "page_exists_with_version",
        params: { figmaPageName: "Design System", minFrames: 12 },
      },
      status: "DRAFT",
      submittedAt: null,
      autoReleaseAt: null,
      evidenceSnapshot: null,
      stripeTransferId: null,
      resolutionFreelancerPct: null,
    },
    {
      id: "ms_nova_3",
      projectId: "proj_nova",
      title: "Launch release",
      orderIndex: 3,
      amountCents: 120_000,
      deadline: daysFromNow(28),
      reviewWindowHours: 48,
      criteria: {
        provider: "github",
        rule: "release_published",
        params: { titleTag: "v1.0.0" },
      },
      status: "DRAFT",
      submittedAt: null,
      autoReleaseAt: null,
      evidenceSnapshot: null,
      stripeTransferId: null,
      resolutionFreelancerPct: null,
    },

    // Atlas — funded, mid-flight.
    {
      id: "ms_atlas_1",
      projectId: "proj_atlas",
      title: "Design system audit",
      orderIndex: 1,
      amountCents: 120_000,
      deadline: daysFromNow(-9),
      reviewWindowHours: 72,
      criteria: {
        provider: "figma",
        rule: "page_exists_with_version",
        params: { figmaPageName: "Audit", minFrames: 8 },
      },
      status: "RELEASED",
      submittedAt: daysFromNow(-11),
      autoReleaseAt: null,
      evidenceSnapshot: {
        provider: "figma",
        url: "https://www.figma.com/file/ATL4sDashboardKey",
        capturedAt: daysFromNow(-11),
        figmaFrames: [
          { name: "Audit / Overview", nodeId: "12:340" },
          { name: "Audit / Components", nodeId: "12:410" },
          { name: "Audit / Tokens", nodeId: "12:455" },
        ],
      },
      stripeTransferId: "tr_demo_atlas_1",
      resolutionFreelancerPct: 100,
    },
    {
      id: "ms_atlas_2",
      projectId: "proj_atlas",
      title: "Dashboard shell & auth",
      orderIndex: 2,
      amountCents: 260_000,
      deadline: daysFromNow(-2),
      reviewWindowHours: 72,
      criteria: {
        provider: "github",
        rule: "pr_merged",
        params: { branch: "main", ciRequired: true },
      },
      status: "EVIDENCE_SUBMITTED",
      submittedAt: hoursFromNow(-12),
      autoReleaseAt: hoursFromNow(60),
      evidenceSnapshot: {
        provider: "github",
        url: "https://github.com/arjunrao/atlas-app/pull/142",
        capturedAt: hoursFromNow(-12),
        commitSha: "9f3c1ab",
        ciStatus: "passing",
        note: "Pull request #142 merged into main. 18 checks passed.",
      },
      stripeTransferId: null,
      resolutionFreelancerPct: null,
    },
    {
      id: "ms_atlas_3",
      projectId: "proj_atlas",
      title: "Billing settings page",
      orderIndex: 3,
      amountCents: 200_000,
      deadline: daysFromNow(3),
      reviewWindowHours: 72,
      criteria: {
        provider: "github",
        rule: "pr_merged",
        params: { branch: "main", ciRequired: false },
      },
      status: "DISPUTED",
      submittedAt: daysFromNow(-3),
      autoReleaseAt: null,
      evidenceSnapshot: {
        provider: "github",
        url: "https://github.com/arjunrao/atlas-app/pull/151",
        capturedAt: daysFromNow(-3),
        commitSha: "c41de77",
        ciStatus: "failing",
        note: "Pull request #151 merged into main. 2 checks failed.",
      },
      stripeTransferId: null,
      resolutionFreelancerPct: null,
    },
    {
      id: "ms_atlas_4",
      projectId: "proj_atlas",
      title: "Analytics widgets",
      orderIndex: 4,
      amountCents: 200_000,
      deadline: daysFromNow(10),
      reviewWindowHours: 72,
      criteria: {
        provider: "figma",
        rule: "page_exists_with_version",
        params: { figmaPageName: "Analytics", minFrames: 6 },
      },
      status: "CHANGES_REQUESTED",
      submittedAt: daysFromNow(-5),
      autoReleaseAt: null,
      evidenceSnapshot: {
        provider: "figma",
        url: "https://www.figma.com/file/ATL4sDashboardKey",
        capturedAt: daysFromNow(-5),
        figmaFrames: [
          { name: "Analytics / Revenue", nodeId: "40:112" },
          { name: "Analytics / Cohorts", nodeId: "40:190" },
        ],
      },
      stripeTransferId: null,
      resolutionFreelancerPct: null,
    },
  ];

  const dispute: Dispute = {
    id: "dsp_atlas_3",
    milestoneId: "ms_atlas_3",
    raisedBy: CLIENTS.priya.id,
    reason:
      "The invoice download button is missing and two CI checks failed, so the billing page is not usable yet.",
    proposedFreelancerPct: 40,
    aiSummary: null,
    status: "OPEN",
    finalFreelancerPct: null,
    createdAt: daysFromNow(-2),
  };

  const messages: DisputeMessage[] = [
    {
      id: "msg_1",
      disputeId: dispute.id,
      senderId: CLIENTS.priya.id,
      message:
        "The billing page loads, but the invoice download button is missing. Two CI checks failed on the merge.",
      attachmentUrl: null,
      createdAt: daysFromNow(-2),
    },
    {
      id: "msg_2",
      disputeId: dispute.id,
      senderId: CLIENTS.arjun.id,
      message:
        "The page and API wiring are complete in PR #151. The failing checks are the old snapshot tests, not the billing code.",
      attachmentUrl: "https://github.com/arjunrao/atlas-app/pull/151",
      createdAt: daysFromNow(-1),
    },
    {
      id: "msg_3",
      disputeId: dispute.id,
      senderId: CLIENTS.priya.id,
      message:
        "The snapshot failures hide a real layout regression. I cannot accept the page until the download flow works.",
      attachmentUrl: null,
      createdAt: hoursFromNow(-20),
    },
  ];

  return { projects, milestones, disputes: [dispute], messages };
}

function db(): Db {
  const holder = globalThis as typeof globalThis & {
    [GLOBAL_KEY]?: Db;
  };
  if (!holder[GLOBAL_KEY]) holder[GLOBAL_KEY] = seed();
  return holder[GLOBAL_KEY];
}

/* ------------------------------------------------------------------ */
/* Reads                                                               */
/* ------------------------------------------------------------------ */

export function getProjectDetail(projectId: string): ProjectDetail | null {
  const state = db();
  const project = state.projects.find((p) => p.id === projectId);
  if (!project) return null;

  const milestones = state.milestones
    .filter((m) => m.projectId === projectId)
    .sort((a, b) => a.orderIndex - b.orderIndex);

  const disputes: Record<string, Dispute> = {};
  for (const dispute of state.disputes) {
    if (milestones.some((m) => m.id === dispute.milestoneId)) {
      disputes[dispute.milestoneId] = { ...dispute };
    }
  }

  return {
    project: { ...project },
    client: CLIENTS.priya,
    freelancer: CLIENTS.arjun,
    milestones: milestones.map((m) => ({ ...m })),
    disputes,
  };
}

export function getDemoProjectIds(): string[] {
  return db().projects.map((p) => p.id);
}

/** Project that owns a milestone, or null when the id is unknown. */
export function projectIdOfMilestone(milestoneId: string): string | null {
  return db().milestones.find((m) => m.id === milestoneId)?.projectId ?? null;
}

export function getDisputeThread(milestoneId: string) {
  const state = db();
  const dispute = state.disputes.find((d) => d.milestoneId === milestoneId);
  if (!dispute) return null;
  return {
    dispute: { ...dispute },
    messages: state.messages
      .filter((m) => m.disputeId === dispute.id)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
      .map((m) => ({ ...m })),
  };
}

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

function projectOf(milestone: Milestone): Project {
  const project = db().projects.find((p) => p.id === milestone.projectId);
  if (!project) throw new SpecError("Project not found.", 404);
  return project;
}

function milestoneOf(milestoneId: string): Milestone {
  const milestone = db().milestones.find((m) => m.id === milestoneId);
  if (!milestone) throw new SpecError("Milestone not found.", 404);
  return milestone;
}

function requireMember(persona: Persona, project: Project) {
  if (persona.id !== project.clientId && persona.id !== project.freelancerId) {
    throw new SpecError("You are not a member of this project.", 403);
  }
}

function requireClient(persona: Persona, project: Project) {
  requireMember(persona, project);
  if (persona.role !== "client" || persona.id !== project.clientId) {
    throw new SpecError("Only the client can do that.", 403);
  }
}

const RELEASED_STATUSES = new Set(["RELEASED", "RESOLVED_SPLIT"]);

function refreshProjectStatus(project: Project, exceptDisputed = false) {
  const milestones = db().milestones.filter((m) => m.projectId === project.id);
  if (milestones.length > 0 && milestones.every((m) => RELEASED_STATUSES.has(m.status))) {
    project.status = "COMPLETED";
    return;
  }
  if (project.status === "DISPUTED" && exceptDisputed) {
    project.status = milestones.some((m) => m.status === "DISPUTED") ? "DISPUTED" : "FUNDED";
  }
}

function markReleased(milestone: Milestone, pct = 100) {
  milestone.status = "RELEASED";
  milestone.autoReleaseAt = null;
  milestone.resolutionFreelancerPct = pct;
  milestone.stripeTransferId = `tr_demo_${randomBytes(6).toString("hex")}`;
  refreshProjectStatus(projectOf(milestone));
}

/* ------------------------------------------------------------------ */
/* Commands                                                            */
/* ------------------------------------------------------------------ */

export function resetDemoData() {
  const holder = globalThis as typeof globalThis & { [GLOBAL_KEY]?: Db };
  holder[GLOBAL_KEY] = seed();
}

export function createProject(input: NewProjectInput, client: Persona): Project {
  const totalCents = input.milestones.reduce(
    (sum, m) => sum + Math.round(m.amountUsd * 100),
    0
  );

  const project: Project = {
    id: `proj_${randomBytes(5).toString("hex")}`,
    clientId: client.id,
    freelancerId: CLIENTS.arjun.id,
    title: input.title,
    description: input.description,
    githubRepo: input.githubRepo,
    figmaFileKey: input.figmaFileKey,
    totalAmountCents: totalCents,
    status: "DRAFT",
    createdAt: new Date().toISOString(),
  };

  const milestones: Milestone[] = input.milestones.map((m, index) => ({
    id: `ms_${randomBytes(6).toString("hex")}`,
    projectId: project.id,
    title: m.title,
    orderIndex: index + 1,
    amountCents: Math.round(m.amountUsd * 100),
    deadline: hoursFromNow(m.reviewWindowHours * 3),
    reviewWindowHours: m.reviewWindowHours,
    criteria: m.criteria,
    status: "DRAFT",
    submittedAt: null,
    autoReleaseAt: null,
    evidenceSnapshot: null,
    stripeTransferId: null,
    resolutionFreelancerPct: null,
  }));

  db().projects.push(project);
  db().milestones.push(...milestones);
  return { ...project };
}

/**
 * Demo equivalent of a Stripe Checkout success. Idempotent: funding a funded
 * project returns its current state instead of erroring.
 */
export function fundProject(projectId: string, actor: Persona): Project {
  const project = db().projects.find((p) => p.id === projectId);
  if (!project) throw new SpecError("Project not found.", 404);
  requireClient(actor, project);

  if (project.status === "FUNDED" || project.status === "DISPUTED" || project.status === "COMPLETED") {
    return { ...project };
  }

  project.status = "FUNDED";
  for (const milestone of db().milestones) {
    if (milestone.projectId === project.id && milestone.status === "DRAFT") {
      milestone.status = "FUNDED";
    }
  }
  return { ...project };
}

const SUBMITTABLE = new Set(["FUNDED", "CHANGES_REQUESTED"]);

/**
 * Re-runs the machine check for a milestone. Deterministic demo verification:
 * the evidence it produces matches the milestone's own criteria, and the
 * review window starts from now.
 */
export function syncVerification(milestoneId: string, actor: Persona): Milestone {
  const milestone = milestoneOf(milestoneId);
  const project = projectOf(milestone);
  requireMember(actor, project);

  if (milestone.status === "EVIDENCE_SUBMITTED") return { ...milestone };
  if (!SUBMITTABLE.has(milestone.status)) {
    throw new SpecError(
      `Milestone is ${milestone.status}. Only funded or changes-requested work can be verified.`
    );
  }

  milestone.evidenceSnapshot = buildEvidence(milestone, project);
  milestone.status = "EVIDENCE_SUBMITTED";
  milestone.submittedAt = new Date().toISOString();
  milestone.autoReleaseAt = hoursFromNow(milestone.reviewWindowHours);
  return { ...milestone };
}

function buildEvidence(milestone: Milestone, project: Project): EvidenceSnapshot {
  const capturedAt = new Date().toISOString();
  const criteria: Criteria = milestone.criteria;

  if (criteria.provider === "figma") {
    const frames = Math.max(2, criteria.params.minFrames ?? 4);
    return {
      provider: "figma",
      url: `https://www.figma.com/file/${project.figmaFileKey}`,
      capturedAt,
      figmaFrames: Array.from({ length: frames }, (_, i) => ({
        name: `${criteria.params.figmaPageName ?? "Page"} / Frame ${i + 1}`,
        nodeId: `${milestone.orderIndex}${i}:${100 + i * 10}`,
      })),
      note: `Figma page "${criteria.params.figmaPageName ?? "Page"}" exists with ${frames} frames.`,
    };
  }

  if (criteria.rule === "release_published") {
    return {
      provider: "github",
      url: `https://github.com/${project.githubRepo}/releases/tag/${criteria.params.titleTag ?? "v1.0.0"}`,
      capturedAt,
      commitSha: randomBytes(4).toString("hex"),
      note: `Release ${criteria.params.titleTag ?? "v1.0.0"} published.`,
    };
  }

  return {
    provider: "github",
    url: `https://github.com/${project.githubRepo}/pull/${140 + milestone.orderIndex}`,
    capturedAt,
    commitSha: randomBytes(4).toString("hex"),
    ciStatus: criteria.params.ciRequired ? "passing" : "none",
    note: `Pull request merged into ${criteria.params.branch ?? "main"}.`,
  };
}

/** Client approval. Only evidence-submitted work can release funds. */
export function approveAndRelease(milestoneId: string, actor: Persona): Milestone {
  const milestone = milestoneOf(milestoneId);
  const project = projectOf(milestone);
  requireClient(actor, project);

  if (milestone.status === "RELEASED") return { ...milestone };
  if (milestone.status !== "EVIDENCE_SUBMITTED") {
    throw new SpecError("Only submitted evidence can be approved and released.");
  }

  markReleased(milestone);
  return { ...milestone };
}

export function requestChanges(
  milestoneId: string,
  actor: Persona,
  note: string
): Milestone {
  const milestone = milestoneOf(milestoneId);
  const project = projectOf(milestone);
  requireClient(actor, project);

  if (milestone.status === "CHANGES_REQUESTED") return { ...milestone };
  if (milestone.status !== "EVIDENCE_SUBMITTED") {
    throw new SpecError("Changes can only be requested on submitted evidence.");
  }

  milestone.status = "CHANGES_REQUESTED";
  milestone.autoReleaseAt = null;
  if (note.trim()) {
    milestone.evidenceSnapshot = milestone.evidenceSnapshot
      ? { ...milestone.evidenceSnapshot, note: `${milestone.evidenceSnapshot.note ?? ""}\nClient: ${note.trim()}`.trim() }
      : null;
  }
  return { ...milestone };
}

const DISPUTABLE = new Set(["FUNDED", "EVIDENCE_SUBMITTED", "CHANGES_REQUESTED"]);

export function raiseDispute(
  milestoneId: string,
  actor: Persona,
  reason: string
): Dispute {
  const milestone = milestoneOf(milestoneId);
  const project = projectOf(milestone);
  requireMember(actor, project);

  const state = db();
  const existing = state.disputes.find(
    (d) => d.milestoneId === milestoneId && d.status === "OPEN"
  );
  if (existing) return { ...existing };
  if (!DISPUTABLE.has(milestone.status)) {
    throw new SpecError("Only funded work can be disputed.");
  }

  const dispute: Dispute = {
    id: `dsp_${randomBytes(5).toString("hex")}`,
    milestoneId,
    raisedBy: actor.id,
    reason,
    proposedFreelancerPct: 50,
    aiSummary: null,
    status: "OPEN",
    finalFreelancerPct: null,
    createdAt: new Date().toISOString(),
  };

  state.disputes.push(dispute);
  state.messages.push({
    id: `msg_${randomUUID()}`,
    disputeId: dispute.id,
    senderId: actor.id,
    message: reason,
    attachmentUrl: null,
    createdAt: dispute.createdAt,
  });

  milestone.status = "DISPUTED";
  milestone.autoReleaseAt = null;
  project.status = "DISPUTED";
  return { ...dispute };
}

export function addDisputeMessage(
  disputeId: string,
  actor: Persona,
  message: string,
  attachmentUrl?: string
) {
  const state = db();
  const dispute = state.disputes.find((d) => d.id === disputeId);
  if (!dispute) throw new SpecError("Dispute not found.", 404);
  if (dispute.status !== "OPEN") throw new SpecError("This dispute is already resolved.");

  const milestone = milestoneOf(dispute.milestoneId);
  requireMember(actor, projectOf(milestone));

  const row: DisputeMessage = {
    id: `msg_${randomUUID()}`,
    disputeId,
    senderId: actor.id,
    message,
    attachmentUrl: attachmentUrl?.trim() || null,
    createdAt: new Date().toISOString(),
  };
  state.messages.push(row);
  return { ...row };
}

/**
 * AI mediation. Uses Gemini when GEMINI_API_KEY is set; otherwise returns a
 * transparent rule-based suggestion so the demo always has an answer.
 */
export async function suggestSplit(disputeId: string): Promise<AiSummary> {
  const state = db();
  const dispute = state.disputes.find((d) => d.id === disputeId);
  if (!dispute) throw new SpecError("Dispute not found.", 404);

  const milestone = milestoneOf(dispute.milestoneId);
  const project = projectOf(milestone);
  const thread = state.messages
    .filter((m) => m.disputeId === disputeId)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));

  const summary = await runMediator({ dispute, milestone, project, thread });
  dispute.aiSummary = summary;
  dispute.proposedFreelancerPct = summary.recommendedFreelancerPct;
  return { ...summary };
}

async function runMediator(input: {
  dispute: Dispute;
  milestone: Milestone;
  project: Project;
  thread: DisputeMessage[];
}): Promise<AiSummary> {
  const { dispute, milestone, project, thread } = input;
  const apiKey = process.env.GEMINI_API_KEY;

  if (!apiKey) {
    return heuristicSummary(dispute, milestone, thread);
  }

  const prompt = [
    "You are a neutral escrow mediator for a freelancer milestone.",
    `Project: ${project.title}. Milestone: ${milestone.title} (${milestone.amountCents / 100} USD).`,
    `Release rule: ${milestone.criteria.provider} ${milestone.criteria.rule}.`,
    `Evidence: ${milestone.evidenceSnapshot ? JSON.stringify(milestone.evidenceSnapshot) : "none"}.`,
    `Client reason for dispute: ${dispute.reason}`,
    "Thread:",
    ...thread.map(
      (m) => `- ${m.senderId === project.clientId ? "Client" : "Freelancer"}: ${m.message}`
    ),
    'Reply as JSON only: {"summary": string (max 70 words), "recommendedFreelancerPct": number 0-100, "factors": string[] (max 3)}.',
  ].join("\n");

  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${
        process.env.GEMINI_MODEL ?? "gemini-2.5-flash"
      }:generateContent`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
        body: JSON.stringify({
          contents: [{ role: "user", parts: [{ text: prompt }] }],
          generationConfig: { responseMimeType: "application/json", temperature: 0.2 },
        }),
        cache: "no-store",
      }
    );
    if (!res.ok) throw new Error(`Gemini HTTP ${res.status}`);

    const body = await res.json();
    const text: string =
      body?.candidates?.[0]?.content?.parts?.map((p: { text?: string }) => p.text ?? "").join("") ?? "";
    const parsed = JSON.parse(text) as {
      summary?: string;
      recommendedFreelancerPct?: number;
      factors?: string[];
    };

    const pct = clampPct(parsed.recommendedFreelancerPct);
    return {
      summary:
        parsed.summary?.trim() ||
        "Gemini reviewed the thread and evidence but returned no summary text.",
      recommendedFreelancerPct: pct,
      factors: Array.isArray(parsed.factors) ? parsed.factors.slice(0, 3).map(String) : [],
      source: "gemini",
      generatedAt: new Date().toISOString(),
    };
  } catch {
    return heuristicSummary(dispute, milestone, thread);
  }
}

function clampPct(value: unknown) {
  const num = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(num)) return 50;
  return Math.min(100, Math.max(0, Math.round(num)));
}

function heuristicSummary(
  dispute: Dispute,
  milestone: Milestone,
  thread: DisputeMessage[]
): AiSummary {
  const evidence = milestone.evidenceSnapshot;
  const factors: string[] = [];
  let pct = 50;

  if (evidence) {
    pct += 15;
    factors.push("Machine check passed and left an evidence snapshot.");
  } else {
    pct -= 10;
    factors.push("No evidence snapshot on the milestone.");
  }

  if (evidence?.ciStatus === "failing") {
    pct -= 15;
    factors.push("CI reported failing checks on the merged work.");
  }
  if (evidence?.ciStatus === "passing") {
    pct += 5;
    factors.push("CI reported passing checks on the merged work.");
  }
  if (milestone.status === "CHANGES_REQUESTED") {
    pct -= 10;
    factors.push("The client already requested changes once.");
  }

  const freelancerMessages = thread.filter((m) => m.senderId !== dispute.raisedBy).length;
  if (freelancerMessages > 0) pct += 5;

  pct = clampPct(pct);
  const summary =
    `Demo mediator read ${thread.length} messages. The milestone rule is ` +
    `${milestone.criteria.provider} ${milestone.criteria.rule.replace(/_/g, " ")}. ` +
    (evidence
      ? `Evidence was captured at ${new Date(evidence.capturedAt).toLocaleDateString("en-US")}. `
      : "No evidence was captured. ") +
    `A ${pct}% freelancer split keeps the delivered work paid while covering the open issues. ` +
    "Set GEMINI_API_KEY to use Gemini for this summary.";

  return {
    summary,
    recommendedFreelancerPct: pct,
    factors,
    source: "demo",
    generatedAt: new Date().toISOString(),
  };
}

/**
 * Executes the agreed split. Status-guarded: a resolved dispute is frozen, and
 * the milestone only leaves DISPUTED once.
 */
export function acceptSplit(
  disputeId: string,
  freelancerPct: number,
  actor: Persona
): Dispute {
  const state = db();
  const dispute = state.disputes.find((d) => d.id === disputeId);
  if (!dispute) throw new SpecError("Dispute not found.", 404);

  const milestone = milestoneOf(dispute.milestoneId);
  const project = projectOf(milestone);
  requireMember(actor, project);

  if (dispute.status === "RESOLVED_SPLIT") return { ...dispute };
  if (dispute.status !== "OPEN") throw new SpecError("This dispute is already resolved.");
  if (milestone.status !== "DISPUTED") {
    throw new SpecError("The milestone is not in a disputed state.");
  }

  const pct = clampPct(freelancerPct);

  dispute.status = "RESOLVED_SPLIT";
  dispute.finalFreelancerPct = pct;
  dispute.proposedFreelancerPct = pct;

  milestone.status = "RESOLVED_SPLIT";
  milestone.resolutionFreelancerPct = pct;
  milestone.stripeTransferId = `tr_demo_split_${randomBytes(6).toString("hex")}`;
  milestone.autoReleaseAt = null;

  state.messages.push({
    id: `msg_${randomUUID()}`,
    disputeId,
    senderId: actor.id,
    message: `Split accepted: ${pct}% to the freelancer, ${100 - pct}% returned to the client.`,
    attachmentUrl: null,
    createdAt: new Date().toISOString(),
  });

  refreshProjectStatus(project, true);
  return { ...dispute };
}

/** Demo helper: moves the review deadline into the past and releases it. */
export function fastForwardReview(milestoneId: string, actor: Persona): Milestone {
  const milestone = milestoneOf(milestoneId);
  const project = projectOf(milestone);
  requireMember(actor, project);

  if (milestone.status === "RELEASED") return { ...milestone };
  if (milestone.status !== "EVIDENCE_SUBMITTED") {
    throw new SpecError("Only evidence awaiting review has a countdown.");
  }

  milestone.autoReleaseAt = new Date(Date.now() - 1000).toISOString();
  markReleased(milestone);
  return { ...milestone };
}
