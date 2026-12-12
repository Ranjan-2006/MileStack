import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { getSupabaseUrl, NOT_CONFIGURED_ERROR } from "@/lib/supabase/env";

/**
 * Server-side Supabase client for Server Actions and Route Handlers.
 * Reads/writes auth cookies; all queries run under the user's session and RLS.
 */
export async function createClient() {
  const cookieStore = await cookies();

  const url = getSupabaseUrl();
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!url || !anonKey) {
    throw new Error(NOT_CONFIGURED_ERROR);
  }

  return createServerClient(url, anonKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) =>
            cookieStore.set(name, value, options)
          );
        } catch {
          // The `setAll` method was called from a Server Component —
          // middleware is responsible for refreshing sessions instead.
        }
      },
    },
  });
}
