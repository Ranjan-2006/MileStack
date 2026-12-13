import Image from "next/image";
import Link from "next/link";

import { signOut } from "@/app/actions/auth";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";

const NAV_LINK =
  "hidden text-sm font-medium text-[#451b2b]/75 hover:text-[#451b2b] sm:inline";

export async function Navbar() {
  let authenticated = false;

  if (isSupabaseConfigured()) {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    authenticated = Boolean(user);
  }

  return (
    <header className="sticky top-0 z-40 border-b border-[#451b2b]/10 bg-[#f6ebd9]/90 backdrop-blur">
      <nav className="mx-auto flex max-w-7xl items-center justify-between px-5 py-4 sm:px-8" aria-label="Main navigation">
        <Link
          href="/"
          className="flex items-center gap-2 font-serif text-xl font-bold tracking-tight text-[#451b2b]"
        >
          <Image
            src="/logo-mark.png"
            alt=""
            width={40}
            height={40}
            priority
            className="h-10 w-10 rounded-xl object-cover ring-1 ring-[#451b2b]/10"
          />
          <span>MileStack.dev</span>
        </Link>

        <div className="flex items-center gap-3 sm:gap-6">
          <Link href="/#how-it-works" className={NAV_LINK}>
            How it works
          </Link>
          <Link href="/#about-website" className={NAV_LINK}>
            About the Website
          </Link>
          <Link href="/about" className={NAV_LINK}>
            About Us
          </Link>
          {authenticated ? (
            <>
              <Link href="/dashboard" className="text-sm font-semibold text-[#451b2b] hover:underline">
                Dashboard
              </Link>
              <form action={signOut}>
                <button type="submit" className="text-sm font-medium text-[#451b2b]/75 hover:text-[#451b2b]">
                  Log out
                </button>
              </form>
            </>
          ) : (
            <>
              <Link href="/auth/login" className="text-sm font-medium text-[#451b2b]/75 hover:text-[#451b2b]">
                Log in
              </Link>
              <Link
                href="/auth/signup"
                className="cta-lift rounded-full bg-[#451b2b] px-4 py-2 text-sm font-semibold text-[#f6ebd9] hover:bg-[#5d263a]"
              >
                Sign up
              </Link>
            </>
          )}
        </div>
      </nav>
    </header>
  );
}
