import { NewProjectForm } from "@/components/projects/new-project-form";
import { getCurrentPersona } from "@/lib/spec/session";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "New project — MileStack",
};

export default async function NewProjectPage() {
  const persona = await getCurrentPersona();

  return (
    <main className="container max-w-5xl space-y-8 py-10">
      <header className="space-y-2">
        <p className="text-xs font-bold uppercase tracking-[0.18em] text-primary">
          {persona.role === "client" ? "Client workspace" : "Freelancer workspace"}
        </p>
        <h1 className="text-3xl font-bold tracking-tight">Create a project</h1>
        <p className="max-w-2xl text-foreground/70">
          Set the work, split it into milestones, and pick the rule that proves
          each one is done. The client funds the escrow after the milestones are
          defined.
        </p>
      </header>

      {persona.role !== "client" && (
        <div className="rounded-lg border border-primary/25 bg-card px-4 py-3 text-sm">
          You are viewing as the freelancer. Switch to the client profile in the top
          bar to submit and fund a project; this form stays open so you can draft it.
        </div>
      )}

      <NewProjectForm />
    </main>
  );
}
