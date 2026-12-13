import Link from "next/link";
import { redirect } from "next/navigation";
import { Inbox, Link2 } from "lucide-react";

import { acceptProjectInvite } from "@/app/actions/projects";
import { ClientProjectForm } from "@/components/dashboard/client-project-form";
import { RoleMismatchNotice } from "@/components/auth/role-mismatch-notice";
import { MetricCard } from "@/components/dashboard/metric-card";
import { ProjectCard } from "@/components/dashboard/project-card";
import { ReadyForReviewBanner } from "@/components/dashboard/ready-for-review-banner";
import { ProjectStatusBadge } from "@/components/status-badges";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";
import { getClientOverview } from "@/lib/metrics";
import type { UserRole } from "@/lib/types";
import { formatINR } from "@/lib/utils";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Client Dashboard — MileStack",
};

async function onAccept(projectId: string): Promise<void> {
  "use server";
  const result = await acceptProjectInvite(projectId);
  if (result.error) {
    redirect(`/dashboard/client?inviteError=${encodeURIComponent(result.error)}`);
  }
}

function isUserRole(value: string | undefined): value is UserRole {
  return value === "client" || value === "freelancer";
}

export default async function ClientDashboardPage({
  searchParams,
}: {
  searchParams: Promise<{
    requestedRole?: string;
    inviteError?: string;
    intent?: string;
    fundedProject?: string;
  }>;
}) {
  const {
    requestedRole: requested,
    inviteError,
    intent,
    fundedProject: fundedProjectId,
  } = await searchParams;
  const isCreatingProject = intent === "create";

  if (!isSupabaseConfigured()) {
    return (
      <main className="container py-10">
        <Alert variant="accent">
          <AlertTitle>Connect Supabase to view client projects</AlertTitle>
          <AlertDescription>
            This dashboard shows projects from your Supabase account. No demo
            projects are displayed.
          </AlertDescription>
        </Alert>
      </main>
    );
  }

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/auth/login?role=client&next=%2Fdashboard%2Fclient");

  const { data: profile, error: profileError } = await supabase
    .from("users")
    .select("role")
    .eq("id", user.id)
    .maybeSingle();

  if (profileError) {
    return (
      <main className="container py-10">
        <Alert variant="destructive">
          <AlertTitle>Could not load your account role</AlertTitle>
          <AlertDescription>{profileError.message}</AlertDescription>
        </Alert>
      </main>
    );
  }

  const role: UserRole | null = isUserRole(profile?.role)
    ? profile.role
    : isUserRole(user.user_metadata?.role)
      ? user.user_metadata.role
      : null;

  if (!role) {
    return (
      <main className="container py-10">
        <Alert variant="destructive">
          <AlertTitle>Your account role is not set</AlertTitle>
          <AlertDescription>Contact support before accessing a role dashboard.</AlertDescription>
        </Alert>
      </main>
    );
  }
  if (role !== "client") {
    return (
      <main className="container max-w-3xl py-10">
        <RoleMismatchNotice actualRole={role} requestedRole="client" />
      </main>
    );
  }
  if (isUserRole(requested) && requested !== role) {
    return (
      <main className="container max-w-3xl py-10">
        <RoleMismatchNotice actualRole={role} requestedRole={requested} />
      </main>
    );
  }

  const overview = await getClientOverview();
  const isEmpty = overview.projects.length === 0;
  const readyForReview = overview.milestones.filter(
    (milestone) => milestone.status === "ready_for_review"
  );

  return (
    <main className="container space-y-8 py-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Client Dashboard</h1>
          <p className="mt-1 text-foreground/70">
            Post milestone-based projects, review delivered work, and approve release.
          </p>
        </div>
        <Button size="lg" variant="accent" className="cta-lift" asChild>
          <Link href={isCreatingProject ? "/dashboard/client" : "/dashboard/client?intent=create"}>
            {isCreatingProject ? "Close project form" : "Post a project"}
          </Link>
        </Button>
      </div>

      {isCreatingProject && <ClientProjectForm />}

      {inviteError && (
        <Alert variant="destructive">
          <AlertTitle>Could not accept invitation</AlertTitle>
          <AlertDescription>{inviteError}</AlertDescription>
        </Alert>
      )}

      {fundedProjectId &&
        overview.projects.some((project) => project.id === fundedProjectId) && (
          <Alert variant="accent">
            <AlertTitle>Milestone funding confirmed</AlertTitle>
            <AlertDescription>
              The project is now in your Client dashboard.{" "}
              <Link
                href={`/contract/${fundedProjectId}`}
                className="font-medium text-primary underline-offset-2 hover:underline"
              >
                View its contract
              </Link>
            </AlertDescription>
          </Alert>
        )}

      {readyForReview.length > 0 && (
        <ReadyForReviewBanner milestones={readyForReview} />
      )}

      <section
        aria-label="Escrow metrics"
        className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4"
      >
        {overview.metrics.map((metric) => (
          <MetricCard key={metric.label} {...metric} />
        ))}
      </section>

      {overview.invites.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-xl font-semibold">Invitations</h2>
          <div className="grid gap-3">
            {overview.invites.map((project) => (
              <Card key={project.id} className="border-accent/25 bg-card">
                <CardContent className="flex flex-wrap items-center justify-between gap-4 py-4">
                  <div className="space-y-2">
                    <p className="font-semibold">{project.title}</p>
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="outline">Invited / Collaborator</Badge>
                      <ProjectStatusBadge status={project.status} />
                      <span className="text-sm text-muted-foreground">
                        Budget {formatINR(project.total_amount)}
                      </span>
                    </div>
                    <Link
                      href={`/contract/${project.id}`}
                      className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline"
                    >
                      <Link2 className="h-4 w-4" aria-hidden /> Review contract
                    </Link>
                  </div>
                  <form action={onAccept.bind(null, project.id)}>
                    <Button type="submit" variant="accent">
                      Accept invite
                    </Button>
                  </form>
                </CardContent>
              </Card>
            ))}
          </div>
        </section>
      )}

      <section className="space-y-5">
        <h2 className="text-xl font-semibold">Your projects</h2>
        {isEmpty ? (
          <Card className="border-dashed">
            <CardContent className="flex flex-col items-center gap-3 py-14 text-center">
              <Inbox className="h-9 w-9 text-muted-foreground" aria-hidden />
              <p className="font-medium">No projects yet</p>
              <p className="max-w-sm text-sm text-muted-foreground">
                Post a project with milestones or accept a freelancer&apos;s
                invitation. Your real Supabase projects will appear here.
              </p>
              {!isCreatingProject && (
                <Button variant="accent" className="cta-lift" asChild>
                  <Link href="/dashboard/client?intent=create">Create a project</Link>
                </Button>
              )}
            </CardContent>
          </Card>
        ) : (
          <div className="grid items-start gap-6 xl:grid-cols-2">
            {overview.projects.map((project) => (
              <ProjectCard key={project.id} project={project} perspective="client" />
            ))}
          </div>
        )}
      </section>
    </main>
  );
}
