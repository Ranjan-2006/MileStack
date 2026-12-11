import { NextResponse, type NextRequest } from "next/server";

import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";

/** Exchanges the OAuth code for a session, then routes the user by role. */
export async function GET(request: NextRequest) {
  const { searchParams, origin: reqOrigin } = new URL(request.url);
  const code = searchParams.get("code");
  const next = searchParams.get("next");
  const safeNext =
    next && next.startsWith("/") && !next.startsWith("//") ? next : "/dashboard";
  const errorParam = searchParams.get("error");

  if (errorParam) {
    return NextResponse.redirect(
      `${reqOrigin}/auth/login?error=${encodeURIComponent(errorParam)}`
    );
  }

  if (!isSupabaseConfigured()) {
    return NextResponse.redirect(`${reqOrigin}/auth/login`);
  }

  if (code) {
    const supabase = await createClient();
    const { data, error } = await supabase.auth.exchangeCodeForSession(code);

    if (!error) {
      const requested = searchParams.get("role");
      const requestedRole =
        requested === "client" || requested === "freelancer" ? requested : null;
      let profileSyncFailed = false;

      if (data.user) {
        let canWriteRole = true;
        if (
          requestedRole &&
          data.user.user_metadata?.role !== requestedRole
        ) {
          const { error: metadataError } = await supabase.auth.updateUser({
            data: { role: requestedRole },
          });
          if (metadataError) {
            canWriteRole = false;
            profileSyncFailed = true;
            console.error("[auth/callback] role metadata update failed:", metadataError);
          }
        }

        const { data: profile, error: profileError } = await supabase
          .from("users")
          .select("full_name")
          .eq("id", data.user.id)
          .maybeSingle();

        if (profileError) {
          profileSyncFailed = true;
          console.error("[auth/callback] profile lookup failed:", profileError);
        } else {
          const metadataName =
            typeof data.user.user_metadata?.full_name === "string"
              ? data.user.user_metadata.full_name.trim()
              : typeof data.user.user_metadata?.name === "string"
                ? data.user.user_metadata.name.trim()
                : "";
          const updates: { role?: string; full_name?: string } = {};

          if (requestedRole && canWriteRole) updates.role = requestedRole;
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
            }
          }
        }
      }

      const role =
        requestedRole ??
        (data.user?.user_metadata?.role === "client" ||
        data.user?.user_metadata?.role === "freelancer"
          ? data.user.user_metadata.role
          : undefined);
      const destination =
        safeNext !== "/dashboard"
          ? safeNext
          : role === "client"
            ? "/dashboard/client"
            : "/dashboard/freelancer";
      const target = new URL(destination, reqOrigin);
      if (profileSyncFailed) target.searchParams.set("profileSync", "failed");
      return NextResponse.redirect(target);
    }
  }

  return NextResponse.redirect(
    `${reqOrigin}/auth/login?error=${encodeURIComponent("Could not complete sign-in.")}`
  );
}
