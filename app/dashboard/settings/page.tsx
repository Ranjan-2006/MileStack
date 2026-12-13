import { redirect } from "next/navigation";

import { ProfileSettingsForm } from "@/components/dashboard/profile-settings-form";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Settings — MileStack",
};

/**
 * /dashboard/settings — contact + payout profile details. Simulated payouts
 * do not use the saved UPI ID or send money to an external account.
 */
export default async function SettingsPage() {
  if (!isSupabaseConfigured()) {
    return (
      <main className="container py-14">
        <Alert variant="accent" className="max-w-2xl">
          <AlertTitle>Connect your Supabase project</AlertTitle>
          <AlertDescription>
            Set <code className="font-mono">.env.local</code> from{" "}
            <code className="font-mono">.env.example</code> to load your
            profile.
          </AlertDescription>
        </Alert>
      </main>
    );
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) redirect("/auth/login?next=/dashboard/settings");

  const { data: profile } = await supabase
    .from("users")
    .select("email, role, full_name, github_username, upi_id")
    .eq("id", user.id)
    .maybeSingle();

  return (
    <main className="container max-w-3xl space-y-6 py-8">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Settings</h1>
        <p className="mt-1 text-foreground/70">
          Your contact details and payout profile.
        </p>
      </div>

      <Card className="border-primary/15">
        <CardHeader>
          <CardTitle>Payout &amp; profile</CardTitle>
          <CardDescription>
            Payouts are simulated for testing and recorded in your dashboard.
            No money is sent to the UPI ID below.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ProfileSettingsForm
            email={profile?.email ?? user.email ?? ""}
            role={profile?.role ?? (user.user_metadata?.role as string) ?? null}
            fullName={profile?.full_name ?? ""}
            githubUsername={profile?.github_username ?? ""}
            upiId={profile?.upi_id ?? ""}
          />
        </CardContent>
      </Card>

      <Card className="border-accent/20 bg-accent/5">
        <CardHeader>
          <CardTitle className="text-base">How payouts work</CardTitle>
        </CardHeader>
        <CardContent className="text-sm text-foreground/75">
          <ul className="list-disc space-y-1.5 pl-5">
            <li>
              Use Razorpay test mode to exercise the deposit flow without
              charging real money.
            </li>
            <li>
              On approval (or auto-release), MileStack records a simulated
              payout in the app ledger. It does not call a transfer API or
              send funds to a bank or UPI account.
            </li>
            <li>
              The dashboard labels each simulated payout and shows its
              reference and amount; simulated releases require a Razorpay
              test-mode key.
            </li>
          </ul>
        </CardContent>
      </Card>
    </main>
  );
}
