import { createBrowserClient } from "@supabase/ssr";
import { getSupabaseUrl, NOT_CONFIGURED_ERROR } from "@/lib/supabase/env";

/** Client-side Supabase client (browser). Uses the public anon key + RLS. */
export function createClient() {
  const url = getSupabaseUrl();
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!url || !anonKey) {
    throw new Error(NOT_CONFIGURED_ERROR);
  }

  return createBrowserClient(url, anonKey);
}
