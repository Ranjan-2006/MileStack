"use client";

import { useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CreditCard, ExternalLink, Lock } from "lucide-react";

import { fundProjectAction } from "@/app/actions/spec";
import { Button } from "@/components/ui/button";
import { formatUsd, formatUsdExact } from "@/lib/spec/format";
import type { Persona, ProjectDetail, ProjectStatus } from "@/lib/spec/types";
import { cn } from "@/lib/utils";

const PROJECT_STATUS_LABEL: Record<ProjectStatus, string> = {
  DRAFT: "Draft",
  FUNDED: "Funded",
  COMPLETED: "Completed",
  DISPUTED: "Disputed",
};

const FUNDED_STATUSES = new Set([
  "FUNDED",
  "EVIDENCE_SUBMITTED",
  "CHANGES_REQUESTED",
  "RELEASED",
  "DISPUTED",
  "RESOLVED_SPLIT",
]);

export function EscrowSummary({
  detail,
  persona,
}: {
  detail: ProjectDetail;
  persona: Persona;
}) {
  const { project, milestones } = detail;
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  const fundedCents = milestones.reduce(
    (sum, m) => (FUNDED_STATUSES.has(m.status) ? sum + m.amountCents : sum),
    0
  );
  const releasedCents = milestones.reduce((sum, m) => {
    if (m.status === "RELEASED") return sum + m.amountCents;
    if (m.status === "RESOLVED_SPLIT") {
      return sum + Math.round((m.amountCents * (m.resolutionFreelancerPct ?? 0)) / 100);
    }
    return sum;
  }, 0);
  const remainingCents = Math.max(0, fundedCents - releasedCents);
  const progress = fundedCents > 0 ? Math.round((releasedCents / fundedCents) * 100) : 0;

  const isClient = persona.role === "client";
  const canFund = project.status === "DRAFT" && isClient;

  function fund() {
    startTransition(async () => {
      const result = await fundProjectAction(project.id);
      if (!result.error) router.refresh();
    });
  }

  return (
    <section className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-accent px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wide text-accent-foreground">
              {PROJECT_STATUS_LABEL[project.status]}
            </span>
            <span className="text-xs text-muted-foreground">
              {detail.client.name} → {detail.freelancer.name}
            </span>
          </div>
          <h1 className="text-3xl font-bold tracking-tight">{project.title}</h1>
          <p className="max-w-2xl text-sm text-foreground/75">{project.description}</p>
        </div>

        {canFund && (
          <div className="flex w-full flex-col items-stretch gap-1 sm:w-auto sm:items-end">
            <Button size="lg" onClick={fund} disabled={pending}>
              <CreditCard aria-hidden />
              {pending ? "Funding…" : "Fund Project via Stripe"}
            </Button>
            <p className="text-xs text-muted-foreground">
              Stripe test mode · {formatUsd(project.totalAmountCents)} · no card charged in the demo
            </p>
          </div>
        )}
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        {[
          { label: "Total funded", value: fundedCents, hint: "Locked in escrow" },
          { label: "Released", value: releasedCents, hint: `${progress}% of escrow paid out` },
          { label: "Remaining in escrow", value: remainingCents, hint: "Held until a rule passes" },
        ].map((metric) => (
          <div
            key={metric.label}
            className="relative overflow-hidden rounded-lg border border-border bg-card px-5 py-4 shadow-sm"
          >
            <span aria-hidden className="absolute inset-y-0 left-0 w-1.5 bg-accent" />
            <p className="pl-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              {metric.label}
            </p>
            <p className="pl-1 pt-1 text-2xl font-bold tabular-nums text-primary">
              {formatUsdExact(metric.value)}
            </p>
            <p className="pl-1 text-xs text-muted-foreground">{metric.hint}</p>
          </div>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 rounded-lg border border-border bg-card px-5 py-3 text-sm">
        <span className="flex items-center gap-1.5 text-muted-foreground">
          <Lock className="h-4 w-4 text-primary" aria-hidden />
          {project.title} · {milestones.length} milestones
        </span>
        <Link
          href={`https://github.com/${project.githubRepo}`}
          target="_blank"
          rel="noreferrer"
          className="flex items-center gap-1 font-medium text-primary underline-offset-2 hover:underline"
        >
          {project.githubRepo} <ExternalLink className="h-3.5 w-3.5" aria-hidden />
        </Link>
        {project.figmaFileKey && (
          <Link
            href={`https://www.figma.com/file/${project.figmaFileKey}`}
            target="_blank"
            rel="noreferrer"
            className="flex items-center gap-1 font-medium text-primary underline-offset-2 hover:underline"
          >
            Figma file <ExternalLink className="h-3.5 w-3.5" aria-hidden />
          </Link>
        )}
        <span
          className={cn(
            "ml-auto rounded-full px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wide",
            "bg-accent-tint-soft text-accent-strong"
          )}
        >
          {isClient ? "Client view" : "Freelancer view"}
        </span>
      </div>
    </section>
  );
}
