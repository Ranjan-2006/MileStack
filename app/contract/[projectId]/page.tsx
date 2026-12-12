import { notFound } from "next/navigation";

import {
  ContractView,
  type FundingAccess,
  type MilestonePaymentReceipt,
} from "@/components/contract/contract-view";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  NOT_CONFIGURED_ERROR,
  SERVICE_ROLE_NOT_CONFIGURED_ERROR,
  isServiceRoleConfigured,
  isSupabaseConfigured,
} from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";
import type { Project, UserRole } from "@/lib/types";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Client agreement — MileStack",
};

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * /contract/[projectId] — shared contract details are public, but funding
 * controls are shown only to the client account eligible to pay.
 */
export default async function ContractPage({
  params,
}: {
  params: Promise<{ projectId: string }>;
}) {
  const { projectId } = await params;

  if (!UUID_RE.test(projectId)) notFound();

  if (!isSupabaseConfigured()) {
    return (
      <main className="container py-14">
        <Alert variant="accent" className="max-w-2xl">
          <AlertTitle>Connect your Supabase project</AlertTitle>
          <AlertDescription>{NOT_CONFIGURED_ERROR}</AlertDescription>
        </Alert>
      </main>
    );
  }

  if (!isServiceRoleConfigured()) {
    return (
      <main className="container py-14">
        <Alert variant="accent" className="max-w-2xl">
          <AlertTitle>Public contracts need the service role key</AlertTitle>
          <AlertDescription>{SERVICE_ROLE_NOT_CONFIGURED_ERROR}</AlertDescription>
        </Alert>
      </main>
    );
  }

  const supabase = createAdminClient();

  const { data, error } = await supabase
    .from("projects")
    .select("*, milestones(*)")
    .eq("id", projectId)
    .maybeSingle();

  if (error) {
    return (
      <main className="container py-14">
        <Alert variant="destructive" className="max-w-2xl">
          <AlertTitle>Could not load this contract</AlertTitle>
          <AlertDescription>{error.message}</AlertDescription>
        </Alert>
      </main>
    );
  }

  if (!data) notFound();

  const project = data as Project & {
    milestones: Project["milestones"];
  };

  const authClient = await createClient();
  const authResult = await authClient.auth.getUser();
  if (
    authResult.error &&
    authResult.error.name !== "AuthSessionMissingError"
  ) {
    return (
      <main className="container py-14">
        <Alert variant="destructive" className="max-w-2xl">
          <AlertTitle>Could not verify your account</AlertTitle>
          <AlertDescription>{authResult.error.message}</AlertDescription>
        </Alert>
      </main>
    );
  }
  const user = authResult.data.user;

  let fundingAccess: FundingAccess = { kind: "login" };
  if (user) {
    const { data: profile, error: profileError } = await authClient
      .from("users")
      .select("role")
      .eq("id", user.id)
      .maybeSingle();

    if (profileError) {
      fundingAccess = { kind: "role-error", message: profileError.message };
    } else {
      const profileRole = profile?.role;
      const role: UserRole | null =
        profileRole === "client" || profileRole === "freelancer"
          ? profileRole
          : null;

      if (!role) {
        fundingAccess = { kind: "role-unset" };
      } else if (role !== "client") {
        fundingAccess = { kind: "role-mismatch", role };
      } else if (project.client_id && project.client_id !== user.id) {
        fundingAccess = {
          kind: "assigned-to-another-client",
          clientEmail: project.client_email,
        };
      } else if (
        !project.client_id &&
        project.client_email &&
        project.client_email.trim().toLowerCase() !==
          (user.email ?? "").trim().toLowerCase()
      ) {
        fundingAccess = {
          kind: "invite-email-mismatch",
          invitedEmail: project.client_email,
          accountEmail: user.email ?? "",
        };
      } else if (!user.email) {
        fundingAccess = { kind: "email-required" };
      } else {
        fundingAccess = { kind: "ready" };
      }
    }
  }

  const [freelancerResult, clientResult] = await Promise.all([
    supabase
      .from("users")
      .select("full_name, email")
      .eq("id", project.freelancer_id)
      .maybeSingle(),
    project.client_id
      ? supabase
          .from("users")
          .select("full_name, email")
          .eq("id", project.client_id)
          .maybeSingle()
      : Promise.resolve({ data: null, error: null }),
  ]);

  // Keep the latest escrow receipt available from the shared contract link.
  const milestoneIds = (project.milestones ?? [])
    .map((m) => m?.id)
    .filter((id): id is string => Boolean(id));
  const escrowByMilestone: Record<string, MilestonePaymentReceipt> = {};
  if (milestoneIds.length > 0) {
    const { data: escrowRows } = await supabase
      .from("escrow_transactions")
      .select(
        "milestone_id, razorpay_order_id, razorpay_payment_id, amount, status, created_at"
      )
      .in("milestone_id", milestoneIds)
      .order("created_at", { ascending: false });

    for (const row of escrowRows ?? []) {
      if (escrowByMilestone[row.milestone_id]) continue; // newest first
      escrowByMilestone[row.milestone_id] = {
        paymentId: row.razorpay_payment_id,
        orderId: row.razorpay_order_id,
        amount: Number(row.amount),
        status: row.status as MilestonePaymentReceipt["status"],
        paidAt: row.created_at,
      };
    }
  }

  return (
    <ContractView
      project={project}
      freelancer={
        freelancerResult.data
          ? {
              full_name: freelancerResult.data.full_name,
              email: freelancerResult.data.email,
            }
          : null
      }
      client={
        clientResult.data
          ? {
              full_name: clientResult.data.full_name,
              email: clientResult.data.email,
            }
          : null
      }
      escrowByMilestone={escrowByMilestone}
      fundingAccess={fundingAccess}
      razorpayTestMode={(process.env.RAZORPAY_KEY_ID ?? "").startsWith("rzp_test_")}
    />
  );
}
