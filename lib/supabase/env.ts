export function getSupabaseUrl(): string | null {
  const rawUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  if (!rawUrl) return null;

  try {
    const url = new URL(rawUrl);
    const path = url.pathname.replace(/\/+$/, "");
    if (path === "/rest/v1") url.pathname = "/";
    if (
      (url.protocol !== "https:" && url.protocol !== "http:") ||
      url.username ||
      url.password ||
      url.pathname !== "/" ||
      url.search ||
      url.hash
    ) {
      return null;
    }

    return url.origin;
  } catch {
    return null;
  }
}

export function isSupabaseConfigured() {
  return Boolean(
    getSupabaseUrl() &&
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  );
}

export const NOT_CONFIGURED_ERROR =
  "Supabase is not configured. Set NEXT_PUBLIC_SUPABASE_URL to your project URL (for example, https://<project-ref>.supabase.co) and set NEXT_PUBLIC_SUPABASE_ANON_KEY in .env.local (see .env.example).";

/**
 * The service role key powers trusted server contexts only (Razorpay order
 * creation, payment verification, webhooks) — the browser never sees it.
 */
export function isServiceRoleConfigured() {
  return Boolean(
    getSupabaseUrl() &&
      process.env.SUPABASE_SERVICE_ROLE_KEY
  );
}

export const SERVICE_ROLE_NOT_CONFIGURED_ERROR =
  "This action needs the service role key. Set SUPABASE_SERVICE_ROLE_KEY in .env.local (see .env.example).";
