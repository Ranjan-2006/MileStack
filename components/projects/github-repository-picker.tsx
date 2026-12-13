"use client";

import { useEffect, useMemo, useState } from "react";
import { Github, RefreshCw, Search, X } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

interface Repository {
  id: number;
  full_name: string;
  owner: string;
  name: string;
  private: boolean;
  default_branch: string | null;
  html_url: string;
  installationId: number;
}

export interface SelectedGitHubRepository {
  owner: string;
  name: string;
  installationId: number | null;
  private: boolean;
  htmlUrl: string;
  defaultBranch: string | null;
}

interface GitHubRepositoryPickerProps {
  onSelect: (repository: SelectedGitHubRepository) => void;
  onBeforeConnect?: () => boolean;
  returnTo?: "/projects/new" | "/dashboard" | "/dashboard/client" | "/dashboard/freelancer";
  triggerClassName?: string;
  buttonLabel?: string;
}

export function GitHubRepositoryPicker({
  onSelect,
  onBeforeConnect,
  returnTo = "/projects/new",
  triggerClassName,
  buttonLabel = "Select from GitHub",
}: GitHubRepositoryPickerProps) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [repositories, setRepositories] = useState<Repository[]>([]);
  const [search, setSearch] = useState("");
  const [error, setError] = useState<string | null>(null);

  async function loadRepositories() {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch("/api/github/repositories", {
        cache: "no-store",
      });
      const payload = await response.json();
      if (!response.ok) {
        throw new Error(payload.error || "Could not load repositories.");
      }
      setRepositories(Array.isArray(payload.repositories) ? payload.repositories : []);
    } catch (loadError) {
      setError(
        loadError instanceof Error
          ? loadError.message
          : "Could not load repositories."
      );
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (!open) return;
    void loadRepositories();
  }, [open]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("open_github_picker") === "1") {
      setOpen(true);
      params.delete("open_github_picker");
      params.delete("github");
      params.delete("installation_id");
      const query = params.toString();
      window.history.replaceState(
        window.history.state,
        "",
        `${window.location.pathname}${query ? `?${query}` : ""}${window.location.hash}`
      );
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open]);

  const filtered = useMemo(() => {
    const needle = search.trim().toLowerCase();
    if (!needle) return repositories;
    return repositories.filter(
      (repository) =>
        repository.full_name.toLowerCase().includes(needle) ||
        repository.owner.toLowerCase().includes(needle) ||
        repository.name.toLowerCase().includes(needle)
    );
  }, [repositories, search]);

  function connect() {
    if (onBeforeConnect && !onBeforeConnect()) return;
    window.location.href =
      `/api/github/connect?returnTo=${encodeURIComponent(returnTo)}`;
  }

  function selectRepository(repository: Repository) {
    onSelect({
      owner: repository.owner,
      name: repository.name,
      installationId: repository.installationId,
      private: repository.private,
      htmlUrl: repository.html_url,
      defaultBranch: repository.default_branch,
    });
    setOpen(false);
  }

  return (
    <>
      <Button
        type="button"
        variant="outline"
        size="sm"
        className={triggerClassName}
        onClick={() => setOpen(true)}
      >
        <Github aria-hidden />
        {buttonLabel}
      </Button>

      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setOpen(false);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="github-repository-picker-title"
            className="max-h-[85vh] w-full max-w-xl overflow-hidden rounded-lg border border-primary/20 bg-background shadow-xl"
          >
            <div className="flex items-center justify-between border-b px-5 py-4">
              <div>
                <h2
                  id="github-repository-picker-title"
                  className="font-semibold"
                >
                  Select a GitHub repository
                </h2>
                <p className="mt-1 text-xs text-muted-foreground">
                  Public and private repositories available to your GitHub App installation.
                </p>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label="Close repository picker"
                onClick={() => setOpen(false)}
              >
                <X aria-hidden />
              </Button>
            </div>

            <div className="space-y-3 p-5">
              <Button type="button" variant="accent" onClick={connect}>
                <Github aria-hidden />
                Connect GitHub / Configure repositories
              </Button>

              <div className="flex gap-2">
                <div className="relative flex-1">
                  <Search
                    aria-hidden
                    className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                  />
                  <Input
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                    placeholder="Search repositories"
                    className="pl-9"
                  />
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  aria-label="Refresh repositories"
                  disabled={loading}
                  onClick={() => void loadRepositories()}
                >
                  <RefreshCw
                    aria-hidden
                    className={loading ? "animate-spin" : ""}
                  />
                </Button>
              </div>

              {error && (
                <p role="alert" className="text-sm text-destructive">
                  {error}
                </p>
              )}

              <div className="max-h-[48vh] space-y-2 overflow-y-auto">
                {loading ? (
                  <p className="py-8 text-center text-sm text-muted-foreground">
                    Loading repositories…
                  </p>
                ) : filtered.length === 0 ? (
                  <p className="py-8 text-center text-sm text-muted-foreground">
                    {repositories.length === 0
                      ? "No repositories found. Connect GitHub and grant repository access."
                      : "No repositories match your search."}
                  </p>
                ) : (
                  filtered.map((repository) => (
                    <button
                      type="button"
                      key={repository.id}
                      onClick={() => selectRepository(repository)}
                      className="flex w-full items-center justify-between gap-3 rounded-md border border-border px-3 py-3 text-left transition-colors hover:border-accent/60 hover:bg-accent/5"
                    >
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-medium">
                          {repository.full_name}
                        </span>
                        {repository.default_branch && (
                          <span className="mt-1 block text-xs text-muted-foreground">
                            Default branch: {repository.default_branch}
                          </span>
                        )}
                      </span>
                      <Badge variant={repository.private ? "secondary" : "outline"}>
                        {repository.private ? "Private" : "Public"}
                      </Badge>
                    </button>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
