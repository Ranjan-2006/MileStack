import { redirect } from "next/navigation";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";

/** Sends the signed-in user to the dashboard matching their profile role. */
export default async function DashboardIndex() {
  if (!isSupabaseConfigured()) redirect("/auth/login");

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) redirect("/auth/login?next=/dashboard");

  const { data: profile, error: profileError } = await supabase
    .from("users")
    .select("role")
    .eq("id", user.id)
    .maybeSingle();

  if (profileError) {
    return (
      <main className="container py-10">
        <Alert variant="destructive">
          <AlertTitle>Could not load your account role</AlertTitle>
          <AlertDescription>{profileError.message}</AlertDescription>
        </Alert>
      </main>
    );
  }

  const metadataRole =
    user.user_metadata?.role === "client" ||
    user.user_metadata?.role === "freelancer"
      ? user.user_metadata.role
      : null;
  const role = profile?.role === "client" || profile?.role === "freelancer"
    ? profile.role
    : metadataRole;
  if (!role) {
    return (
      <main className="container py-10">
        <Alert variant="destructive">
          <AlertTitle>Your account role is not set</AlertTitle>
          <AlertDescription>Contact support before accessing a role dashboard.</AlertDescription>
        </Alert>
      </main>
    );
  }
  redirect(role === "client" ? "/dashboard/client" : "/dashboard/freelancer");
}
