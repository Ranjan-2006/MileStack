import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";

import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

const ALLOWED_RETURN_PATHS = new Set([
  "/projects/new",
  "/dashboard",
  "/dashboard/client",
  "/dashboard/freelancer",
]);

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
    return NextResponse.json({ error: "Not authenticated." }, { status: 401 });
  }

  const slug = process.env.GITHUB_APP_SLUG?.trim();
  if (!slug) {
    return NextResponse.json(
      { error: "GITHUB_APP_SLUG is not configured." },
      { status: 503 }
    );
  }
  if (!stateSecret()) {
    return NextResponse.json(
      { error: "GITHUB_INSTALL_STATE_SECRET or GITHUB_WEBHOOK_SECRET is required." },
      { status: 503 }
    );
  }

  const url = new URL(request.url);
  const requestedReturn = url.searchParams.get("returnTo") ?? "/projects/new";
  const returnTo = ALLOWED_RETURN_PATHS.has(requestedReturn)
    ? requestedReturn
    : "/projects/new";
  const nonce = randomBytes(24).toString("base64url");
  const signature = createHmac("sha256", stateSecret())
    .update(`${nonce}:${user.id}:${returnTo}`)
    .digest("base64url");
  const state = `${nonce}.${signature}`;

  const cookieStore = await cookies();
  cookieStore.set("milestack_github_install_state", state, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 10 * 60,
  });
  cookieStore.set("milestack_github_install_return", returnTo, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 10 * 60,
  });

  const installUrl = new URL(
    `https://github.com/apps/${encodeURIComponent(slug)}/installations/new`
  );
  installUrl.searchParams.set("state", state);
  return NextResponse.redirect(installUrl.toString());
}
