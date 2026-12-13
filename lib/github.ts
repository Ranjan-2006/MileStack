import { createHmac, sign as signRsa, timingSafeEqual } from "node:crypto";

export const GITHUB_REVIEW_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * GitHub helpers for the dispute-resolution interface.
 *
 * The webhook route (app/api/webhooks/github) owns signature verification;
 * this module owns REST reads: PR metadata + the unified diff of its changed
 * files, parsed into hunks so the admin page can render a true side-by-side
 * view (before | after) without a diff library.
 *
 * PR checks use a GitHub App installation token when a webhook has recorded
 * the installation ID. Public repos can fall back to unauthenticated access;
 * GITHUB_TOKEN remains optional for legacy/private-repo diff reads.
 */

export function verifyGitHubSignature(rawBody: string, header: string | null) {
  const secret = process.env.GITHUB_WEBHOOK_SECRET;
  if (!secret || !header) return false;
  const expected = `sha256=${createHmac("sha256", secret).update(rawBody).digest("hex")}`;
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(header, "utf8");
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

const GITHUB_API = "https://api.github.com";

function githubHeaders(token = process.env.GITHUB_TOKEN): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
    "User-Agent": "milestack-dispute-view",
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

export function createGitHubAppJwt(): string {
  const appId = process.env.GITHUB_APP_ID;
  const configuredPrivateKey = process.env.GITHUB_APP_PRIVATE_KEY;
  if (!appId || !configuredPrivateKey) {
    throw new Error(
      "GitHub App authentication needs GITHUB_APP_ID and GITHUB_APP_PRIVATE_KEY."
    );
  }

  const privateKey = configuredPrivateKey.replace(/\\n/g, "\n");
  const now = Math.floor(Date.now() / 1000);
  const encodedHeader = Buffer.from(
    JSON.stringify({ alg: "RS256", typ: "JWT" })
  ).toString("base64url");
  const encodedPayload = Buffer.from(
    JSON.stringify({ iat: now - 60, exp: now + 9 * 60, iss: appId })
  ).toString("base64url");
  const unsignedToken = `${encodedHeader}.${encodedPayload}`;

  try {
    const signature = signRsa(
      "RSA-SHA256",
      Buffer.from(unsignedToken),
      privateKey
    ).toString("base64url");
    return `${unsignedToken}.${signature}`;
  } catch (error) {
    throw new Error(
      `Could not sign a GitHub App JWT: ${
        error instanceof Error ? error.message : "invalid private key"
      }`
    );
  }
}

export async function createGitHubInstallationToken(
  installationId: number
): Promise<string> {
  if (!Number.isSafeInteger(installationId) || installationId < 1) {
    throw new Error("The stored GitHub App installation ID is invalid.");
  }

  const response = await fetch(
    `${GITHUB_API}/app/installations/${installationId}/access_tokens`,
    {
      method: "POST",
      headers: {
        Accept: "application/vnd.github+json",
        Authorization: `Bearer ${createGitHubAppJwt()}`,
        "X-GitHub-Api-Version": "2022-11-28",
        "User-Agent": "milestack-github-app",
      },
      cache: "no-store",
    }
  );
  if (!response.ok) {
    const details = (await response.text()).slice(0, 300);
    throw new Error(
      `GitHub App could not create an installation token (${response.status})${
        details ? `: ${details}` : "."
      }`
    );
  }

  let payload: { token?: unknown };
  try {
    payload = await response.json();
  } catch {
    throw new Error("GitHub returned an invalid installation-token response.");
  }
  if (typeof payload.token !== "string" || !payload.token) {
    throw new Error("GitHub did not return an installation access token.");
  }
  return payload.token;
}

export interface GitHubRepository {
  id: number;
  full_name: string;
  owner: string;
  name: string;
  private: boolean;
  default_branch: string | null;
  html_url: string;
}

export interface GitHubInstallation {
  id: number;
  account_login: string | null;
  account_type: string | null;
  repository_selection: string | null;
  suspended_at: string | null;
}

export async function fetchGitHubInstallation(
  installationId: number
): Promise<GitHubInstallation> {
  if (!Number.isSafeInteger(installationId) || installationId < 1) {
    throw new Error("The GitHub App installation ID is invalid.");
  }

  const response = await fetch(
    `${GITHUB_API}/app/installations/${installationId}`,
    {
      headers: {
        Accept: "application/vnd.github+json",
        Authorization: `Bearer ${createGitHubAppJwt()}`,
        "X-GitHub-Api-Version": "2022-11-28",
        "User-Agent": "milestack-github-app",
      },
      cache: "no-store",
    }
  );
  if (!response.ok) {
    const details = (await response.text()).slice(0, 300);
    throw new Error(
      `GitHub App installation could not be verified (${response.status})${
        details ? `: ${details}` : "."
      }`
    );
  }

  const payload = await response.json();
  return {
    id: Number(payload.id),
    account_login:
      typeof payload.account?.login === "string" ? payload.account.login : null,
    account_type:
      typeof payload.account?.type === "string" ? payload.account.type : null,
    repository_selection:
      typeof payload.repository_selection === "string"
        ? payload.repository_selection
        : null,
    suspended_at:
      typeof payload.suspended_at === "string" ? payload.suspended_at : null,
  };
}

export async function fetchGitHubRepositories(
  installationId: number
): Promise<GitHubRepository[]> {
  const token = await createGitHubInstallationToken(installationId);
  const repositories: GitHubRepository[] = [];
  let page = 1;

  while (page <= 20) {
    const response = await fetch(
      `${GITHUB_API}/installation/repositories?per_page=100&page=${page}`,
      { headers: githubHeaders(token), cache: "no-store" }
    );
    if (!response.ok) {
      const details = (await response.text()).slice(0, 300);
      throw new Error(
        `GitHub repositories could not be loaded (${response.status})${
          details ? `: ${details}` : "."
        }`
      );
    }

    const payload = await response.json();
    const rows = Array.isArray(payload.repositories) ? payload.repositories : [];
    for (const repo of rows) {
      if (
        typeof repo.id !== "number" ||
        typeof repo.full_name !== "string" ||
        typeof repo.name !== "string"
      ) {
        continue;
      }
      const owner =
        typeof repo.owner?.login === "string"
          ? repo.owner.login
          : repo.full_name.split("/")[0] ?? "";
      repositories.push({
        id: repo.id,
        full_name: repo.full_name,
        owner,
        name: repo.name,
        private: repo.private === true,
        default_branch:
          typeof repo.default_branch === "string" ? repo.default_branch : null,
        html_url:
          typeof repo.html_url === "string" ? repo.html_url : "",
      });
    }

    const next =
      typeof payload.total_count === "number" && repositories.length < payload.total_count;
    if (!next || rows.length === 0) break;
    page += 1;
  }

  repositories.sort((a, b) => a.full_name.localeCompare(b.full_name));
  return repositories;
}

export interface PullRequestMeta {
  number: number;
  title: string;
  state: string;
  merged: boolean;
  author: string | null;
  baseRef: string | null;
  headRef: string | null;
  changedFiles: number;
  additions: number;
  deletions: number;
  url: string;
  /** Null when the PR can't be read (private repo without a token, 404…). */
  error?: string;
}

export async function fetchPullRequestMeta(input: {
  owner: string;
  repo: string;
  number: number;
  installationId?: number | null;
}): Promise<PullRequestMeta | null> {
  const token =
    input.installationId == null
      ? process.env.GITHUB_TOKEN
      : await createGitHubInstallationToken(input.installationId);

  try {
    const res = await fetch(
      `${GITHUB_API}/repos/${encodeURIComponent(input.owner)}/${encodeURIComponent(
        input.repo
      )}/pulls/${input.number}`,
      { headers: githubHeaders(token), cache: "no-store" }
    );
    if (!res.ok) return null;
    const pr = await res.json();
    return {
      number: pr.number,
      title: pr.title ?? "",
      state: pr.state ?? "unknown",
      merged: pr.merged === true,
      author: pr.user?.login ?? null,
      baseRef: pr.base?.ref ?? null,
      headRef: pr.head?.ref ?? null,
      changedFiles: pr.changed_files ?? 0,
      additions: pr.additions ?? 0,
      deletions: pr.deletions ?? 0,
      url: pr.html_url ?? "",
    };
  } catch {
    return null;
  }
}

/* ------------------------------------------------------------------ *
 * Unified-diff parsing (enough of the format for side-by-side render)
 * ------------------------------------------------------------------ */

export type DiffLineType = "context" | "add" | "del" | "meta";

export interface DiffLine {
  type: DiffLineType;
  /** Line content WITHOUT the +/-/space prefix. */
  text: string;
  oldNo: number | null;
  newNo: number | null;
}

export interface DiffHunk {
  header: string;
  oldStart: number;
  newStart: number;
  lines: DiffLine[];
}

export interface DiffFile {
  filename: string;
  previousFilename: string | null;
  status: "added" | "removed" | "modified" | "renamed" | "changed";
  additions: number;
  deletions: number;
  patch: string | null;
  hunks: DiffHunk[];
}

const HUNK_RE = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/;

/**
 * Parses a GitHub unified diff (`patch` field) into numbered hunks. Binary
 * files and >300KB diffs arrive without a patch — callers get an empty hunks
 * array and can show a fallback link.
 */
export function parseUnifiedDiff(patch: string | null): DiffHunk[] {
  if (!patch) return [];
  const hunks: DiffHunk[] = [];
  let current: DiffHunk | null = null;
  let oldNo = 0;
  let newNo = 0;

  for (const raw of patch.split("\n")) {
    const headerMatch = HUNK_RE.exec(raw);
    if (headerMatch) {
      oldNo = parseInt(headerMatch[1], 10);
      newNo = parseInt(headerMatch[3], 10);
      current = {
        header: raw,
        oldStart: oldNo,
        newStart: newNo,
        lines: [],
      };
      hunks.push(current);
      continue;
    }
    if (!current) continue;

    const marker = raw.charAt(0);
    const text = raw.slice(1);
    if (marker === "+") {
      current.lines.push({ type: "add", text, oldNo: null, newNo });
      newNo += 1;
    } else if (marker === "-") {
      current.lines.push({ type: "del", text, oldNo, newNo: null });
      oldNo += 1;
    } else if (marker === "\\") {
      // "\ No newline at end of file"
      current.lines.push({ type: "meta", text: raw, oldNo: null, newNo: null });
    } else {
      // Context line (leading space, or empty tail line).
      current.lines.push({
        type: "context",
        text: raw.startsWith(" ") ? text : raw,
        oldNo,
        newNo,
      });
      oldNo += 1;
      newNo += 1;
    }
  }
  return hunks;
}

/**
 * Full diff payload for the dispute viewer: PR metadata plus every changed
 * file with parsed hunks. `truncated` marks the case where GitHub withheld a
 * patch (binary/large files) — the UI links out to github.com instead.
 */
export async function fetchPullRequestDiff(input: {
  owner: string;
  repo: string;
  number: number;
  installationId?: number | null;
}): Promise<DiffFile[]> {
  const token =
    input.installationId == null
      ? process.env.GITHUB_TOKEN
      : await createGitHubInstallationToken(input.installationId);
  const res = await fetch(
    `${GITHUB_API}/repos/${encodeURIComponent(input.owner)}/${encodeURIComponent(
      input.repo
    )}/pulls/${input.number}/files?per_page=100`,
    { headers: githubHeaders(token), cache: "no-store" }
  );
  if (!res.ok) {
    throw new Error(
      res.status === 404
        ? "GitHub returned 404 for this pull request (private repo? set GITHUB_TOKEN)."
        : res.status === 403 || res.status === 429
          ? "GitHub rate limit reached — try again shortly or set GITHUB_TOKEN."
          : `GitHub API error (HTTP ${res.status}).`
    );
  }

  const files = (await res.json()) as Array<{
    filename: string;
    previous_filename?: string;
    status: string;
    additions: number;
    deletions: number;
    patch?: string;
  }>;

  return files.map((f) => ({
    filename: f.filename,
    previousFilename: f.previous_filename ?? null,
    status: (["added", "removed", "renamed", "modified"].includes(f.status)
      ? f.status
      : "changed") as DiffFile["status"],
    additions: f.additions ?? 0,
    deletions: f.deletions ?? 0,
    patch: f.patch ?? null,
    hunks: parseUnifiedDiff(f.patch ?? null),
  }));
}
