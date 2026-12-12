import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { getSupabaseUrl, SERVICE_ROLE_NOT_CONFIGURED_ERROR } from "@/lib/supabase/env";

/**
 * Service-role client. BYPASSES RLS — only for trusted server contexts such
 * as Razorpay webhooks and background jobs. Never import from client code.
 */
export function createAdminClient() {
  const url = getSupabaseUrl();
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !serviceRoleKey) {
    throw new Error(SERVICE_ROLE_NOT_CONFIGURED_ERROR);
  }

  return createSupabaseClient(url, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}
