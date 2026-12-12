"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

import { createClientProject } from "@/app/actions/projects";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

export function ClientProjectForm() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [createdProjectId, setCreatedProjectId] = useState<string | null>(null);

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setCreatedProjectId(null);

    const form = event.currentTarget;
    const formData = new FormData(form);
    const input = {
      title: String(formData.get("title") ?? ""),
      description: String(formData.get("description") ?? ""),
      freelancerEmail: String(formData.get("freelancerEmail") ?? ""),
      milestoneTitle: String(formData.get("milestoneTitle") ?? ""),
      totalAmount: Number(formData.get("totalAmount") ?? 0),
    };

    startTransition(async () => {
      const result = await createClientProject(input);
      if (result.error || !result.data) {
        setError(result.error ?? "Could not create the project.");
        return;
      }

      form.reset();
      setCreatedProjectId(result.data.id);
      router.refresh();
    });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Start a project</CardTitle>
        <CardDescription>
          Create a Supabase-backed project for a registered freelancer. This
          creates one first milestone for the full budget; you can fund it
          through Razorpay from the shared contract.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={submit} className="grid gap-4 md:grid-cols-2">
          <div className="space-y-2 md:col-span-2">
            <Label htmlFor="client-project-title">Project title</Label>
            <Input
              id="client-project-title"
              name="title"
              minLength={3}
              maxLength={200}
              placeholder="e.g. Marketing site rebuild"
              required
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="freelancer-email">Freelancer email</Label>
            <Input
              id="freelancer-email"
              name="freelancerEmail"
              type="email"
              placeholder="freelancer@example.com"
              required
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="client-project-budget">Budget (₹)</Label>
            <Input
              id="client-project-budget"
              name="totalAmount"
              type="number"
              min="1"
              step="0.01"
              inputMode="decimal"
              placeholder="80000"
              required
            />
          </div>
          <div className="space-y-2 md:col-span-2">
            <Label htmlFor="client-project-milestone">First milestone</Label>
            <Input
              id="client-project-milestone"
              name="milestoneTitle"
              minLength={3}
              maxLength={200}
              placeholder="e.g. Website delivery"
              required
            />
          </div>
          <div className="space-y-2 md:col-span-2">
            <Label htmlFor="client-project-description">Description</Label>
            <Textarea
              id="client-project-description"
              name="description"
              maxLength={5000}
              placeholder="Scope, deliverables, and acceptance criteria"
              rows={3}
            />
          </div>
          <div className="md:col-span-2">
            <Button type="submit" variant="accent" disabled={pending}>
              {pending ? "Creating…" : "Create project"}
            </Button>
            {error && (
              <Alert variant="destructive" className="mt-3">
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            )}
            {createdProjectId && (
              <p className="mt-3 text-sm text-primary" role="status">
                Project saved.{" "}
                <Link
                  className="font-medium underline underline-offset-4"
                  href={`/contract/${createdProjectId}`}
                >
                  Open the contract and fund with Razorpay
                </Link>
              </p>
            )}
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
