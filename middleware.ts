import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { getSupabaseUrl } from "@/lib/supabase/env";

const AUTH_ROUTES = ["/auth/login", "/auth/signup"];

/**
 * 1. Refreshes the Supabase auth session cookies on every request so Server
 *    Actions and Route Handlers always have a valid session under RLS.
 * 2. Protects /dashboard/* and /projects/new (the contract generator) —
 *    unauthenticated users are redirected to login, and authenticated users
 *    are bounced off the auth pages to their dashboard. Shared contracts and
 *    their legacy /projects/[id] aliases are public.
 */
export async function middleware(request: NextRequest) {
  let response = NextResponse.next({ request });

  const url = getSupabaseUrl();
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  // Without Supabase env there is no session to check; pages render their own
  // setup notices instead.
  if (!url || !anonKey) return response;

  const supabase = createServerClient(url, anonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) =>
          request.cookies.set(name, value)
        );
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) =>
          response.cookies.set(name, value, options)
        );
      },
    },
  });

  // IMPORTANT: getUser() revalidates the JWT; do not remove.
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { pathname, search } = request.nextUrl;
  // Shared contracts stay public; only the project-creation route is private.
  const normalizedPathname = pathname.replace(/\/+$/, "") || "/";
  const isLegacyContractAlias =
    /^\/projects\/[^/]+$/.test(normalizedPathname) &&
    normalizedPathname !== "/projects/new";
  // /admin/* is operator-only — the layout re-checks the ADMIN_EMAILS
  // allowlist server-side; this redirect just keeps anon traffic out early.
  const isProtected =
    pathname.startsWith("/dashboard") ||
    (pathname.startsWith("/projects") && !isLegacyContractAlias) ||
    pathname.startsWith("/admin");
  const isAuthRoute = AUTH_ROUTES.some((r) => pathname.startsWith(r));

  // Signed out and heading somewhere private -> login, preserving the target.
  if (!user && isProtected) {
    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = "/auth/login";
    loginUrl.search = `?next=${encodeURIComponent(pathname + search)}`;
    return NextResponse.redirect(loginUrl);
  }

  // Signed in and on an auth page -> skip straight to the right dashboard.
  if (user && isAuthRoute) {
    const { data: profile } = await supabase
      .from("users")
      .select("role")
      .eq("id", user.id)
      .maybeSingle();
    const metadataRole = user.user_metadata?.role;
    const role =
      profile?.role === "client" || profile?.role === "freelancer"
        ? profile.role
        : metadataRole === "client" || metadataRole === "freelancer"
          ? metadataRole
          : null;
    const requestedRole = request.nextUrl.searchParams.get("role");
    const dashboardUrl = request.nextUrl.clone();
    dashboardUrl.pathname =
      role === "client"
        ? "/dashboard/client"
        : role === "freelancer"
          ? "/dashboard/freelancer"
          : "/dashboard";
    dashboardUrl.search = "";
    if (
      (requestedRole === "client" || requestedRole === "freelancer") &&
      role &&
      requestedRole !== role
    ) {
      dashboardUrl.searchParams.set("roleMismatch", "1");
      dashboardUrl.searchParams.set("requestedRole", requestedRole);
    }
    return NextResponse.redirect(dashboardUrl);
  }

  return response;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
