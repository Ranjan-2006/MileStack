import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";

import { fetchGitHubInstallation } from "@/lib/github";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

function stateSecret() {
  return (
    process.env.GITHUB_INSTALL_STATE_SECRET ||
    process.env.GITHUB_WEBHOOK_SECRET ||
    ""
  );
}

export async function GET(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.redirect(new URL("/auth/login", request.url));
  }

  const cookieStore = await cookies();
  const savedState = cookieStore.get("milestack_github_install_state")?.value;
  const returnTo =
    cookieStore.get("milestack_github_install_return")?.value ?? "/projects/new";
  const url = new URL(request.url);
  const providedState = url.searchParams.get("state");
  const installationId = Number(url.searchParams.get("installation_id"));

  if (
    !savedState ||
    !providedState ||
    !Number.isSafeInteger(installationId) ||
    installationId < 1 ||
    providedState !== savedState
  ) {
    return NextResponse.redirect(
      new URL(
        `${returnTo}?github=error&github_error=invalid_install`,
        request.url
      )
    );
  }

  const secret = stateSecret();
  if (!secret) {
    return NextResponse.redirect(
      new URL(`${returnTo}?github=error&github_error=not_configured`, request.url)
    );
  }

  const [nonce, signature] = savedState.split(".");
  const expected = createHmac("sha256", secret)
    .update(`${nonce}:${user.id}:${returnTo}`)
    .digest("base64url");
  const actualBuffer = Buffer.from(signature ?? "", "utf8");
  const expectedBuffer = Buffer.from(expected, "utf8");
  if (
    actualBuffer.length !== expectedBuffer.length ||
    !timingSafeEqual(actualBuffer, expectedBuffer)
  ) {
    return NextResponse.redirect(
      new URL(
        `${returnTo}?github=error&github_error=invalid_install`,
        request.url
      )
    );
  }

  try {
    const installation = await fetchGitHubInstallation(installationId);
    if (installation.suspended_at) {
      throw new Error("That GitHub App installation is suspended.");
    }
    const admin = createAdminClient();
    const { error } = await admin.from("github_app_installations").upsert(
      {
        user_id: user.id,
        installation_id: installationId,
        account_login: installation.account_login,
        account_type: installation.account_type,
        repository_selection: installation.repository_selection,
        suspended_at: installation.suspended_at,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "user_id,installation_id" }
    );
    if (error) throw error;

    cookieStore.delete("milestack_github_install_state");
    cookieStore.delete("milestack_github_install_return");

    const separator = returnTo.includes("?") ? "&" : "?";
    return NextResponse.redirect(
      new URL(
        `${returnTo}${separator}github=connected&open_github_picker=1&installation_id=${installationId}`,
        request.url
      )
    );
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Could not verify the installation.";
    return NextResponse.redirect(
      new URL(
        `${returnTo}?github=error&github_error=${encodeURIComponent(message)}`,
        request.url
      )
    );
  }
}
