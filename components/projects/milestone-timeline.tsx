"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createBrowserClient } from "@supabase/ssr";

import { MilestoneCard } from "@/components/projects/milestone-card";
import { DisputeDrawer } from "@/components/projects/dispute-drawer";
import { getSupabaseUrl } from "@/lib/supabase/env";
import type { Persona, ProjectDetail } from "@/lib/spec/types";

/**
 * Vertical milestone timeline.
 *
 * With Supabase env set, this subscribes to `postgres_changes` on the
 * milestones table for the current project and refreshes the server data on
 * every insert/update. Without env vars the demo store is the source of truth
 * and actions refresh the page themselves.
 */
export function MilestoneTimeline({
  detail,
  persona,
}: {
  detail: ProjectDetail;
  persona: Persona;
}) {
  const router = useRouter();
  const [drawer, setDrawer] = useState<{ milestoneId: string; title: string } | null>(null);

  const realtimeReady = Boolean(
    getSupabaseUrl() && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  );

  useEffect(() => {
    const url = getSupabaseUrl();
    const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (!url || !key) return;

    const supabase = createBrowserClient(url, key);
    const channel = supabase
      .channel(`milestones:${detail.project.id}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "milestones",
          filter: `project_id=eq.${detail.project.id}`,
        },
        () => router.refresh()
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [detail.project.id, router]);

  const people = {
    [detail.client.id]: detail.client,
    [detail.freelancer.id]: detail.freelancer,
  } as Record<string, Persona>;

  const activeMilestone = drawer
    ? detail.milestones.find((m) => m.id === drawer.milestoneId) ?? null
    : null;

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 className="text-xl font-semibold text-primary">Milestone timeline</h2>
          <p className="text-sm text-muted-foreground">
            Each card moves through draft → funded → evidence → released.
          </p>
        </div>
        <span className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
          <span className="relative flex h-2 w-2">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-accent opacity-70" />
            <span className="relative inline-flex h-2 w-2 rounded-full bg-accent" />
          </span>
          {realtimeReady ? "Supabase Realtime" : "Demo store · live on action"}
        </span>
      </div>

      <ol className="relative ml-3.5 space-y-0 before:absolute before:bottom-6 before:left-3.5 before:top-4 before:w-px before:bg-border">
        {detail.milestones.map((milestone, index) => (
          <MilestoneCard
            key={milestone.id}
            milestone={milestone}
            index={index}
            persona={persona}
            dispute={detail.disputes[milestone.id] ?? null}
            onOpenDispute={(milestoneId, title) => setDrawer({ milestoneId, title })}
          />
        ))}
      </ol>

      {drawer && activeMilestone && (
        <DisputeDrawer
          open
          onClose={() => setDrawer(null)}
          milestoneId={activeMilestone.id}
          milestoneTitle={activeMilestone.title}
          amountCents={activeMilestone.amountCents}
          existingDispute={detail.disputes[activeMilestone.id] ?? null}
          persona={persona}
          people={people}
        />
      )}
    </section>
  );
}
