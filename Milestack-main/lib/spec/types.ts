/**
 * Domain types for the milestone escrow flow.
 * Mirrors the target Postgres model in supabase/migrations/00004_spec_model.sql.
 */

export type Provider = "github" | "figma";

export type ProviderRule =
  | "pr_merged"
  | "release_published"
  | "page_exists_with_version";

export type MilestoneStatus =
  | "DRAFT"
  | "FUNDED"
  | "EVIDENCE_SUBMITTED"
  | "CHANGES_REQUESTED"
  | "RELEASED"
  | "DISPUTED"
  | "RESOLVED_SPLIT";

export type ProjectStatus = "DRAFT" | "FUNDED" | "COMPLETED" | "DISPUTED";

export type DisputeStatus =
  | "OPEN"
  | "RESOLVED_SPLIT"
  | "RESOLVED_FREELANCER"
  | "RESOLVED_CLIENT";

export interface CriteriaParams {
  /** pr_merged */
  branch?: string;
  ciRequired?: boolean;
  /** release_published */
  titleTag?: string;
  /** page_exists_with_version */
  figmaPageName?: string;
  minFrames?: number;
}

export interface Criteria {
  provider: Provider;
  rule: ProviderRule;
  params: CriteriaParams;
}

export interface EvidenceSnapshot {
  provider: Provider;
  url: string;
  capturedAt: string;
  commitSha?: string;
  ciStatus?: "passing" | "failing" | "none";
  figmaFrames?: { name: string; nodeId: string }[];
  note?: string;
}

export interface Milestone {
  id: string;
  projectId: string;
  title: string;
  orderIndex: number;
  amountCents: number;
  deadline: string;
  reviewWindowHours: number;
  criteria: Criteria;
  status: MilestoneStatus;
  submittedAt: string | null;
  autoReleaseAt: string | null;
  evidenceSnapshot: EvidenceSnapshot | null;
  stripeTransferId: string | null;
  /** Set when a dispute resolves as a split. */
  resolutionFreelancerPct: number | null;
}

export interface Project {
  id: string;
  clientId: string;
  freelancerId: string;
  title: string;
  description: string;
  githubRepo: string;
  figmaFileKey: string;
  totalAmountCents: number;
  status: ProjectStatus;
  createdAt: string;
}

export interface AiSummary {
  summary: string;
  recommendedFreelancerPct: number;
  factors: string[];
  source: "gemini" | "demo";
  generatedAt: string;
}

export interface Dispute {
  id: string;
  milestoneId: string;
  raisedBy: string;
  reason: string;
  proposedFreelancerPct: number;
  aiSummary: AiSummary | null;
  status: DisputeStatus;
  finalFreelancerPct: number | null;
  createdAt: string;
}

export interface DisputeMessage {
  id: string;
  disputeId: string;
  senderId: string;
  message: string;
  attachmentUrl: string | null;
  createdAt: string;
}

export type Role = "client" | "freelancer";

export interface Persona {
  id: string;
  name: string;
  email: string;
  role: Role;
}

export interface ProjectDetail {
  project: Project;
  client: Persona;
  freelancer: Persona;
  milestones: Milestone[];
  disputes: Record<string, Dispute>;
}

export interface NewMilestoneInput {
  title: string;
  amountUsd: number;
  reviewWindowHours: number;
  criteria: Criteria;
}

export interface NewProjectInput {
  title: string;
  description: string;
  githubRepo: string;
  figmaFileKey: string;
  milestones: NewMilestoneInput[];
}

export type SpecResult<T> = { data: T; error: null } | { data: null; error: string };
