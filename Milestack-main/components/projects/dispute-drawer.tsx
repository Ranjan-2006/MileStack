"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Bot,
  Loader2,
  Send,
  ShieldAlert,
  Sparkles,
  X,
} from "lucide-react";

import {
  acceptSplitAction,
  loadDisputeAction,
  mediatorAction,
  raiseDisputeAction,
  sendDisputeMessageAction,
} from "@/app/actions/spec";
import type { DisputeThreadPayload } from "@/app/actions/spec";
import { Button } from "@/components/ui/button";
import { formatUsd, formatUsdExact } from "@/lib/spec/format";
import type { Dispute, Persona } from "@/lib/spec/types";
import { cn } from "@/lib/utils";

export function DisputeDrawer({
  milestoneId,
  milestoneTitle,
  amountCents,
  existingDispute,
  persona,
  people,
  onClose,
}: {
  open: boolean;
  milestoneId: string;
  milestoneTitle: string;
  amountCents: number;
  existingDispute: Dispute | null;
  persona: Persona;
  people: Record<string, Persona>;
  onClose: () => void;
}) {
  const router = useRouter();
  const [thread, setThread] = useState<DisputeThreadPayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [reason, setReason] = useState("");
  const [message, setMessage] = useState("");
  const [attachment, setAttachment] = useState("");
  const [pct, setPct] = useState(existingDispute?.proposedFreelancerPct ?? 50);
  const [suggestion, setSuggestion] = useState<Dispute["aiSummary"]>(null);

  const dispute = thread?.dispute ?? existingDispute;

  const loadThread = useCallback(async () => {
    setLoading(true);
    setError(null);
    const result = await loadDisputeAction(milestoneId);
    setLoading(false);
    if (result.error) {
      setError(result.error);
      return;
    }
    if (result.data) {
      setThread(result.data);
      setSuggestion(result.data.dispute.aiSummary);
      setPct(result.data.dispute.proposedFreelancerPct);
    }
  }, [milestoneId]);

  useEffect(() => {
    if (existingDispute) void loadThread();
  }, [existingDispute, loadThread]);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  async function openDispute() {
    setBusy(true);
    setError(null);
    const result = await raiseDisputeAction(milestoneId, reason);
    setBusy(false);
    if (result.error) {
      setError(result.error);
      return;
    }
    await loadThread();
    router.refresh();
  }

  async function sendMessage() {
    if (!dispute) return;
    setBusy(true);
    setError(null);
    const result = await sendDisputeMessageAction(dispute.id, message, attachment);
    setBusy(false);
    if (result.error) {
      setError(result.error);
      return;
    }
    setMessage("");
    setAttachment("");
    await loadThread();
  }

  async function getMediator() {
    if (!dispute) return;
    setBusy(true);
    setError(null);
    const result = await mediatorAction(dispute.id);
    setBusy(false);
    if (result.error || !result.data) {
      setError(result.error ?? "The mediator did not answer.");
      return;
    }
    setSuggestion(result.data);
    setPct(result.data.recommendedFreelancerPct);
    await loadThread();
  }

  async function acceptSplit() {
    if (!dispute) return;
    setBusy(true);
    setError(null);
    const result = await acceptSplitAction(dispute.id, pct, milestoneId);
    setBusy(false);
    if (result.error) {
      setError(result.error);
      return;
    }
    router.refresh();
    onClose();
  }

  const messages = thread?.messages ?? [];
  const isOpenCase = dispute?.status === "OPEN";
  const finalPct = dispute?.finalFreelancerPct ?? pct;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-foreground/40 backdrop-blur-sm"
      role="presentation"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="dispute-title"
        onClick={(event) => event.stopPropagation()}
        className="flex h-full w-full max-w-xl flex-col overflow-hidden border-l border-border bg-background shadow-2xl"
      >
        <header className="flex items-start justify-between gap-3 border-b border-border bg-card px-5 py-4">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-primary">
              Dispute mediation
            </p>
            <h2 id="dispute-title" className="text-lg font-semibold text-primary">
              {milestoneTitle}
            </h2>
            <p className="text-xs text-muted-foreground">
              {formatUsdExact(amountCents)} in escrow ·{" "}
              {dispute ? `case ${dispute.id}` : "no case yet"}
            </p>
          </div>
          <Button variant="ghost" size="icon" onClick={onClose} aria-label="Close dispute drawer">
            <X aria-hidden />
          </Button>
        </header>

        <div className="flex-1 space-y-5 overflow-y-auto px-5 py-5">
          {error && (
            <p
              role="alert"
              className="rounded-md border border-primary/30 bg-card px-3 py-2 text-sm font-medium text-primary"
            >
              {error}
            </p>
          )}

          {loading && (
            <p className="flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Loading the case…
            </p>
          )}

          {!loading && !dispute && (
            <div className="space-y-3 rounded-lg border border-border bg-card p-4">
              <h3 className="flex items-center gap-2 text-base font-semibold text-primary">
                <ShieldAlert className="h-4 w-4" aria-hidden /> Raise a dispute
              </h3>
              <p className="text-sm text-muted-foreground">
                Funds stay frozen until both sides agree on a split or the AI mediator
                suggests one.
              </p>
              <label htmlFor="dispute-reason" className="text-xs font-semibold text-primary">
                What went wrong?
              </label>
              <textarea
                id="dispute-reason"
                rows={3}
                value={reason}
                onChange={(event) => setReason(event.target.value)}
                placeholder="The invoice download button is missing and the CI checks failed."
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/25"
              />
              <Button onClick={openDispute} disabled={busy || reason.trim().length < 10}>
                {busy ? "Opening…" : "Open dispute"}
              </Button>
            </div>
          )}

          {dispute && (
            <>
              <div
                className={cn(
                  "rounded-lg border px-4 py-3 text-sm",
                  isOpenCase
                    ? "border-primary/30 bg-accent-tint-soft text-accent-strong"
                    : "border-border bg-card text-foreground"
                )}
              >
                <p className="font-semibold">
                  {isOpenCase
                    ? "Open — escrow funds are frozen"
                    : `Resolved · ${finalPct}% freelancer / ${100 - finalPct}% client`}
                </p>
                <p className="mt-0.5 text-xs text-foreground/70">
                  Raised by {people[dispute.raisedBy]?.name ?? "a member"} ·{" "}
                  {new Date(dispute.createdAt).toLocaleString("en-US")}
                </p>
              </div>

              <section className="space-y-3">
                <h3 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
                  Message thread
                </h3>
                <ul className="space-y-2.5">
                  {messages.map((row) => {
                    const sender = people[row.senderId];
                    const mine = row.senderId === persona.id;
                    return (
                      <li
                        key={row.id}
                        className={cn("flex flex-col", mine ? "items-end" : "items-start")}
                      >
                        <span className="mb-1 text-[11px] font-semibold text-muted-foreground">
                          {sender?.name ?? "Member"}
                          {sender ? ` · ${sender.role}` : ""} ·{" "}
                          {new Date(row.createdAt).toLocaleTimeString("en-US", {
                            hour: "numeric",
                            minute: "2-digit",
                          })}
                        </span>
                        <div
                          className={cn(
                            "max-w-[85%] rounded-lg px-3 py-2 text-sm",
                            mine
                              ? "bg-primary text-primary-foreground"
                              : "border border-border bg-card text-foreground"
                          )}
                        >
                          <p className="whitespace-pre-line">{row.message}</p>
                          {row.attachmentUrl && (
                            <a
                              href={row.attachmentUrl}
                              target="_blank"
                              rel="noreferrer"
                              className={cn(
                                "mt-1 block truncate text-xs underline underline-offset-2",
                                mine ? "text-primary-foreground/85" : "text-primary"
                              )}
                            >
                              {row.attachmentUrl}
                            </a>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>

                {isOpenCase && (
                  <div className="space-y-2 rounded-lg border border-border bg-card p-3">
                    <label htmlFor="dispute-message" className="text-xs font-semibold text-primary">
                      Add to the thread
                    </label>
                    <textarea
                      id="dispute-message"
                      rows={2}
                      value={message}
                      onChange={(event) => setMessage(event.target.value)}
                      placeholder="Add the fact that matters for the split."
                      className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/25"
                    />
                    <input
                      value={attachment}
                      onChange={(event) => setAttachment(event.target.value)}
                      placeholder="Evidence link (optional)"
                      className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/25"
                    />
                    <Button size="sm" onClick={sendMessage} disabled={busy || message.trim().length < 2}>
                      <Send aria-hidden /> Send message
                    </Button>
                  </div>
                )}
              </section>

              <section className="space-y-3 rounded-lg border border-border bg-card p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="flex items-center gap-2 text-sm font-semibold text-primary">
                    <Bot className="h-4 w-4" aria-hidden /> AI mediator
                  </h3>
                  <Button size="sm" variant="outline" onClick={getMediator} disabled={busy}>
                    <Sparkles aria-hidden />
                    {busy ? "Thinking…" : "Get AI Mediator Suggestion"}
                  </Button>
                </div>

                {suggestion ? (
                  <div className="space-y-2 rounded-md bg-accent-tint-soft p-3">
                    <p className="text-sm text-foreground">{suggestion.summary}</p>
                    <p className="text-sm font-bold text-accent-strong">
                      Recommended split: {suggestion.recommendedFreelancerPct}% freelancer ·{" "}
                      {100 - suggestion.recommendedFreelancerPct}% client
                    </p>
                    {suggestion.factors.length > 0 && (
                      <ul className="list-disc space-y-0.5 pl-5 text-xs text-foreground/75">
                        {suggestion.factors.map((factor) => (
                          <li key={factor}>{factor}</li>
                        ))}
                      </ul>
                    )}
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-accent-strong">
                      {suggestion.source === "gemini" ? "Gemini summary" : "Demo mediator (set GEMINI_API_KEY for Gemini)"}
                    </p>
                  </div>
                ) : (
                  <p className="text-sm text-muted-foreground">
                    Gemini reads the thread and the evidence snapshot, then suggests a fair
                    split.
                  </p>
                )}
              </section>

              <section className="space-y-3 rounded-lg border border-border bg-card p-4">
                <h3 className="text-sm font-semibold text-primary">Propose a split</h3>
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={5}
                  value={pct}
                  disabled={!isOpenCase}
                  aria-label="Freelancer share of the milestone"
                  onChange={(event) => setPct(Number(event.target.value))}
                  className="w-full accent-primary"
                />
                <div className="flex items-center justify-between text-sm">
                  <span className="font-semibold text-primary">
                    Freelancer {pct}% · {formatUsd(Math.round((amountCents * pct) / 100))}
                  </span>
                  <span className="text-muted-foreground">
                    Client {100 - pct}% · {formatUsd(Math.round((amountCents * (100 - pct)) / 100))}
                  </span>
                </div>
                <Button
                  className="w-full"
                  onClick={acceptSplit}
                  disabled={busy || !isOpenCase}
                >
                  {isOpenCase ? "Accept & Execute Split" : "Split already executed"}
                </Button>
                <p className="text-[11px] text-muted-foreground">
                  Executing moves {formatUsd(Math.round((amountCents * pct) / 100))} to the
                  freelancer and returns the rest to the client. The case locks after one
                  execution.
                </p>
              </section>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
