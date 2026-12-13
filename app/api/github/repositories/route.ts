import { NextResponse } from "next/server";

import { fetchGitHubRepositories } from "@/lib/github";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Not authenticated." }, { status: 401 });
  }

  const url = new URL(request.url);
  const requestedInstallation = Number(url.searchParams.get("installation_id"));
  const admin = createAdminClient();
  let query = admin
    .from("github_app_installations")
    .select("installation_id")
    .eq("user_id", user.id)
    .is("suspended_at", null);

  if (Number.isSafeInteger(requestedInstallation) && requestedInstallation > 0) {
    query = query.eq("installation_id", requestedInstallation);
  }

  const { data: mappings, error } = await query;
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const repositories: Array<Record<string, unknown> & { id: number; full_name: string }> = [];
  const installations: Array<{ id: number; accountLogin: string | null }> = [];
  for (const mapping of mappings ?? []) {
    const installationId = Number(mapping.installation_id);
    try {
      const rows = await fetchGitHubRepositories(installationId);
      repositories.push(
        ...rows.map((repository) => ({
          ...repository,
          installationId,
        }))
      );
      installations.push({
        id: installationId,
        accountLogin: null,
      });
    } catch (error) {
      console.error("[github/repositories] installation error:", {
        installationId,
        error,
      });
    }
  }

  const uniqueRepositories = Array.from(
    new Map(repositories.map((repository) => [repository.id, repository])).values()
  ).sort((a, b) => a.full_name.localeCompare(b.full_name));

  return NextResponse.json({
    installations,
    repositories: uniqueRepositories,
  });
}
