"use client";

import { useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Check,
  ChevronDown,
  Clock,
  ExternalLink,
  FastForward,
  FileCheck2,
  GitPullRequest,
  MessageSquare,
  RefreshCw,
  ShieldAlert,
} from "lucide-react";

import {
  approveMilestoneAction,
  fastForwardAction,
  raiseDisputeAction,
  requestChangesAction,
  syncVerificationAction,
} from "@/app/actions/spec";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { describeCriteria, formatUsdExact, STATUS_LABEL } from "@/lib/spec/format";
import type { Dispute, Milestone, MilestoneStatus, Persona } from "@/lib/spec/types";
import { cn } from "@/lib/utils";

const BADGE_VARIANT: Record<
  MilestoneStatus,
  "secondary" | "accent" | "accent-strong-tint" | "accent-soft" | "outline" | "default"
> = {
  DRAFT: "secondary",
  FUNDED: "accent",
  EVIDENCE_SUBMITTED: "accent-strong-tint",
  CHANGES_REQUESTED: "outline",
  RELEASED: "accent-soft",
  DISPUTED: "default",
  RESOLVED_SPLIT: "accent-strong-tint",
};

const DECIDABLE = new Set<MilestoneStatus>(["EVIDENCE_SUBMITTED"]);
const SYNCABLE = new Set<MilestoneStatus>(["FUNDED", "CHANGES_REQUESTED"]);
const DISPUTABLE = new Set<MilestoneStatus>(["FUNDED", "EVIDENCE_SUBMITTED", "CHANGES_REQUESTED"]);

