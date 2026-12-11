"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, Plus, Trash2 } from "lucide-react";

import { createProjectAction } from "@/app/actions/spec";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { formatUsd } from "@/lib/spec/format";
import type { Provider, ProviderRule } from "@/lib/spec/types";
import { cn } from "@/lib/utils";

interface DraftMilestone {
  uid: string;
  title: string;
  provider: Provider;
  rule: ProviderRule;
  branch: string;
  ciRequired: boolean;
  titleTag: string;
  figmaPageName: string;
  minFrames: string;
  amountUsd: string;
  reviewWindowHours: string;
}

const RULES_BY_PROVIDER: Record<Provider, { value: ProviderRule; label: string }[]> = {
  github: [
    { value: "pr_merged", label: "Pull request merged" },
    { value: "release_published", label: "Release published" },
  ],
  figma: [{ value: "page_exists_with_version", label: "Page exists with version" }],
};

let uidCounter = 0;
function newUid() {
  uidCounter += 1;
  return `m${uidCounter}`;
}

function emptyMilestone(index: number): DraftMilestone {
  return {
    uid: newUid(),
    title: index === 0 ? "Home page build" : `Milestone ${index + 1}`,
    provider: "github",
    rule: "pr_merged",
    branch: "main",
    ciRequired: true,
    titleTag: "",
    figmaPageName: "",
    minFrames: "6",
    amountUsd: "",
    reviewWindowHours: "72",
  };
}

const inputClass =
  "h-10 w-full rounded-md border border-input bg-card px-3 text-sm text-foreground " +
  "placeholder:text-muted-foreground focus-visible:border-primary/60 focus-visible:outline-none " +
  "focus-visible:ring-2 focus-visible:ring-primary/25";

const selectClass = cn(inputClass, "appearance-none pr-8");

const focusRing =
  "focus-visible:border-primary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/25";

