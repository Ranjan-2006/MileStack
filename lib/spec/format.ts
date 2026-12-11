import type { Criteria, MilestoneStatus } from "@/lib/spec/types";

export function formatUsd(cents: number) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: cents % 100 === 0 ? 0 : 2,
  }).format(cents / 100);
}

export function formatUsdExact(cents: number) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
  }).format(cents / 100);
}

export const STATUS_LABEL: Record<MilestoneStatus, string> = {
  DRAFT: "Draft",
  FUNDED: "Funded",
  EVIDENCE_SUBMITTED: "Evidence submitted",
  CHANGES_REQUESTED: "Changes requested",
  RELEASED: "Released",
  DISPUTED: "Disputed",
  RESOLVED_SPLIT: "Resolved · split",
};

const RULE_LABEL: Record<Criteria["rule"], string> = {
  pr_merged: "PR merged",
  release_published: "Release published",
  page_exists_with_version: "Page exists with version",
};

/** Compact, machine-checkable description of a milestone's release rule. */
export function describeCriteria(criteria: Criteria) {
  const provider = criteria.provider === "github" ? "GitHub" : "Figma";
  const parts: string[] = [provider, "·", RULE_LABEL[criteria.rule]];

  if (criteria.rule === "pr_merged") {
    if (criteria.params.branch) parts.push(`→ ${criteria.params.branch}`);
    if (criteria.params.ciRequired) parts.push("· CI required");
  }
  if (criteria.rule === "release_published" && criteria.params.titleTag) {
    parts.push(`· tag ${criteria.params.titleTag}`);
  }
  if (criteria.rule === "page_exists_with_version") {
    if (criteria.params.figmaPageName) parts.push(`"${criteria.params.figmaPageName}"`);
    if (criteria.params.minFrames) parts.push(`· min ${criteria.params.minFrames} frames`);
  }
  return parts.join(" ");
}