function Countdown({ to }: { to: string }) {
  const [remaining, setRemaining] = useState<number | null>(null);

  useEffect(() => {
    const tick = () => setRemaining(new Date(to).getTime() - Date.now());
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [to]);

  if (remaining === null) {
    return <span className="text-xs text-muted-foreground">Countdown loading…</span>;
  }
  if (remaining <= 0) {
    return (
      <span className="text-xs font-semibold text-primary">
        Review window elapsed — auto-release is due
      </span>
    );
  }

  const totalSeconds = Math.floor(remaining / 1000);
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const label = days > 0 ? `${days}d ${hours}h` : `${hours}h ${minutes}m ${seconds}s`;

  return (
    <span className="flex items-center gap-1.5 text-xs font-medium text-primary">
      <Clock className="h-3.5 w-3.5" aria-hidden />
      Auto-releases in <span className="tabular-nums">{label}</span>
    </span>
  );
}

export function MilestoneCard({
  milestone,
  index,
  persona,
  dispute,
  onOpenDispute,
}: {
  milestone: Milestone;
  index: number;
  persona: Persona;
  dispute: Dispute | null;
  onOpenDispute: (milestoneId: string, title: string) => void;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [flash, setFlash] = useState(false);
  const [showChanges, setShowChanges] = useState(false);
  const [changeNote, setChangeNote] = useState("");

  useEffect(() => {
    setFlash(true);
    const id = window.setTimeout(() => setFlash(false), 1400);
    return () => window.clearTimeout(id);
  }, [milestone.status]);

  const isClient = persona.role === "client";
  const openDispute = dispute?.status === "OPEN" ? dispute : null;
  const canDecide = DECIDABLE.has(milestone.status) && isClient;
  const canSync = SYNCABLE.has(milestone.status) && !isClient;
  const canDispute = DISPUTABLE.has(milestone.status) && !openDispute;
  const evidence = milestone.evidenceSnapshot;

  function run(action: () => Promise<{ error: string | null }>) {
    setError(null);
    startTransition(async () => {
      const result = await action();
      if (result.error) {
        setError(result.error);
        return;
      }
      router.refresh();
    });
  }

  return (
    <li className="relative pl-10">
      <span
        aria-hidden
        className={cn(
          "absolute left-0 top-1 flex h-7 w-7 items-center justify-center rounded-full border-2 text-xs font-bold",
          milestone.status === "RELEASED" || milestone.status === "RESOLVED_SPLIT"
            ? "border-primary bg-primary text-primary-foreground"
            : milestone.status === "EVIDENCE_SUBMITTED"
              ? "border-accent bg-accent text-accent-foreground"
              : "border-primary/35 bg-card text-primary"
        )}
      >
        {milestone.status === "RELEASED" || milestone.status === "RESOLVED_SPLIT" ? (
          <Check className="h-4 w-4" aria-hidden />
        ) : (
          index + 1
        )}
      </span>

      <div
        className={cn(
          "mb-6 rounded-lg border bg-card p-5 shadow-sm transition-colors",
          flash && "animate-fade-in border-primary/40",
          milestone.status === "DISPUTED" ? "border-primary/40" : "border-border"
        )}
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant={BADGE_VARIANT[milestone.status]}>
                {STATUS_LABEL[milestone.status]}
              </Badge>
              {milestone.stripeTransferId && (
                <span className="font-mono text-[10px] text-muted-foreground">
                  {milestone.stripeTransferId}
                </span>
              )}
            </div>
            <h3 className="text-lg font-semibold text-primary">{milestone.title}</h3>
            <p className="flex flex-wrap items-center gap-1.5 text-xs">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-accent-tint-border bg-accent-tint-soft px-2.5 py-1 font-bold text-accent-strong">
                {milestone.criteria.provider === "github" ? (
                  <GitPullRequest className="h-3.5 w-3.5" aria-hidden />
                ) : (
                  <FileCheck2 className="h-3.5 w-3.5" aria-hidden />
                )}
                {describeCriteria(milestone.criteria)}
              </span>
            </p>
          </div>

          <div className="text-right">
            <p className="text-lg font-bold tabular-nums text-primary">
              {formatUsdExact(milestone.amountCents)}
            </p>
            <p className="text-xs text-muted-foreground">{milestone.reviewWindowHours}h review</p>
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-border pt-3 text-xs text-muted-foreground">
          <span>
            Deadline{" "}
            {new Date(milestone.deadline).toLocaleDateString("en-US", {
              month: "short",
              day: "numeric",
              year: "numeric",
            })}
          </span>
          {milestone.status === "EVIDENCE_SUBMITTED" && milestone.autoReleaseAt && (
            <Countdown to={milestone.autoReleaseAt} />
          )}
          {milestone.status === "EVIDENCE_SUBMITTED" && milestone.submittedAt && (
            <span>
              Evidence captured{" "}
              {new Date(milestone.submittedAt).toLocaleTimeString("en-US", {
                hour: "numeric",
                minute: "2-digit",
              })}
            </span>
          )}
        </div>

        {evidence && (
          <details className="group mt-3 rounded-md border border-border bg-background/50">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-3 py-2 text-sm font-medium text-primary">
              <span className="flex items-center gap-2">
                <FileCheck2 className="h-4 w-4" aria-hidden />
                Evidence snapshot
              </span>
              <ChevronDown
                className="h-4 w-4 transition-transform group-open:rotate-180"
                aria-hidden
              />
            </summary>
            <div className="space-y-2 border-t border-border px-3 py-3 text-sm">
              <Link
                href={evidence.url}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 font-medium text-primary underline-offset-2 hover:underline"
              >
                {evidence.provider === "github" ? "Open PR / release" : "Open Figma file"}
                <ExternalLink className="h-3.5 w-3.5" aria-hidden />
              </Link>
              {evidence.commitSha && (
                <p className="text-xs text-muted-foreground">
                  Commit <span className="font-mono text-foreground">{evidence.commitSha}</span>
                </p>
              )}
              {evidence.ciStatus && (
                <p className="text-xs text-muted-foreground">
                  CI status:{" "}
                  <span className="font-semibold text-primary">{evidence.ciStatus}</span>
                </p>
              )}
              {evidence.figmaFrames && (
                <div className="text-xs text-muted-foreground">
                  <p className="mb-1">
                    {evidence.figmaFrames.length} Figma frame
                    {evidence.figmaFrames.length === 1 ? "" : "s"} found:
                  </p>
                  <ul className="flex flex-wrap gap-1.5">
                    {evidence.figmaFrames.map((frame) => (
                      <li
                        key={frame.nodeId}
                        className="rounded-full bg-accent-tint-soft px-2 py-0.5 font-medium text-accent-strong"
                      >
                        {frame.name}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {evidence.note && (
                <p className="whitespace-pre-line text-xs text-muted-foreground">{evidence.note}</p>
              )}
              <p className="text-[11px] text-muted-foreground">
                Captured {new Date(evidence.capturedAt).toLocaleString("en-US")}
              </p>
            </div>
          </details>
        )}

        {openDispute && (
          <div className="mt-3 flex flex-wrap items-center gap-3 rounded-md border border-primary/25 bg-accent-tint-soft px-3 py-2 text-sm">
            <ShieldAlert className="h-4 w-4 text-primary" aria-hidden />
            <span className="font-semibold text-accent-strong">
              Dispute open — funds frozen
            </span>
            <span className="text-xs text-foreground/70">
              Raised by {dispute?.raisedBy === persona.id ? "you" : "the other side"}
            </span>
          </div>
        )}

        {error && (
          <p role="alert" className="mt-3 rounded-md border border-primary/30 px-3 py-2 text-sm font-medium text-primary">
            {error}
          </p>
        )}

        {showChanges && (
          <div className="mt-4 space-y-2 rounded-md border border-border bg-background/50 p-3">
            <label htmlFor={`changes-${milestone.id}`} className="text-xs font-semibold text-primary">
              What should change?
            </label>
            <textarea
              id={`changes-${milestone.id}`}
              value={changeNote}
              onChange={(e) => setChangeNote(e.target.value)}
              rows={2}
              placeholder="The invoice download button is missing."
              className="w-full rounded-md border border-input bg-card px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/25"
            />
            <div className="flex gap-2">
              <Button
                size="sm"
                variant="outline"
                disabled={pending}
                onClick={() =>
                  run(async () => {
                    const result = await requestChangesAction(milestone.id, changeNote);
                    if (!result.error) {
                      setShowChanges(false);
                      setChangeNote("");
                    }
                    return result;
                  })
                }
              >
                Send change request
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setShowChanges(false)}>
                Cancel
              </Button>
            </div>
          </div>
        )}

        <div className="mt-4 flex flex-wrap items-center gap-2">
          {canDecide && (
            <>
              <Button
                disabled={pending}
                onClick={() => run(() => approveMilestoneAction(milestone.id))}
              >
                <Check aria-hidden /> Approve &amp; Release Funds
              </Button>
              <Button
                variant="outline"
                disabled={pending}
                onClick={() => setShowChanges((value) => !value)}
              >
                <MessageSquare aria-hidden /> Request Changes
              </Button>
            </>
          )}

          {canSync && (
            <Button
              disabled={pending}
              onClick={() => run(() => syncVerificationAction(milestone.id))}
            >
              <RefreshCw aria-hidden /> Sync Verification Now
            </Button>
          )}

          {canDispute && (
            <Button
              variant="ghost"
              disabled={pending}
              onClick={() => onOpenDispute(milestone.id, milestone.title)}
            >
              <ShieldAlert aria-hidden /> Raise Dispute
            </Button>
          )}

          {openDispute && (
            <Button
              variant="outline"
              onClick={() => onOpenDispute(milestone.id, milestone.title)}
            >
              <MessageSquare aria-hidden /> Open dispute thread
            </Button>
          )}
        </div>

        {milestone.status === "EVIDENCE_SUBMITTED" && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-md border border-dashed border-accent-tint-border bg-accent/10 px-3 py-2">
            <p className="text-xs font-semibold text-accent-strong">
              Demo helper · skip the wait to show auto-release
            </p>
            <Button
              size="sm"
              variant="outline"
              disabled={pending}
              onClick={() => run(() => fastForwardAction(milestone.id))}
              className="h-auto min-h-9 w-full whitespace-normal py-2 text-left sm:w-auto sm:text-center"
            >
              <FastForward aria-hidden /> Fast-Forward Review Timer (Trigger Auto-Release)
            </Button>
          </div>
        )}
      </div>
    </li>
  );
}