export function NewProjectForm() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [githubRepo, setGithubRepo] = useState("");
  const [figmaFileKey, setFigmaFileKey] = useState("");
  const [milestones, setMilestones] = useState<DraftMilestone[]>([emptyMilestone(0)]);

  const totalCents = useMemo(
    () =>
      milestones.reduce((sum, m) => {
        const value = Number(m.amountUsd);
        return sum + (Number.isFinite(value) ? Math.round(value * 100) : 0);
      }, 0),
    [milestones]
  );

  function update(uid: string, patch: Partial<DraftMilestone>) {
    setMilestones((rows) => rows.map((row) => (row.uid === uid ? { ...row, ...patch } : row)));
  }

  function changeProvider(uid: string, provider: Provider) {
    const rule = RULES_BY_PROVIDER[provider][0].value;
    update(uid, {
      provider,
      rule,
      branch: provider === "github" ? "main" : "",
      ciRequired: provider === "github" ? true : false,
      figmaPageName: provider === "figma" ? "Home" : "",
    });
  }

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    const payload = {
      title,
      description,
      githubRepo,
      figmaFileKey,
      milestones: milestones.map((m) => ({
        title: m.title,
        amountUsd: Number(m.amountUsd),
        reviewWindowHours: Number(m.reviewWindowHours),
        criteria: {
          provider: m.provider,
          rule: m.rule,
          params: {
            branch: m.branch || undefined,
            ciRequired: m.ciRequired,
            titleTag: m.titleTag || undefined,
            figmaPageName: m.figmaPageName || undefined,
            minFrames: m.minFrames ? Number(m.minFrames) : undefined,
          },
        },
      })),
    };

    startTransition(async () => {
      const result = await createProjectAction(payload);
      if (result.error || !result.data) {
        setError(result.error ?? "Could not create the project.");
        return;
      }
      router.push(`/projects/${result.data.projectId}`);
    });
  }

  return (
    <form onSubmit={submit} className="space-y-6">
      {error && (
        <Alert variant="destructive" className="bg-card">
          <AlertCircle className="h-4 w-4" aria-hidden />
          <AlertDescription className="font-medium text-primary">{error}</AlertDescription>
        </Alert>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Project details</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-5 md:grid-cols-2">
          <div className="space-y-1.5 md:col-span-2">
            <Label htmlFor="project-title">Title</Label>
            <Input
              id="project-title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Nova marketing site"
              className={focusRing}
              required
            />
          </div>

          <div className="space-y-1.5 md:col-span-2">
            <Label htmlFor="project-description">Description</Label>
            <Textarea
              id="project-description"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="What will the freelancer deliver?"
              rows={3}
              className={cn("bg-card", focusRing)}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="github-repo">GitHub repo</Label>
            <Input
              id="github-repo"
              value={githubRepo}
              onChange={(e) => setGithubRepo(e.target.value)}
              placeholder="owner/repo"
              className={focusRing}
              required
            />
            <p className="text-xs text-muted-foreground">Format: owner/repo</p>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="figma-key">Figma file key</Label>
            <Input
              id="figma-key"
              value={figmaFileKey}
              onChange={(e) => setFigmaFileKey(e.target.value)}
              placeholder="ABC123fileKey"
              className={focusRing}
            />
            <p className="text-xs text-muted-foreground">Optional until a Figma milestone exists.</p>
          </div>
        </CardContent>
      </Card>

      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold text-primary">Milestones</h2>
          <p className="text-sm text-muted-foreground">
            Each milestone has its own release rule, amount and review window.
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          onClick={() => setMilestones((rows) => [...rows, emptyMilestone(rows.length)])}
        >
          <Plus aria-hidden /> Add milestone
        </Button>
      </div>

      <div className="space-y-4">
        {milestones.map((milestone, index) => {
          const rules = RULES_BY_PROVIDER[milestone.provider];
          return (
            <Card key={milestone.uid} className="border-border">
              <CardHeader className="flex-row items-center justify-between space-y-0 pb-3">
                <CardTitle className="text-base">
                  Milestone {index + 1}
                  <span className="ml-2 text-sm font-normal text-muted-foreground">
                    {formatUsd(
                      Number.isFinite(Number(milestone.amountUsd))
                        ? Math.round(Number(milestone.amountUsd) * 100)
                        : 0
                    )}
                  </span>
                </CardTitle>
                {milestones.length > 1 && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="text-primary"
                    onClick={() =>
                      setMilestones((rows) => rows.filter((row) => row.uid !== milestone.uid))
                    }
                  >
                    <Trash2 aria-hidden /> Remove
                  </Button>
                )}
              </CardHeader>

              <CardContent className="grid gap-4 md:grid-cols-12">
                <div className="space-y-1.5 md:col-span-6">
                  <Label htmlFor={`title-${milestone.uid}`}>Title</Label>
                  <Input
                    id={`title-${milestone.uid}`}
                    value={milestone.title}
                    onChange={(e) => update(milestone.uid, { title: e.target.value })}
                    className={focusRing}
                    required
                  />
                </div>

                <div className="space-y-1.5 md:col-span-3">
                  <Label htmlFor={`amount-${milestone.uid}`}>Amount (USD)</Label>
                  <Input
                    id={`amount-${milestone.uid}`}
                    type="number"
                    min="1"
                    step="0.01"
                    inputMode="decimal"
                    value={milestone.amountUsd}
                    onChange={(e) => update(milestone.uid, { amountUsd: e.target.value })}
                    placeholder="1500"
                    className={focusRing}
                    required
                  />
                </div>

                <div className="space-y-1.5 md:col-span-3">
                  <Label htmlFor={`window-${milestone.uid}`}>Review window (hours)</Label>
                  <Input
                    id={`window-${milestone.uid}`}
                    type="number"
                    min="1"
                    max="720"
                    value={milestone.reviewWindowHours}
                    onChange={(e) => update(milestone.uid, { reviewWindowHours: e.target.value })}
                    className={focusRing}
                    required
                  />
                </div>

                <div className="space-y-1.5 md:col-span-3">
                  <Label htmlFor={`provider-${milestone.uid}`}>Provider</Label>
                  <select
                    id={`provider-${milestone.uid}`}
                    value={milestone.provider}
                    onChange={(e) => changeProvider(milestone.uid, e.target.value as Provider)}
                    className={selectClass}
                  >
                    <option value="github">GitHub</option>
                    <option value="figma">Figma</option>
                  </select>
                </div>

                <div className="space-y-1.5 md:col-span-4">
                  <Label htmlFor={`rule-${milestone.uid}`}>Verification rule</Label>
                  <select
                    id={`rule-${milestone.uid}`}
                    value={milestone.rule}
                    onChange={(e) =>
                      update(milestone.uid, { rule: e.target.value as ProviderRule })
                    }
                    className={selectClass}
                  >
                    {rules.map((rule) => (
                      <option key={rule.value} value={rule.value}>
                        {rule.label}
                      </option>
                    ))}
                  </select>
                </div>

                {milestone.rule === "pr_merged" && (
                  <>
                    <div className="space-y-1.5 md:col-span-3">
                      <Label htmlFor={`branch-${milestone.uid}`}>Target branch</Label>
                      <Input
                        id={`branch-${milestone.uid}`}
                        value={milestone.branch}
                        onChange={(e) => update(milestone.uid, { branch: e.target.value })}
                        placeholder="main"
                        className={focusRing}
                        required
                      />
                    </div>
                    <label
                      htmlFor={`ci-${milestone.uid}`}
                      className="flex items-center gap-2 self-end rounded-md border border-border bg-card px-3 py-2 text-sm md:col-span-2"
                    >
                      <input
                        id={`ci-${milestone.uid}`}
                        type="checkbox"
                        checked={milestone.ciRequired}
                        onChange={(e) => update(milestone.uid, { ciRequired: e.target.checked })}
                        className="h-4 w-4 accent-primary"
                      />
                      CI required
                    </label>
                  </>
                )}

                {milestone.rule === "release_published" && (
                  <div className="space-y-1.5 md:col-span-5">
                    <Label htmlFor={`tag-${milestone.uid}`}>Release title tag</Label>
                    <Input
                      id={`tag-${milestone.uid}`}
                      value={milestone.titleTag}
                      onChange={(e) => update(milestone.uid, { titleTag: e.target.value })}
                      placeholder="v1.0.0"
                      className={focusRing}
                    />
                  </div>
                )}

                {milestone.rule === "page_exists_with_version" && (
                  <>
                    <div className="space-y-1.5 md:col-span-3">
                      <Label htmlFor={`page-${milestone.uid}`}>Figma page name</Label>
                      <Input
                        id={`page-${milestone.uid}`}
                        value={milestone.figmaPageName}
                        onChange={(e) => update(milestone.uid, { figmaPageName: e.target.value })}
                        placeholder="Design System"
                        className={focusRing}
                        required
                      />
                    </div>
                    <div className="space-y-1.5 md:col-span-2">
                      <Label htmlFor={`frames-${milestone.uid}`}>Min frames</Label>
                      <Input
                        id={`frames-${milestone.uid}`}
                        type="number"
                        min="1"
                        value={milestone.minFrames}
                        onChange={(e) => update(milestone.uid, { minFrames: e.target.value })}
                        className={focusRing}
                      />
                    </div>
                  </>
                )}
              </CardContent>
            </Card>
          );
        })}
      </div>

      <Card className="border-primary/20 bg-card">
        <CardContent className="flex flex-col gap-4 py-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-sm text-muted-foreground">Project total</p>
            <p className="text-2xl font-bold tabular-nums text-primary">{formatUsd(totalCents)}</p>
            <p className="text-xs text-muted-foreground">
              Across {milestones.length} milestone{milestones.length === 1 ? "" : "s"}. Funds move
              only after a verification rule passes.
            </p>
          </div>
          <Button type="submit" size="lg" disabled={pending}>
            {pending ? "Creating…" : "Create project & milestones"}
          </Button>
        </CardContent>
      </Card>
    </form>
  );
}
