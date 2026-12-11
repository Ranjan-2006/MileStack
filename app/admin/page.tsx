import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { requireAdmin } from "@/lib/admin";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  SERVICE_ROLE_NOT_CONFIGURED_ERROR,
  isServiceRoleConfigured,
} from "@/lib/supabase/env";
import { formatDate, formatINR } from "@/lib/utils";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Open disputes — MileStack Admin",
};

export default async function AdminDisputesPage() {
  const gate = await requireAdmin();
  if (gate.unauthenticated) redirect("/auth/login?next=/admin");
  if (gate.forbidden) notFound();

  if (!isServiceRoleConfigured()) {
    return (
      <main className="container py-10">
        <Alert variant="accent" className="max-w-2xl">
          <AlertTitle>Admin queue is unavailable</AlertTitle>
          <AlertDescription>{SERVICE_ROLE_NOT_CONFIGURED_ERROR}</AlertDescription>
        </Alert>
      </main>
    );
  }

  const supabase = createAdminClient();
  const { data: disputes, error: disputeError } = await supabase
    .from("disputes")
    .select("id, milestone_id, reason, created_at")
    .eq("status", "open")
    .order("created_at", { ascending: false });

  if (disputeError) {
    return (
      <main className="container py-10">
        <Alert variant="destructive" className="max-w-2xl">
          <AlertTitle>Could not load open disputes</AlertTitle>
          <AlertDescription>{disputeError.message}</AlertDescription>
        </Alert>
      </main>
    );
  }

  const milestoneIds = Array.from(
    new Set((disputes ?? []).map((dispute) => dispute.milestone_id))
  );
  const { data: milestones, error: milestoneError } =
    milestoneIds.length > 0
      ? await supabase
          .from("milestones")
          .select("id, project_id, title, amount")
          .in("id", milestoneIds)
      : { data: [], error: null };

  if (milestoneError) {
    return (
      <main className="container py-10">
        <Alert variant="destructive" className="max-w-2xl">
          <AlertTitle>Could not load dispute milestones</AlertTitle>
          <AlertDescription>{milestoneError.message}</AlertDescription>
        </Alert>
      </main>
    );
  }

  const projectIds = Array.from(
    new Set((milestones ?? []).map((milestone) => milestone.project_id))
  );
  const { data: projects, error: projectError } =
    projectIds.length > 0
      ? await supabase
          .from("projects")
          .select("id, title")
          .in("id", projectIds)
      : { data: [], error: null };

  if (projectError) {
    return (
      <main className="container py-10">
        <Alert variant="destructive" className="max-w-2xl">
          <AlertTitle>Could not load dispute projects</AlertTitle>
          <AlertDescription>{projectError.message}</AlertDescription>
        </Alert>
      </main>
    );
  }

  const milestoneById = new Map(
    (milestones ?? []).map((milestone) => [milestone.id, milestone])
  );
  const projectById = new Map((projects ?? []).map((project) => [project.id, project]));

  return (
    <main className="container space-y-6 py-10">
      <header className="space-y-2">
        <p className="text-xs font-bold uppercase tracking-[0.18em] text-primary">
          Admin workspace
        </p>
        <h1 className="text-3xl font-bold tracking-tight">Open disputes</h1>
        <p className="text-foreground/70">
          Review each case and its evidence before resolving escrow.
        </p>
      </header>

      {(disputes ?? []).length === 0 ? (
        <Card className="border-dashed">
          <CardContent className="py-12 text-center">
            <p className="font-medium">No open disputes</p>
            <p className="mt-1 text-sm text-muted-foreground">
              New cases will appear here when a project member raises one.
            </p>
          </CardContent>
        </Card>
      ) : (
        <ul className="space-y-3">
          {(disputes ?? []).map((dispute) => {
            const milestone = milestoneById.get(dispute.milestone_id);
            const project = milestone
              ? projectById.get(milestone.project_id)
              : null;

            return (
              <li key={dispute.id}>
                <Link
                  href={`/admin/disputes/${dispute.id}`}
                  className="block rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <Card className="border-primary/15 transition-colors hover:border-primary/40">
                    <CardContent className="flex flex-wrap items-start justify-between gap-4 py-5">
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h2 className="font-semibold text-primary">
                            {milestone?.title ?? "Milestone unavailable"}
                          </h2>
                          <Badge variant="accent">Open</Badge>
                        </div>
                        <p className="text-sm text-muted-foreground">
                          {project?.title ?? "Project unavailable"}
                          {milestone ? ` · ${formatINR(Number(milestone.amount))}` : ""}
                        </p>
                        <p className="line-clamp-2 text-sm text-foreground/80">
                          {dispute.reason}
                        </p>
                      </div>
                      <span className="shrink-0 text-xs text-muted-foreground">
                        Opened {formatDate(dispute.created_at)}
                      </span>
                    </CardContent>
                  </Card>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </main>
  );
}
