import Link from "next/link";
import { redirect } from "next/navigation";
import { FileSignature, FolderOpen } from "lucide-react";

import { RoleMismatchNotice } from "@/components/auth/role-mismatch-notice";
import { MetricCard } from "@/components/dashboard/metric-card";
import { ProjectCard } from "@/components/dashboard/project-card";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";
import { getFreelancerOverview } from "@/lib/metrics";
import type { UserRole } from "@/lib/types";
import { formatINR } from "@/lib/utils";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Freelancer Dashboard — MileStack",
};

function isUserRole(value: string | undefined): value is UserRole {
  return value === "client" || value === "freelancer";
}

export default async function FreelancerDashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ requestedRole?: string }>;
}) {
  const { requestedRole: requested } = await searchParams;

  if (!isSupabaseConfigured()) {
    return (
      <main className="container py-10">
        <Alert variant="accent">
          <AlertTitle>Connect Supabase to view freelancer projects</AlertTitle>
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
  if (!user) redirect("/auth/login?role=freelancer&next=%2Fdashboard%2Ffreelancer");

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
  if (role !== "freelancer") {
    return (
      <main className="container max-w-3xl py-10">
        <RoleMismatchNotice actualRole={role} requestedRole="freelancer" />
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

  const overview = await getFreelancerOverview();
  const isEmpty = overview.projects.length === 0;

  return (
    <main className="container space-y-8 py-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Freelancer Dashboard</h1>
          <p className="mt-1 text-foreground/70">
            Your assigned and invited projects, submissions, and escrow milestones.
          </p>
        </div>
        <Button size="lg" variant="accent" className="cta-lift" asChild>
          <Link href="/projects/new?role=freelancer">
            <FileSignature aria-hidden /> Create a project
          </Link>
        </Button>
      </div>

      <section
        aria-label="Escrow metrics"
        className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4"
      >
        {overview.metrics.map((metric) => (
          <MetricCard key={metric.label} {...metric} />
        ))}
      </section>

      <Card>
        <CardHeader>
          <CardTitle>Payout history</CardTitle>
          <CardDescription>
            Demo payouts update the app ledger only; they do not send money to
            a bank or UPI account.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {overview.payouts.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No released payouts yet.
            </p>
          ) : (
            <ul className="divide-y divide-border">
              {overview.payouts.map((payout) => (
                <li
                  key={payout.id}
                  className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
                >
                  <div>
                    <p className="font-medium">{payout.milestoneTitle}</p>
                    <p className="text-xs text-muted-foreground">
                      {payout.createdAt &&
                        `${new Date(payout.createdAt).toLocaleString("en-IN")} · `}
                      <span className="font-mono">{payout.reference}</span>
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge variant="secondary">Simulated</Badge>
                    <span className="font-semibold tabular-nums">
                      {formatINR(payout.amount)}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <section className="space-y-5">
        <h2 className="text-xl font-semibold">Your projects</h2>
        {isEmpty ? (
          <Card className="border-dashed">
            <CardContent className="flex flex-col items-center gap-3 py-14 text-center">
              <FolderOpen className="h-9 w-9 text-muted-foreground" aria-hidden />
              <p className="font-medium">No projects yet</p>
              <p className="max-w-sm text-sm text-muted-foreground">
                Create a milestone-based project and invite a client, or ask a
                client to assign your registered account to their project.
              </p>
              <Button variant="accent" className="cta-lift" asChild>
                <Link href="/projects/new?role=freelancer">Create a project</Link>
              </Button>
            </CardContent>
          </Card>
        ) : (
          <div className="grid items-start gap-6 xl:grid-cols-2">
            {overview.projects.map((project) => (
              <ProjectCard key={project.id} project={project} perspective="freelancer" />
            ))}
          </div>
        )}
      </section>
    </main>
  );
}
