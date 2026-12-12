import { NextResponse, type NextRequest } from "next/server";

import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";

type UserRole = "client" | "freelancer";

function isUserRole(value: unknown): value is UserRole {
  return value === "client" || value === "freelancer";
}

function roleFromDestination(destination: string): UserRole | null {
  const path = destination.split(/[?#]/, 1)[0];
  if (path === "/dashboard/client" || path.startsWith("/dashboard/client/")) {
    return "client";
  }
  if (path === "/dashboard/freelancer" || path.startsWith("/dashboard/freelancer/")) {
    return "freelancer";
  }
  return null;
}

function redirectFromCallback(url: string) {
  const response = NextResponse.redirect(url);
  response.cookies.delete("milestack_oauth_signup");
  return response;
}

/** Exchanges the OAuth code for a session, then routes the user by role. */
export async function GET(request: NextRequest) {
  const { searchParams, origin: reqOrigin } = new URL(request.url);
  const code = searchParams.get("code");
  const next = searchParams.get("next");
  const safeNext =
    next && next.startsWith("/") && !next.startsWith("//") ? next : "/dashboard";
  const errorParam = searchParams.get("error");

  if (errorParam) {
    return redirectFromCallback(
      `${reqOrigin}/auth/login?error=${encodeURIComponent(errorParam)}`
    );
  }

  if (!isSupabaseConfigured()) {
    return redirectFromCallback(`${reqOrigin}/auth/login`);
  }

  if (code) {
    const supabase = await createClient();
    const { data, error } = await supabase.auth.exchangeCodeForSession(code);

    if (!error) {
      const requested = searchParams.get("role");
      const requestedRole =
        isUserRole(requested) ? requested : null;
      const intent = searchParams.get("intent");
      const signupContext = request.cookies.get("milestack_oauth_signup")?.value ?? "";
      const [cookieRole, cookieStartedAt] = signupContext.split(":");
      const parsedSignupStartedAt = /^\d+$/.test(cookieStartedAt)
        ? Number(cookieStartedAt)
        : Number.NaN;
      const signupStartedAt =
        intent === "signup" &&
        isUserRole(cookieRole) &&
        cookieRole === requestedRole &&
        Number.isSafeInteger(parsedSignupStartedAt) &&
        Date.now() >= parsedSignupStartedAt &&
        Date.now() - parsedSignupStartedAt < 10 * 60 * 1000
          ? parsedSignupStartedAt
          : Number.NaN;
      let profileSyncFailed = false;
      let roleMismatch = false;
      let accountRole: UserRole | null = null;

      if (data.user) {
        const { data: profile, error: profileError } = await supabase
          .from("users")
          .select("full_name, role, created_at")
          .eq("id", data.user.id)
          .maybeSingle();

        if (profileError) {
          profileSyncFailed = true;
          console.error("[auth/callback] profile lookup failed:", profileError);
        } else {
          const createdAt = Date.parse(data.user.created_at);
          const isNewAccount =
            requestedRole !== null &&
            Number.isFinite(signupStartedAt) &&
            createdAt >= signupStartedAt - 10_000 &&
            Number.isFinite(createdAt) &&
            createdAt <= Date.now();
          const existingRole = isUserRole(profile?.role)
            ? profile.role
            : isUserRole(data.user.user_metadata?.role)
              ? data.user.user_metadata.role
              : null;

          if (isNewAccount && requestedRole) {
            const { error: metadataError } = await supabase.auth.updateUser({
              data: { role: requestedRole },
            });
            if (metadataError) {
              profileSyncFailed = true;
              console.error("[auth/callback] role metadata update failed:", metadataError);
            } else {
              accountRole = requestedRole;
            }
          } else {
            accountRole = existingRole;
            roleMismatch = Boolean(
              requestedRole && existingRole && requestedRole !== existingRole
            );
          }

          const metadataName =
            typeof data.user.user_metadata?.full_name === "string"
              ? data.user.user_metadata.full_name.trim()
              : typeof data.user.user_metadata?.name === "string"
                ? data.user.user_metadata.name.trim()
                : "";
          const updates: { role?: string; full_name?: string } = {};

          if (isNewAccount && requestedRole && accountRole === requestedRole) {
            updates.role = requestedRole;
          }
          if (!profile?.full_name && metadataName) {
            updates.full_name = metadataName;
          }

          if (Object.keys(updates).length > 0) {
            const { error: updateError } = await supabase
              .from("users")
              .update(updates)
              .eq("id", data.user.id);
            if (updateError) {
              profileSyncFailed = true;
              console.error("[auth/callback] profile update failed:", updateError);
              if (isUserRole(profile?.role)) {
                accountRole = profile.role;
                roleMismatch = Boolean(
                  requestedRole && requestedRole !== profile.role
                );
              }
            }
          }

          if (!accountRole) {
            accountRole = isUserRole(data.user.user_metadata?.role)
              ? data.user.user_metadata.role
              : null;
          }
        }
      }

      if (!accountRole && isUserRole(data.user?.user_metadata?.role)) {
        accountRole = data.user.user_metadata.role;
      }
      if (requestedRole && accountRole && requestedRole !== accountRole) {
        roleMismatch = true;
      }
      const role = accountRole;
      const nextRole = roleFromDestination(safeNext);
      const destination =
        role && safeNext !== "/dashboard" && (!nextRole || nextRole === role)
          ? safeNext
          : role === "client"
            ? "/dashboard/client"
            : role === "freelancer"
              ? "/dashboard/freelancer"
              : "/dashboard";
      const target = new URL(destination, reqOrigin);
      if (profileSyncFailed) target.searchParams.set("profileSync", "failed");
      if (roleMismatch && requestedRole) {
        target.searchParams.set("roleMismatch", "1");
        target.searchParams.set("requestedRole", requestedRole);
      }
      return redirectFromCallback(target.toString());
    }
  }

  return redirectFromCallback(
    `${reqOrigin}/auth/login?error=${encodeURIComponent("Could not complete sign-in.")}`
  );
}
