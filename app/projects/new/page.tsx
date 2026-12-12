import { redirect } from "next/navigation";

import { RoleMismatchNotice } from "@/components/auth/role-mismatch-notice";
import { ContractGenerator } from "@/components/projects/contract-generator";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import type { UserRole } from "@/lib/types";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Create a project — MileStack",
};

function isUserRole(value: string | undefined): value is UserRole {
  return value === "client" || value === "freelancer";
}

export default async function NewProjectPage({
  searchParams,
}: {
  searchParams: Promise<{ role?: string }>;
}) {
  const { role: requested } = await searchParams;
  const requestedRole = isUserRole(requested) ? requested : null;

  if (!isSupabaseConfigured()) {
    return (
      <main className="container max-w-5xl py-10">
        <Alert variant="accent">
          <AlertTitle>Connect Supabase to create a project</AlertTitle>
          <AlertDescription>
            Project creation is available after Supabase is configured. No demo
            project will be created.
          </AlertDescription>
        </Alert>
      </main>
    );
  }

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    redirect(`/auth/login?role=${requestedRole ?? "client"}&next=${encodeURIComponent("/projects/new")}`);
  }

  const { data: profile, error } = await supabase
    .from("users")
    .select("role")
    .eq("id", user.id)
    .maybeSingle();

  if (error) {
    return (
      <main className="container max-w-5xl py-10">
        <Alert variant="destructive">
          <AlertTitle>Could not load your account role</AlertTitle>
          <AlertDescription>{error.message}</AlertDescription>
        </Alert>
      </main>
    );
  }

  const role =
    profile?.role === "client" || profile?.role === "freelancer"
      ? profile.role
      : user.user_metadata?.role === "client" || user.user_metadata?.role === "freelancer"
        ? user.user_metadata.role
        : null;

  if (!role) {
    return (
      <main className="container max-w-5xl py-10">
        <Alert variant="destructive">
          <AlertTitle>Your account role is not set</AlertTitle>
          <AlertDescription>Contact support before creating a project.</AlertDescription>
        </Alert>
      </main>
    );
  }

  if (requestedRole && requestedRole !== role) {
    return (
      <main className="container max-w-5xl py-10">
        <RoleMismatchNotice actualRole={role} requestedRole={requestedRole} />
      </main>
    );
  }

  return (
    <main className="container max-w-5xl space-y-8 py-10">
      <header className="space-y-2">
        <p className="text-xs font-bold uppercase tracking-[0.18em] text-primary">
          {role === "client" ? "Client workspace" : "Freelancer workspace"}
        </p>
        <h1 className="text-3xl font-bold tracking-tight">
          {role === "client" ? "Post a project" : "Create a project"}
        </h1>
        <p className="max-w-2xl text-foreground/70">
          Define the scope and budget, split the work into milestones, and choose
          how each submission will be reviewed. This creates a real Supabase
          project and shared contract.
        </p>
      </header>
      <ContractGenerator role={role} />
    </main>
  );
}
