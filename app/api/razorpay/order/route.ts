import { NextResponse } from "next/server";

import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import {
  SERVICE_ROLE_NOT_CONFIGURED_ERROR,
  isServiceRoleConfigured,
  isSupabaseConfigured,
  NOT_CONFIGURED_ERROR,
} from "@/lib/supabase/env";
import {
  RAZORPAY_NOT_CONFIGURED_ERROR,
  RazorpayError,
  createRazorpayOrder,
  isRazorpayConfigured,
} from "@/lib/razorpay";

export const runtime = "nodejs";

/** Razorpay key id (public by design — Checkout needs it in the browser). */
function razorpayKeyId() {
  return process.env.RAZORPAY_KEY_ID ?? "";
}

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Creates an order for a pending milestone after authenticating its client. */
export async function POST(request: Request) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ error: NOT_CONFIGURED_ERROR }, { status: 503 });
  }
  if (!isServiceRoleConfigured()) {
    return NextResponse.json(
      { error: SERVICE_ROLE_NOT_CONFIGURED_ERROR },
      { status: 503 }
    );
  }
  if (!isRazorpayConfigured()) {
    return NextResponse.json(
      { error: RAZORPAY_NOT_CONFIGURED_ERROR },
      { status: 503 }
    );
  }

  const authClient = await createClient();
  const {
    data: { user },
    error: authError,
  } = await authClient.auth.getUser();
  if (authError) {
    return NextResponse.json(
      { error: "Could not verify your sign-in." },
      { status: 401 }
    );
  }
  if (!user) {
    return NextResponse.json(
      { error: "Sign in with a client account before funding a milestone." },
      { status: 401 }
    );
  }

  const { data: profile, error: profileError } = await authClient
    .from("users")
    .select("role")
    .eq("id", user.id)
    .maybeSingle();
  if (profileError) {
    return NextResponse.json({ error: profileError.message }, { status: 500 });
  }
  if (profile?.role !== "client") {
    return NextResponse.json(
      { error: "Only a client account can fund project milestones." },
      { status: 403 }
    );
  }
  const payerEmail = user.email?.trim().toLowerCase();
  if (!payerEmail) {
    return NextResponse.json(
      { error: "An email address is required to fund this project." },
      { status: 403 }
    );
  }

  const body = await request.json().catch(() => null);
  const milestoneId = typeof body?.milestoneId === "string" ? body.milestoneId : "";
  const projectId = typeof body?.projectId === "string" ? body.projectId : "";

  if (!UUID_RE.test(milestoneId) || !UUID_RE.test(projectId)) {
    return NextResponse.json(
      { error: "Missing or invalid milestoneId / projectId." },
      { status: 400 }
    );
  }

  const supabase = createAdminClient();

  // The amount is read from the DB, never from the client.
  const { data: milestone, error: loadError } = await supabase
    .from("milestones")
    .select("id, project_id, title, amount, status")
    .eq("id", milestoneId)
    .eq("project_id", projectId)
    .maybeSingle();

  if (loadError) {
    return NextResponse.json({ error: loadError.message }, { status: 400 });
  }
  if (!milestone) {
    return NextResponse.json(
      { error: "Milestone not found in this contract." },
      { status: 404 }
    );
  }
  if (milestone.status !== "pending_deposit") {
    return NextResponse.json(
      { error: "This milestone is not awaiting a deposit." },
      { status: 409 }
    );
  }

  const amountPaise = Math.round(Number(milestone.amount) * 100);
  if (!Number.isFinite(amountPaise) || amountPaise < 100) {
    return NextResponse.json(
      { error: "Milestone amount is below the ₹1 Razorpay minimum." },
      { status: 400 }
    );
  }

  const { data: project, error: projectError } = await supabase
    .from("projects")
    .select("id, client_id, client_email")
    .eq("id", projectId)
    .maybeSingle();
  if (projectError) {
    return NextResponse.json({ error: projectError.message }, { status: 500 });
  }
  if (!project) {
    return NextResponse.json({ error: "Project not found." }, { status: 404 });
  }
  if (project.client_id && project.client_id !== user.id) {
    return NextResponse.json(
      { error: "This project is assigned to a different client account." },
      { status: 403 }
    );
  }
  if (
    !project.client_id &&
    project.client_email?.trim() &&
    project.client_email.trim().toLowerCase() !== payerEmail
  ) {
    return NextResponse.json(
      { error: "This project invitation belongs to a different client email." },
      { status: 403 }
    );
  }

  try {
    const order = await createRazorpayOrder({
      amountPaise,
      // Razorpay receipts max out at 248 chars; keep it short and unique.
      receipt: `ms_${milestone.id.replace(/-/g, "").slice(0, 16)}_${Date.now().toString(36)}`,
      notes: {
        milestone_id: milestone.id,
        project_id: milestone.project_id,
        milestone_title: milestone.title.slice(0, 200),
        client_id: user.id,
      },
    });

    if (!project.client_id) {
      const { data: claimedProject, error: claimError } = await supabase
        .from("projects")
        .update({
          client_id: user.id,
          client_email: project.client_email?.trim() || payerEmail,
        })
        .eq("id", project.id)
        .is("client_id", null)
        .select("client_id")
        .maybeSingle();

      if (claimError) {
        return NextResponse.json({ error: claimError.message }, { status: 500 });
      }
      if (!claimedProject) {
        const { data: currentProject, error: reloadError } = await supabase
          .from("projects")
          .select("client_id")
          .eq("id", project.id)
          .maybeSingle();
        if (reloadError) {
          return NextResponse.json({ error: reloadError.message }, { status: 500 });
        }
        if (currentProject?.client_id !== user.id) {
          return NextResponse.json(
            { error: "Another client has already started funding this project." },
            { status: 409 }
          );
        }
      }
    }

    const keyId = razorpayKeyId();
    return NextResponse.json({
      orderId: order.id as string,
      amount: amountPaise,
      currency: "INR",
      keyId,
      testMode: keyId.startsWith("rzp_test_"),
      milestoneTitle: milestone.title as string,
    });
  } catch (err) {
    if (err instanceof RazorpayError) {
      return NextResponse.json({ error: err.message }, { status: 502 });
    }
    console.error("[razorpay/order] unexpected error:", err);
    return NextResponse.json(
      { error: "Could not create the payment order. Try again." },
      { status: 500 }
    );
  }
}
